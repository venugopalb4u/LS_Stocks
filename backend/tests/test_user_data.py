"""Watchlists, alert inbox, alert settings and the scanner belong to the signed-in account."""
import asyncio
import json
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import alerts, auth
from app.config import config
from app.db import KV, Alert, Holding, User, WatchItem, WatchList, WatchMember, engine, init_db, user_symbols
from app.main import app

PW = "correct horse 1"


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    with Session(engine) as s:
        for m in (User, Alert, WatchMember, WatchList, KV, Holding):
            s.query(m).delete()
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


def test_every_account_starts_with_its_own_three_lists(client):
    a, b = account(client, "asha"), account(client, "ben")
    la, lb = client.get("/api/lists", headers=a).json(), client.get("/api/lists", headers=b).json()
    assert [x["name"] for x in la] == [x["name"] for x in lb] == ["List 1", "List 2", "List 3"]
    assert {x["id"] for x in la}.isdisjoint({x["id"] for x in lb})


def test_watchlists_are_private(client):
    a, b = account(client, "asha"), account(client, "ben")
    la = client.get("/api/lists", headers=a).json()
    # asha empties her first list and adds a stock to the second
    for sym in la[0]["symbols"]:
        assert client.delete(f"/api/watchlist/{sym}", headers=a).status_code == 204
    assert client.get("/api/watchlist", headers=a).json() == []
    assert client.post("/api/watchlist", json={"symbol": "TCS.NS", "list_id": la[1]["id"]}, headers=a).status_code == 201
    assert [w["symbol"] for w in client.get("/api/watchlist", headers=a).json()] == ["TCS.NS"]
    # ben still has the starter five, untouched
    assert len(client.get("/api/watchlist", headers=b).json()) == 5
    # and cannot reach her list by id
    assert client.post("/api/watchlist", json={"symbol": "INFY.NS", "list_id": la[1]["id"]}, headers=b).status_code == 404
    assert client.put(f"/api/lists/{la[1]['id']}", json={"name": "mine"}, headers=b).status_code == 404
    assert client.delete(f"/api/lists/{la[1]['id']}", headers=b).status_code == 404
    assert client.delete("/api/watchlist/TCS.NS", headers=b).status_code == 204  # his own TCS, not hers
    assert [w["symbol"] for w in client.get("/api/watchlist", headers=a).json()] == ["TCS.NS"]


def test_list_names_and_limit_are_per_account(client):
    a, b = account(client, "asha"), account(client, "ben")
    assert client.post("/api/lists", json={"name": "List 1"}, headers=a).status_code == 422  # she has one
    assert client.post("/api/lists", json={"name": "Banks"}, headers=a).status_code == 201
    assert client.post("/api/lists", json={"name": "Banks"}, headers=b).status_code == 201  # same name is fine for him
    for i in range(6):
        assert client.post("/api/lists", json={"name": f"x{i}"}, headers=a).status_code == 201
    assert client.post("/api/lists", json={"name": "one more"}, headers=a).status_code == 422
    assert client.post("/api/lists", json={"name": "y"}, headers=b).status_code == 201


def test_alert_inbox_and_settings_are_private(client):
    a, b = account(client, "asha"), account(client, "ben")
    alerts.create_alert("test", "for asha", "x", user="asha")
    alerts.create_alert("test", "for ben", "y", user="ben")
    ia = client.get("/api/alerts", headers=a).json()
    assert [x["title"] for x in ia["items"]] == ["for asha"] and ia["unread"] == 1
    assert client.post("/api/alerts/read", headers=a).status_code == 204
    assert client.get("/api/alerts", headers=a).json()["unread"] == 0
    assert client.get("/api/alerts", headers=b).json()["unread"] == 1  # hers did not touch his
    body = client.get("/api/settings", headers=a).json()["settings"]
    body["email_to"] = "asha@example.com"
    assert client.put("/api/settings", json=body, headers=a).status_code == 200
    assert client.get("/api/settings", headers=a).json()["settings"]["email_to"] == "asha@example.com"
    assert client.get("/api/settings", headers=b).json()["settings"]["email_to"] == ""


def test_the_same_alert_can_reach_two_accounts(client):
    assert alerts.create_alert("signal", "T", "B", dedupe="k", user="asha")
    assert alerts.create_alert("signal", "T", "B", dedupe="k", user="ben")
    assert alerts.create_alert("signal", "T", "B", dedupe="k", user="asha") is None


def test_a_live_alert_goes_only_to_its_account():
    async def run():
        alerts.attach_loop(asyncio.get_running_loop())
        qa, qb = alerts.listen("asha"), alerts.listen("ben")
        alerts.create_alert("test", "hi", "x", user="asha")
        await asyncio.sleep(0.05)
        assert qa.qsize() == 1 and qb.qsize() == 0
        alerts.unlisten(qa), alerts.unlisten(qb)
    asyncio.run(run())


def test_the_scanner_works_for_each_account_with_its_own_stocks(client, monkeypatch):
    account(client, "asha"), account(client, "ben")
    with Session(engine) as s:
        lid = s.query(WatchList).filter(WatchList.user == "ben").order_by(WatchList.id).first().id
        s.query(WatchMember).filter(WatchMember.list_id == lid).delete()
        s.add(WatchMember(list_id=lid, symbol="TCS.NS"))
        s.commit()
    seen = []
    monkeypatch.setattr(alerts, "scan_symbol", lambda sym, s, user="": seen.append((user, sym)) or [])
    alerts.scan_all()
    assert {u for u, _ in seen} == {"asha", "ben"}
    assert [x for x in seen if x[0] == "ben"] == [("ben", "TCS.NS")]
    assert len([x for x in seen if x[0] == "asha"]) == 5
    seen.clear()
    alerts.scan_all("ben")
    assert {u for u, _ in seen} == {"ben"}


def test_the_first_account_takes_over_what_existed_before_accounts():
    with Session(engine) as s:
        s.add(WatchList(name="Old", user=""))
        s.add(Alert(kind="test", title="old", user=""))
        s.add(KV(key="settings", value=json.dumps({"email_to": "me@example.com"})))
        s.add(KV(key="state:TCS.NS:swing", value="BUY"))
        s.add(KV(key="last_scan", value="x"))
        s.commit()
    auth.create_user("asha", PW)
    with Session(engine) as s:
        assert {w.name for w in s.query(WatchList).filter(WatchList.user == "asha")} >= {"Old"}
        assert s.query(WatchList).filter(WatchList.user == "").count() == 0
        assert s.query(Alert).filter(Alert.user == "asha").count() == 1
        keys = {k.key for k in s.query(KV)}
    assert {"u:asha:settings", "u:asha:state:TCS.NS:swing", "last_scan"} <= keys
    assert "settings" not in keys and "state:TCS.NS:swing" not in keys
    assert alerts.load_settings("asha")["email_to"] == "me@example.com"
    auth.create_user("ben", PW)  # a later account takes nothing
    with Session(engine) as s:
        assert s.query(Alert).filter(Alert.user == "ben").count() == 0
        assert len(user_symbols(s, "ben")) == 5


def test_sign_in_switched_off_uses_one_shared_set(client, monkeypatch):
    monkeypatch.setattr(config, "auth_required", False)
    assert len(client.get("/api/lists").json()) >= 1
    assert client.get("/api/watchlist").status_code == 200
    assert client.get("/api/alerts").status_code == 200


def test_an_old_database_is_upgraded_and_keeps_its_data(tmp_path):
    db = tmp_path / "old.db"
    c = sqlite3.connect(db)
    c.executescript("""
        CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username VARCHAR(40) UNIQUE, password_hash VARCHAR(200), created_at DATETIME);
        INSERT INTO users (username, password_hash) VALUES ('asha', 'x'), ('ben', 'y');
        CREATE TABLE watchlist (symbol VARCHAR(32) PRIMARY KEY, name VARCHAR(200), added_at DATETIME);
        INSERT INTO watchlist (symbol, name) VALUES ('TCS.NS', 'TCS');
        CREATE TABLE watchlists (id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(30));
        INSERT INTO watchlists (name) VALUES ('Mine');
        CREATE TABLE watchlist_members (list_id INTEGER, symbol VARCHAR(32), PRIMARY KEY (list_id, symbol));
        INSERT INTO watchlist_members VALUES (1, 'TCS.NS');
        CREATE TABLE alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at DATETIME, symbol VARCHAR(32), kind VARCHAR(16), profile VARCHAR(16), action VARCHAR(16), title VARCHAR(200), body TEXT, dedupe_key VARCHAR(120), delivery TEXT, is_read BOOLEAN);
        INSERT INTO alerts (kind, title) VALUES ('test', 'old alert');
        CREATE TABLE kv (key VARCHAR(120) PRIMARY KEY, value TEXT);
        INSERT INTO kv VALUES ('settings', '{}'), ('last_digest', '2026-01-01');
    """)
    c.commit(), c.close()
    code = ("from app.db import *\n init_db(); init_db()\n"
            "s = Session(engine)\n"
            "print(sorted(w.user + ':' + w.name for w in s.query(WatchList)))\n"
            "print([a.user for a in s.query(Alert)])\n"
            "print(sorted(k.key for k in s.query(KV)))\n")
    out = subprocess.run([sys.executable, "-c", code.replace("\n ", "\n")], capture_output=True, text=True, check=True,
                         cwd=Path(__file__).resolve().parent.parent,
                         env={**__import__("os").environ, "STOCKS_DB": str(db), "AUTH_REQUIRED": "true"}).stdout.splitlines()
    assert out[0] == "['asha:Mine']"           # the old list went to the earliest account
    assert out[1] == "['asha']"
    assert out[2] == "['trials_to_free', 'u:asha:last_digest', 'u:asha:settings']"  # the first is the one-time trial marker
