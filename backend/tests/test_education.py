"""Education mode: indicator explanations only. The server refuses verdicts, not just the screen; admins and full accounts are unchanged."""
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import alerts, auth, lesson, market
from app.config import config
from app.db import Alert, User, engine, init_db
from app.main import EDU_BLOCKED, app

PW = "correct horse 1"


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    monkeypatch.setattr(config, "signup_mode", "education")
    with Session(engine) as s:
        s.query(User).delete()
        s.query(Alert).delete()
        s.commit()
    auth._fails.clear()
    yield
    auth._fails.clear()


@pytest.fixture
def client():
    return TestClient(app)


def account(client, name):
    auth.create_user(name, PW)
    return {"Authorization": "Bearer " + client.post("/api/auth/login", json={"username": name, "password": PW}).json()["token"]}


BLOCKED = ["/api/signals", "/api/ideas", "/api/analysis?symbols=TCS.NS", "/api/options-signals", "/api/portfolio/plan",
           "/api/new-opportunities", "/api/new-opportunities/news", "/api/new-opportunities/results", "/api/stocks/TCS.NS/signals"]


def test_new_accounts_are_education_only_and_the_admin_is_not(client):
    boss, asha = account(client, "boss"), account(client, "asha")
    assert client.get("/api/auth/me", headers=boss).json()["mode"] == "full"
    assert client.get("/api/auth/me", headers=asha).json()["mode"] == "education"


def test_the_server_refuses_everything_with_a_verdict(client):
    account(client, "boss")
    asha = account(client, "asha")
    for path in BLOCKED:
        r = client.get(path, headers=asha)
        assert r.status_code == 403 and r.json()["code"] == "education_mode", path
    for path in ("/api/backtest", "/api/alerts/scan", "/api/alerts/digest"):
        assert client.post(path, headers=asha, json={}).status_code == 403, path
    for path in ("/api/watchlist", "/api/lists", "/api/portfolio", "/api/alerts", "/api/settings", "/api/auth/me"):
        assert client.get(path, headers=asha).status_code == 200, path


def test_admin_and_full_accounts_are_not_blocked_by_the_mode(client):
    boss, asha = account(client, "boss"), account(client, "asha")
    assert client.put("/api/admin/users/asha/mode", headers=asha, json={"mode": "full"}).status_code == 403
    assert client.put("/api/admin/users/asha/mode", headers=boss, json={"mode": "bogus"}).status_code == 422
    assert client.put("/api/admin/users/asha/mode", headers=boss, json={"mode": "full"}).json()["mode"] == "full"
    for h in (boss, asha):  # the plan of holdings works out to an empty list, without touching the network
        assert client.get("/api/portfolio/plan", headers=h).status_code == 200
    client.put("/api/admin/users/asha/mode", headers=boss, json={"mode": "education"})  # and back again, at once
    assert client.get("/api/portfolio/plan", headers=asha).status_code == 403


def test_the_block_list_leaves_the_learning_pages_open():
    for path in ("/api/stocks/TCS.NS/lesson", "/api/stocks/TCS.NS/candles", "/api/stocks/TCS.NS/news", "/api/sectors", "/api/options/NIFTY/chain"):
        assert not EDU_BLOCKED.match(path), path


def test_signal_alerts_never_reach_an_education_account(client):
    account(client, "boss")
    asha = account(client, "asha")
    assert alerts.create_alert("signal", "TCS: BUY", "x", user="asha") is None
    assert alerts.create_alert("digest", "picks", "x", user="asha") is None
    assert alerts.create_alert("earnings", "TCS results", "x", user="asha")
    assert alerts.create_alert("signal", "TCS: BUY", "x", user="boss")
    auth.set_mode("asha", "full")
    assert alerts.create_alert("signal", "old signal", "x", user="asha")
    auth.set_mode("asha", "education")  # what arrived while she had full access is hidden again
    assert [a["kind"] for a in client.get("/api/alerts", headers=asha).json()["items"]] == ["earnings"]


def _df(n=260):
    close = 100 + np.cumsum(np.sin(np.arange(n) / 7))
    return pd.DataFrame({"open": close, "high": close + 1, "low": close - 1, "close": close, "volume": np.full(n, 1000)},
                        index=pd.date_range("2026-01-01", periods=n))


def test_the_lesson_explains_without_advising(client, monkeypatch):
    items = lesson.lessons(_df())
    assert {"sma20", "sma50", "sma200", "rsi", "macd", "bb", "atr", "volume"} == {i["key"] for i in items}
    words = " ".join(i["what"] + " " + i["reading"] for i in items).lower().split()
    assert not {"buy", "sell", "target", "stop-loss", "stoploss", "will", "expect"} & set(words)
    monkeypatch.setattr(market, "fetch_history", lambda s, i: _df())
    monkeypatch.setattr(market, "display_name", lambda s: "Tata")
    account(client, "boss")
    r = client.get("/api/stocks/TCS.NS/lesson", headers=account(client, "asha"))
    assert r.status_code == 200 and r.json()["items"]


def test_people_already_on_a_trial_keep_basic_access_with_no_expiry(client):
    from app.db import KV
    account(client, "boss")
    for name, plan in (("trial", "trial"), ("paid", "3m")):
        account(client, name)
        auth.set_plan(name, plan)
        auth.set_mode(name, "full")
    with Session(engine) as s:
        s.query(KV).filter(KV.key.in_(("trials_to_education", "trials_to_free"))).delete()
        s.commit()
    init_db()
    p = auth.get_profile("trial")
    assert p["mode"] == "education" and p["subscription"]["permanent"] and p["subscription"]["active"]
    paid = auth.get_profile("paid")
    assert paid["mode"] == "full" and not paid["subscription"]["permanent"]
    auth.set_mode("trial", "full")  # the admin's later choice survives the next restart
    init_db()
    assert auth.get_profile("trial")["mode"] == "full"


def test_a_user_asks_for_full_access_and_the_admin_grants_or_dismisses_it(client):
    boss, asha = account(client, "boss"), account(client, "asha")
    assert client.post("/api/auth/request-access", headers=asha).json()["requested_plan"] == "full"
    assert client.get("/api/auth/me", headers=asha).json()["mode"] == "education"  # asking unlocks nothing
    r = client.get("/api/admin/users", headers=boss, params={"tab": "requests"}).json()
    assert [u["username"] for u in r["users"]] == ["asha"]
    assert client.delete("/api/admin/users/asha/request", headers=asha).status_code == 403
    assert client.delete("/api/admin/users/asha/request", headers=boss).json()["requested_plan"] == ""
    client.post("/api/auth/request-access", headers=asha)
    r = client.put("/api/admin/users/asha/mode", headers=boss, json={"mode": "full"}).json()
    assert r["mode"] == "full" and r["requested_plan"] == ""
    assert client.post("/api/auth/request-access", headers=asha).status_code == 422  # already has it


def test_granting_full_access_reopens_an_ended_account(client):
    boss, asha = account(client, "boss"), account(client, "asha")
    auth.set_plan("asha", "ended")
    assert client.get("/api/watchlist", headers=asha).status_code == 402
    assert client.post("/api/auth/request-access", headers=asha).status_code == 200  # still allowed to ask
    client.put("/api/admin/users/asha/mode", headers=boss, json={"mode": "full"})
    assert client.get("/api/watchlist", headers=asha).status_code == 200


def test_only_an_admin_can_log_in_switch_or_disconnect_a_broker(client):
    boss, asha = account(client, "boss"), account(client, "asha")
    assert client.get("/api/brokers/upstox/login", headers=asha, follow_redirects=False).status_code == 403
    assert client.post("/api/brokers/upstox/use", headers=asha).status_code == 403
    assert client.post("/api/brokers/upstox/disconnect", headers=asha).status_code == 403
    assert client.get("/api/brokers/upstox/login", headers=boss, follow_redirects=False).status_code != 403
