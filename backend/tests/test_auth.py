"""Sign-in: every API route and both WebSockets need a token; passwords are hashed; guessing is slowed down."""
import time

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import auth
from app.config import config
from app.db import User, engine, init_db
from app.main import app
from sqlalchemy.orm import Session

PW = "correct horse 1"


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    monkeypatch.setattr(config, "signup_mode", "full")
    with Session(engine) as s:
        s.query(User).delete()
        s.commit()
    auth._fails.clear()
    yield
    auth._fails.clear()


@pytest.fixture
def client():
    return TestClient(app)  # no "with": the scheduler in the lifespan is not needed here


def sign_in(client, name="owner", password=PW):
    return client.post("/api/auth/login", json={"username": name, "password": password})


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def test_public_routes_need_no_token(client):
    assert client.get("/api/health").status_code == 200
    st = client.get("/api/auth/status").json()
    assert st["required"] is True and st["has_users"] is False


def test_the_api_is_closed_without_a_token(client):
    for path in ("/api/watchlist", "/api/quotes", "/api/portfolio", "/api/settings", "/api/alerts", "/api/brokers"):
        assert client.get(path).status_code == 401, path
    assert client.post("/api/watchlist", json={"symbol": "TCS.NS"}).status_code == 401
    assert client.get("/api/watchlist", headers=bearer("not.a-token")).status_code == 401


def test_sign_in_then_use_the_api(client):
    auth.create_user("Owner", PW)  # stored lower case
    assert client.get("/api/auth/status").json()["has_users"] is True
    r = sign_in(client, "OWNER")
    assert r.status_code == 200 and r.json()["username"] == "owner"
    t = r.json()["token"]
    assert client.get("/api/watchlist", headers=bearer(t)).status_code == 200
    assert client.get("/api/auth/me", headers=bearer(t)).json()["username"] == "owner"


def test_wrong_password_and_unknown_user_look_the_same(client):
    auth.create_user("owner", PW)
    a, b = sign_in(client, "owner", "nope nope"), sign_in(client, "nobody", PW)
    assert a.status_code == b.status_code == 401 and a.json() == b.json()


def test_guessing_is_slowed_down(client):
    auth.create_user("owner", PW)
    for _ in range(auth.MAX_FAILS):
        assert sign_in(client, "owner", "wrong wrong").status_code == 401
    assert sign_in(client, "owner", PW).status_code == 429  # even the right password waits


def test_passwords_are_hashed_not_stored(client):
    auth.create_user("owner", PW)
    with Session(engine) as s:
        stored = s.query(User).one().password_hash
    assert PW not in stored and stored.startswith("scrypt$")
    assert auth.check_password(PW, stored) and not auth.check_password("x" * 12, stored)


def test_changing_the_password_signs_out_the_old_tokens(client):
    auth.create_user("owner", PW)
    old = sign_in(client).json()["token"]
    r = client.post("/api/auth/password", json={"current": "wrong wrong", "new": "brand new pass 2"}, headers=bearer(old))
    assert r.status_code == 401
    assert client.post("/api/auth/password", json={"current": PW, "new": "short"}, headers=bearer(old)).status_code == 422
    assert client.post("/api/auth/password", json={"current": PW, "new": "brand new pass 2"}, headers=bearer(old)).status_code == 204
    assert client.get("/api/watchlist", headers=bearer(old)).status_code == 401
    assert sign_in(client, "owner", PW).status_code == 401
    assert sign_in(client, "owner", "brand new pass 2").status_code == 200


def test_tampered_and_expired_tokens_are_refused(client):
    auth.create_user("owner", PW)
    with Session(engine) as s:
        u = s.query(User).one()
        good = auth.issue_token(u)
    body, sig = good.split(".")
    assert auth.username_from_token(good) == "owner"
    assert auth.username_from_token(body + "." + sig[:-2] + "AA") is None
    assert auth.username_from_token(None) is None and auth.username_from_token("garbage") is None
    real = time.time
    try:
        time.time = lambda: real() + (auth.TOKEN_DAYS + 1) * 86400
        assert auth.username_from_token(good) is None
    finally:
        time.time = real


def test_the_token_in_the_address_works_only_for_logos_and_broker_login(client):
    auth.create_user("owner", PW)
    t = sign_in(client).json()["token"]
    assert client.get(f"/api/watchlist?token={t}").status_code == 401  # not for ordinary data
    assert client.get(f"/api/logo/NOTASYMBOL?token={t}").status_code == 404  # got past sign-in, then "no logo"
    assert client.get("/api/logo/NOTASYMBOL").status_code == 401


def test_websockets_need_the_token(client):
    auth.create_user("owner", PW)
    t = sign_in(client).json()["token"]
    for path in ("/ws/alerts", "/ws/quotes"):
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(path):
                pass
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(f"{path}?token=bad"):
                pass
    with client.websocket_connect(f"/ws/alerts?token={t}"):
        pass  # accepted


def test_a_broker_callback_is_refused_unless_a_signed_in_user_started_the_login(client):
    r = client.get("/api/brokers/upstox/callback?code=abc", follow_redirects=False)
    assert r.status_code in (302, 307) and "broker_error" in r.headers["location"]


def test_username_and_password_rules():
    for bad in ("ab", "has space", "x" * 41, ""):
        with pytest.raises(ValueError):
            auth.clean_username(bad)
    with pytest.raises(ValueError):
        auth.check_new_password("short")
    auth.create_user("owner", PW)
    with pytest.raises(ValueError):
        auth.create_user("OWNER", PW)  # same name


def test_first_account_from_env_only_while_there_are_none(monkeypatch):
    monkeypatch.setattr(config, "admin_username", "boss")
    monkeypatch.setattr(config, "admin_password", "a long password")
    auth.seed_from_env()
    assert auth.has_users()
    monkeypatch.setattr(config, "admin_username", "second")
    auth.seed_from_env()
    with Session(engine) as s:
        assert [u.username for u in s.query(User)] == ["boss"]


def test_switched_off_leaves_the_api_open(client, monkeypatch):
    monkeypatch.setattr(config, "auth_required", False)
    assert client.get("/api/watchlist").status_code == 200


# ---------- sign-up ----------
def sign_up(client, name="owner", password=PW, code=""):
    return client.post("/api/auth/signup", json={"username": name, "password": password, "code": code,
                                                 "first_name": "Asha", "last_name": "Rao", "mobile": "+91 98765 43210",
                                                 "email": f"{name}@example.com"})


def test_the_first_account_can_sign_up_and_is_signed_in(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "")
    monkeypatch.setattr(config, "signup_open", False)
    assert client.get("/api/auth/status").json() == {"required": True, "has_users": False, "signup_open": True, "needs_code": False}
    r = sign_up(client)
    assert r.status_code == 200
    assert client.get("/api/watchlist", headers=bearer(r.json()["token"])).status_code == 200
    assert client.get("/api/auth/status").json()["signup_open"] is False


def test_sign_up_is_open_to_anyone_by_default(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "")
    assert sign_up(client).status_code == 200
    assert client.get("/api/auth/status").json()["signup_open"] is True
    r = sign_up(client, "second")
    assert r.status_code == 200
    me = client.get("/api/auth/me", headers=bearer(r.json()["token"])).json()
    assert me["subscription"]["permanent"] and me["subscription"]["active"] and me["role"] == "user"


def test_the_owner_can_close_sign_up(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "")
    monkeypatch.setattr(config, "signup_open", False)
    assert sign_up(client).status_code == 200
    r = sign_up(client, "second")
    assert r.status_code == 403 and "closed" in r.json()["detail"]
    with Session(engine) as s:
        assert s.query(User).count() == 1


def test_with_a_code_set_more_people_can_sign_up_only_with_it(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "family-code")
    auth.create_user("owner", PW)
    st = client.get("/api/auth/status").json()
    assert st["signup_open"] is True and st["needs_code"] is True
    assert sign_up(client, "second", code="").status_code == 403
    assert sign_up(client, "second", code="guess").status_code == 403
    assert sign_up(client, "second", code="family-code").status_code == 200
    assert sign_in(client, "second").status_code == 200


def test_the_code_also_protects_the_very_first_account(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "family-code")
    assert sign_up(client, code="wrong").status_code == 403
    assert not auth.has_users()
    assert sign_up(client, code="family-code").status_code == 200


def test_sign_up_checks_the_username_and_password(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "")
    assert sign_up(client, "ab").status_code == 422
    assert sign_up(client, "owner", "short").status_code == 422
    assert sign_up(client, "owner", PW).status_code == 200


def test_sign_up_guessing_the_code_is_slowed_down(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "family-code")
    for _ in range(auth.MAX_FAILS):
        assert sign_up(client, "x" * 5, code="wrong").status_code == 403
    assert sign_up(client, "xxxxx", code="family-code").status_code == 429


# ---------- each account has its own portfolio ----------
@pytest.fixture
def offline(monkeypatch):
    """Adding a purchase checks the symbol has market data, and the list looks up prices: neither should hit the network here."""
    import pandas as pd
    from app import portfolio
    monkeypatch.setattr(portfolio.market, "fetch_history", lambda *a, **k: pd.DataFrame({"close": [100.0]}))
    monkeypatch.setattr(portfolio, "_market_view", lambda s: {"market_price": 100.0, "prev_close": 99.0, "trend": None})
    from app.db import Holding
    with Session(engine) as s:
        s.query(Holding).delete()
        s.commit()


def buy(client, token, symbol="TCS", qty="10"):
    return client.post("/api/portfolio", json={"symbol": symbol, "qty": qty, "price": "100", "bought_on": "2026-01-05"}, headers=bearer(token))


def two_users(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "c")
    a = sign_up(client, "alice", code="c").json()["token"]
    b = sign_up(client, "bobby", code="c").json()["token"]
    return a, b


def test_each_account_sees_only_its_own_purchases(client, monkeypatch, offline):
    a, b = two_users(client, monkeypatch)
    assert buy(client, a, "TCS").status_code == 201
    assert buy(client, b, "INFY").status_code == 201
    assert [h["symbol"] for h in client.get("/api/portfolio", headers=bearer(a)).json()] == ["TCS.NS"]
    assert [h["symbol"] for h in client.get("/api/portfolio", headers=bearer(b)).json()] == ["INFY.NS"]


def test_you_cannot_change_or_remove_someone_elses_purchase(client, monkeypatch, offline):
    a, b = two_users(client, monkeypatch)
    hid = buy(client, a).json()["id"]
    body = {"symbol": "TCS", "qty": "99", "price": "1", "bought_on": "2026-01-05"}
    assert client.put(f"/api/portfolio/{hid}", json=body, headers=bearer(b)).status_code == 404
    assert client.delete(f"/api/portfolio/{hid}", headers=bearer(b)).status_code == 404
    assert client.get("/api/portfolio", headers=bearer(a)).json()[0]["qty"] == 10  # untouched
    assert client.put(f"/api/portfolio/{hid}", json=body, headers=bearer(a)).status_code == 200
    assert client.delete(f"/api/portfolio/{hid}", headers=bearer(a)).status_code == 204


def test_the_plan_only_covers_your_own_holdings(client, monkeypatch, offline):
    a, b = two_users(client, monkeypatch)
    buy(client, a)
    assert client.get("/api/portfolio/plan", headers=bearer(b)).json() == []  # bobby holds nothing, so nothing is suggested


def test_purchases_from_before_accounts_go_to_the_first_account(client, monkeypatch, offline):
    from app.db import Holding
    with Session(engine) as s:
        s.add(Holding(symbol="TCS.NS", qty=5, price=90.0, bought_on="2025-12-01"))  # old row: no owner
        s.commit()
    monkeypatch.setattr(config, "signup_code", "c")
    first = sign_up(client, "alice", code="c").json()["token"]
    second = sign_up(client, "bobby", code="c").json()["token"]
    assert len(client.get("/api/portfolio", headers=bearer(first)).json()) == 1
    assert client.get("/api/portfolio", headers=bearer(second)).json() == []


def test_an_old_database_without_the_owner_column_is_upgraded(tmp_path, monkeypatch):
    import sqlalchemy as sa
    import app.db as dbm
    eng = sa.create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with eng.begin() as c:
        c.exec_driver_sql("CREATE TABLE holdings (id INTEGER PRIMARY KEY, symbol VARCHAR(32), qty INTEGER, price FLOAT, bought_on VARCHAR(10))")
        c.exec_driver_sql("INSERT INTO holdings (symbol, qty, price, bought_on) VALUES ('TCS.NS', 5, 90, '2025-12-01')")
    monkeypatch.setattr(dbm, "engine", eng)
    dbm.init_db()
    with eng.connect() as c:
        assert [r[0] for r in c.exec_driver_sql("SELECT user FROM holdings")] == [""]


# ---------- profile ----------
def test_sign_up_needs_a_valid_profile_and_saves_it(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "")
    base = {"username": "owner", "password": PW, "code": "", "first_name": "Asha", "last_name": "Rao",
            "mobile": "98765 43210", "email": "Asha@Example.com"}
    for field, bad in (("first_name", " "), ("last_name", ""), ("mobile", "12345"), ("email", "not-an-email")):
        r = client.post("/api/auth/signup", json={**base, field: bad})
        assert r.status_code == 422, field
    assert not auth.has_users()  # none of those created an account
    r = client.post("/api/auth/signup", json=base)
    assert r.status_code == 200
    me = client.get("/api/auth/me", headers=bearer(r.json()["token"])).json()
    assert (me["first_name"], me["last_name"], me["mobile"], me["email"]) == ("Asha", "Rao", "9876543210", "asha@example.com")
    assert me["username"] == "owner" and me["member_since"]


def test_an_email_address_belongs_to_one_account(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "c")
    assert sign_up(client, "alice", code="c").status_code == 200
    r = client.post("/api/auth/signup", json={"username": "bobby", "password": PW, "code": "c", "first_name": "B", "last_name": "R",
                                              "mobile": "9876543210", "email": "ALICE@example.com"})
    assert r.status_code == 422 and "email" in r.json()["detail"].lower()


def test_profile_can_be_edited_and_is_private(client, monkeypatch):
    monkeypatch.setattr(config, "signup_code", "c")
    a = bearer(sign_up(client, "alice", code="c").json()["token"])
    b = bearer(sign_up(client, "bobby", code="c").json()["token"])
    r = client.put("/api/auth/profile", headers=a, json={"first_name": "Alicia", "last_name": "Rao", "mobile": "+919000000000", "email": "new@example.com"})
    assert r.status_code == 200 and r.json()["first_name"] == "Alicia"
    assert client.get("/api/auth/me", headers=a).json()["email"] == "new@example.com"
    assert client.get("/api/auth/me", headers=b).json()["first_name"] == "Asha"
    taken = client.put("/api/auth/profile", headers=b, json={"first_name": "B", "last_name": "R", "mobile": "9000000000", "email": "new@example.com"})
    assert taken.status_code == 422
    assert client.put("/api/auth/profile", json={}).status_code == 401


def test_an_account_made_from_the_command_line_has_a_blank_profile(client):
    auth.create_user("cli", PW)
    t = sign_in(client, "cli").json()["token"]
    me = client.get("/api/auth/me", headers=bearer(t)).json()
    assert me["username"] == "cli" and me["first_name"] == "" and me["email"] == ""
