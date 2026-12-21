"""Roles and subscriptions: admin manages accounts, an ended plan locks the app, free accounts never expire."""
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import auth
from app.config import config
from app.db import User, engine, init_db
from app.main import app

PW = "correct horse 1"


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    monkeypatch.setattr(config, "signup_plan", "1m")
    with Session(engine) as s:
        s.query(User).delete()
        s.commit()
    auth._fails.clear()
    yield
    auth._fails.clear()


@pytest.fixture
def client():
    return TestClient(app)


def login(client, name):
    r = client.post("/api/auth/login", json={"username": name, "password": PW})
    return {"Authorization": "Bearer " + r.json()["token"]}


def me(client, h):
    return client.get("/api/auth/me", headers=h).json()


def test_first_account_is_admin_and_never_expires_others_get_the_signup_plan(client):
    auth.create_user("boss", PW)
    auth.create_user("asha", PW)
    b, a = me(client, login(client, "boss")), me(client, login(client, "asha"))
    assert b["role"] == "admin" and b["subscription"]["permanent"] and b["subscription"]["active"]
    assert a["role"] == "user" and a["subscription"]["plan"] == "1m"
    assert a["subscription"]["days_left"] == 30 and a["subscription"]["total_days"] == 30


def test_signup_plan_can_be_free(client, monkeypatch):
    monkeypatch.setattr(config, "signup_plan", "free")
    auth.create_user("boss", PW)
    auth.create_user("asha", PW)
    assert me(client, login(client, "asha"))["subscription"]["permanent"] is True


def test_an_expired_account_is_locked_out_of_the_app_but_not_its_account_page(client):
    auth.create_user("boss", PW)
    auth.create_user("asha", PW)
    h = login(client, "asha")
    assert client.get("/api/watchlist", headers=h).status_code == 200
    with Session(engine) as s:
        u = s.query(User).filter_by(username="asha").one()
        u.plan_expires = u.plan_expires - timedelta(days=31)
        s.commit()
    r = client.get("/api/watchlist", headers=h)
    assert r.status_code == 402 and r.json()["code"] == "subscription_ended"
    assert client.get("/api/portfolio", headers=h).status_code == 402
    m = me(client, h)
    assert m["subscription"]["active"] is False and m["subscription"]["days_left"] == 0
    assert client.put("/api/auth/profile", headers=h, json={"first_name": "A", "last_name": "R", "mobile": "9876543210", "email": "a@x.com"}).status_code == 200
    # signing in still works, so the person can see why
    assert client.post("/api/auth/login", json={"username": "asha", "password": PW}).status_code == 200


def test_admin_manages_plans_and_roles_users_cannot(client):
    auth.create_user("boss", PW)
    auth.create_user("asha", PW)
    boss, asha = login(client, "boss"), login(client, "asha")
    assert client.get("/api/admin/users", headers=asha).status_code == 403
    assert client.put("/api/admin/users/asha/plan", headers=asha, json={"plan": "free"}).status_code == 403
    assert client.put("/api/admin/users/boss/role", headers=asha, json={"role": "user"}).status_code == 403
    users = client.get("/api/admin/users", headers=boss).json()
    assert [u["username"] for u in users["users"]] == ["asha", "boss"] and "6m" in users["plans"]
    # end it, then start 3 months
    assert client.put("/api/admin/users/asha/plan", headers=boss, json={"plan": "ended"}).status_code == 200
    assert client.get("/api/watchlist", headers=asha).status_code == 402
    r = client.put("/api/admin/users/asha/plan", headers=boss, json={"plan": "3m"}).json()
    assert r["subscription"]["days_left"] == 90 and client.get("/api/watchlist", headers=asha).status_code == 200
    # extending adds to what is left
    r = client.put("/api/admin/users/asha/plan", headers=boss, json={"plan": "1m", "extend": True}).json()
    assert r["subscription"]["days_left"] == 120 and r["subscription"]["total_days"] == 120
    assert client.put("/api/admin/users/asha/plan", headers=boss, json={"plan": "free"}).json()["subscription"]["permanent"]
    assert client.put("/api/admin/users/asha/plan", headers=boss, json={"plan": "bogus"}).status_code == 422
    assert client.put("/api/admin/users/nobody/plan", headers=boss, json={"plan": "1m"}).status_code == 404


def test_roles_keep_at_least_one_admin(client):
    auth.create_user("boss", PW)
    auth.create_user("asha", PW)
    boss = login(client, "boss")
    assert client.put("/api/admin/users/boss/role", headers=boss, json={"role": "user"}).status_code == 422
    assert client.put("/api/admin/users/asha/role", headers=boss, json={"role": "admin"}).json()["role"] == "admin"
    assert client.put("/api/admin/users/boss/role", headers=boss, json={"role": "user"}).status_code == 200


def test_existing_accounts_get_free_permanent_access_and_the_earliest_is_admin(tmp_path):
    import os
    import sqlite3
    import subprocess
    import sys
    from pathlib import Path
    db = tmp_path / "old.db"
    c = sqlite3.connect(db)
    c.executescript("""
        CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username VARCHAR(40) UNIQUE, password_hash VARCHAR(200), created_at DATETIME);
        INSERT INTO users (username, password_hash) VALUES ('asha', 'x'), ('ben', 'y');
    """)
    c.commit(), c.close()
    code = ("from app.db import *\ninit_db(); init_db()\ns = Session(engine)\n"
            "print([(u.username, u.role, u.plan, u.plan_expires) for u in s.query(User).order_by(User.id)])\n")
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=True,
                         cwd=Path(__file__).resolve().parent.parent,
                         env={**os.environ, "STOCKS_DB": str(db), "AUTH_REQUIRED": "true"}).stdout.strip()
    assert out == "[('asha', 'admin', 'free', None), ('ben', 'user', 'free', None)]"


def test_a_websocket_is_refused_after_the_plan_ends(client):
    from starlette.websockets import WebSocketDisconnect
    auth.create_user("boss", PW)
    auth.create_user("asha", PW)
    auth.set_plan("asha", "ended")
    tok = login(client, "asha")["Authorization"][7:]
    with pytest.raises(WebSocketDisconnect) as e:
        with client.websocket_connect(f"/ws/alerts?token={tok}"):
            pass
    assert e.value.code == 4402


def _ended(client, name="asha"):
    auth.create_user("boss", PW)
    auth.create_user(name, PW)
    auth.set_plan(name, "ended")
    return login(client, name), login(client, "boss")


def test_a_locked_out_user_can_see_the_plans_and_ask_for_one(client, monkeypatch):
    monkeypatch.setattr(config, "price_3m", "Rs 499")
    monkeypatch.setattr(config, "subscribe_contact", "pay@example.com")
    asha, boss = _ended(client)
    offer = client.get("/api/auth/plans", headers=asha).json()
    assert [p["id"] for p in offer["plans"]] == ["1m", "3m", "6m"] and offer["plans"][1]["price"] == "Rs 499"
    assert offer["contact"] == "pay@example.com"
    assert client.post("/api/auth/subscribe", headers=asha, json={"plan": "3m"}).status_code == 422  # needs a payment reference
    assert client.post("/api/auth/subscribe", headers=asha, json={"plan": "free", "payment_ref": "x"}).status_code == 422
    r = client.post("/api/auth/subscribe", headers=asha, json={"plan": "3m", "payment_ref": "UPI 4081 2233"})
    assert r.status_code == 200
    # asking unlocks nothing
    assert client.get("/api/watchlist", headers=asha).status_code == 402
    row = next(u for u in client.get("/api/admin/users", headers=boss).json()["users"] if u["username"] == "asha")
    assert row["requested_plan"] == "3m" and row["payment_ref"] == "UPI 4081 2233"
    # the admin approves by starting the plan: access opens and the request is cleared
    assert client.put("/api/admin/users/asha/plan", headers=boss, json={"plan": "3m"}).json()["requested_plan"] == ""
    assert client.get("/api/watchlist", headers=asha).status_code == 200


def test_the_trial_cannot_be_extended_into_a_paid_plan_by_accident(client):
    auth.create_user("boss", PW)
    auth.create_user("asha", PW)
    auth.set_plan("asha", "trial")
    r = auth.set_plan("asha", "1m", extend=True)  # paying after a trial starts the paid plan now, it does not stack on it
    assert r["subscription"]["days_left"] == 30


def test_one_address_cannot_create_accounts_without_limit(client):
    for i in range(5):
        assert client.post("/api/auth/signup", json={"username": f"user{i}", "password": PW, "code": "", "first_name": "A", "last_name": "B",
                                                     "mobile": "9876543210", "email": f"u{i}@x.com"}).status_code == 200
    r = client.post("/api/auth/signup", json={"username": "user9", "password": PW, "code": "", "first_name": "A", "last_name": "B",
                                              "mobile": "9876543210", "email": "u9@x.com"})
    assert r.status_code == 429


def _make(n, plan, days_left=None, **prof):
    from datetime import datetime
    auth.create_user(n, PW, {"first_name": prof.get("first", n.title()), "last_name": prof.get("last", "Kumar"),
                             "mobile": prof.get("mobile", "9876500000"), "email": f"{n}@example.com"})
    auth.set_plan(n, plan)
    if days_left is not None:
        with Session(engine) as s:
            u = s.query(User).filter_by(username=n).one()
            u.plan_expires = datetime.utcnow() + timedelta(days=days_left, hours=-1)
            s.commit()


def test_the_users_page_has_tabs_search_and_paging(client):
    auth.create_user("boss", PW)
    _make("new", "ended")
    auth.request_plan("new", "3m", "UPI 1")
    _make("soon", "1m", days_left=5, first="Soonest", mobile="9811111111")
    _make("fine", "6m", days_left=100)
    _make("gone", "ended")
    boss = login(client, "boss")

    def get(**q):
        return client.get("/api/admin/users", headers=boss, params=q).json()
    allr = get()
    assert allr["total"] == 5 and allr["counts"] == {"requests": 1, "near": 1, "active": 2, "expired": 2, "all": 5}
    assert [u["username"] for u in get(tab="requests")["users"]] == ["new"]
    assert [u["username"] for u in get(tab="near")["users"]] == ["soon"]
    assert {u["username"] for u in get(tab="active")["users"]} == {"soon", "fine"}
    assert {u["username"] for u in get(tab="expired")["users"]} == {"new", "gone"}
    # search: name, email, mobile (any formatting) and the counts follow the search
    assert [u["username"] for u in get(q="soonest")["users"]] == ["soon"]
    assert [u["username"] for u in get(q="FINE@example")["users"]] == ["fine"]
    assert [u["username"] for u in get(q="+91 98111-11111"[4:])["users"]] == ["soon"]
    assert get(q="kumar")["total"] == 4 and get(q="nobody")["total"] == 0
    assert get(q="soon")["counts"]["near"] == 1 and get(q="gone")["counts"]["near"] == 0
    p = get(size=2, page=2)
    assert p["page"] == 2 and p["pages"] == 3 and len(p["users"]) == 2
    assert get(size=2, page=99)["page"] == 3
    assert client.get("/api/admin/users", headers=login(client, "soon")).status_code == 403


def test_users_can_be_filtered_by_role(client):
    auth.create_user("boss", PW)
    _make("asha", "1m", days_left=100)
    _make("ben", "1m", days_left=3)
    auth.set_role("ben", "admin")
    boss = login(client, "boss")

    def get(**q):
        return client.get("/api/admin/users", headers=boss, params=q).json()
    assert get()["roles"] == {"admin": "Admin", "user": "User"}
    assert {u["username"] for u in get(role="admin")["users"]} == {"boss", "ben"}
    assert [u["username"] for u in get(role="user")["users"]] == ["asha"]
    assert get(role="user")["counts"]["all"] == 1 and get(role="admin", tab="active")["total"] == 0  # tabs and role combine
    assert get(role="nonsense")["total"] == 3  # an unknown role filters nothing


def test_searching_a_role_name_finds_that_role(client):
    auth.create_user("boss", PW)
    _make("asha", "1m", days_left=100)
    boss = login(client, "boss")
    r = client.get("/api/admin/users", headers=boss, params={"q": "admin"}).json()
    assert [u["username"] for u in r["users"]] == ["boss"]
