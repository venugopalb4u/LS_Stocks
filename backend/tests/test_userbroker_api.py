"""The per-subscriber broker login through the real API: who may connect, and whose token serves whose request."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import auth, upstox, userbroker
from app.config import config
from app.db import BrokerConnection, User, engine, init_db
from app.main import app

PW = "correct horse 1"


@pytest.fixture
def api(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    monkeypatch.setattr(config, "upstox_api_key", "key")
    monkeypatch.setattr(config, "upstox_api_secret", "secret")
    with Session(engine) as s:
        s.query(User).delete()
        s.query(BrokerConnection).delete()
        s.commit()
    userbroker._memo.clear()
    auth.create_user("owner", PW)  # the first account is the admin
    auth.create_user("bob", PW)
    c = TestClient(app)
    with Session(engine) as s:
        h = {u: {"Authorization": f"Bearer {auth.issue_token(s.query(User).filter_by(username=u).one())}"} for u in ("owner", "bob")}
    return c, h


def test_only_subscribers_may_connect(api):
    c, h = api
    assert c.get("/api/me/broker/login", headers=h["bob"]).status_code == 403
    url = c.get("/api/me/broker/login", headers=h["owner"]).json()["url"]
    assert "state=" in url and "client_id=key" in url
    assert c.get("/api/me/broker", headers=h["bob"]).json()["allowed"] is False


def test_each_user_only_ever_sees_their_own_broker_holdings(api, monkeypatch):
    c, h = api
    seen = []

    def fake(path, **kw):
        seen.append(upstox._token())
        return {"data": [{"trading_symbol": "INFY", "quantity": 2, "average_price": 100, "last_price": 110, "exchange": "NSE"}]}

    monkeypatch.setattr(upstox, "get_json", fake)
    userbroker.save("owner", "tok-owner", "OWN", datetime.now(timezone.utc) + timedelta(hours=4))
    r = c.get("/api/portfolio/broker", headers=h["owner"]).json()
    assert r["connected"] and r["rows"][0]["symbol"] == "INFY.NS" and seen == ["tok-owner"]
    b = c.get("/api/portfolio/broker", headers=h["bob"]).json()  # bob has no login: nothing of owner's is shown
    assert b["connected"] is False and b["rows"] == [] and seen == ["tok-owner"]


def test_disconnect_and_admin_view(api):
    c, h = api
    userbroker.save("bob", "tok-bob", "B", datetime.now(timezone.utc) + timedelta(hours=4))
    assert [x["user"] for x in c.get("/api/admin/broker-connections", headers=h["owner"]).json()] == ["bob"]
    assert c.get("/api/admin/broker-connections", headers=h["bob"]).status_code in (401, 403)
    assert c.delete("/api/me/broker", headers=h["bob"]).status_code == 204
    assert c.get("/api/me/broker", headers=h["bob"]).json()["connected"] is False
