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
    assert client.get("/api/auth/status").json() == {"required": True, "has_users": False}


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
    assert client.get("/api/auth/me", headers=bearer(t)).json() == {"username": "owner"}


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
