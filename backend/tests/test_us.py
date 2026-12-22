"""The US stocks page has watchlists of its own, apart from the Indian ones."""
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import auth, market
from app.config import config
from app.db import KV, Alert, Holding, User, WatchItem, WatchList, WatchMember, engine, init_db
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
    df = pd.DataFrame({"open": [1.0], "high": [2.0], "low": [1.0], "close": [1.5], "volume": [10]},
                      index=pd.DatetimeIndex(["2026-12-21 10:30"], tz="Asia/Kolkata"))
    monkeypatch.setattr(market, "fetch_history", lambda symbol, interval: df)
    monkeypatch.setattr(market, "display_name", lambda s: s)
    yield
    auth._fails.clear()


@pytest.fixture
def client():
    return TestClient(app)


def head(client, name="asha"):
    auth.create_user(name, PW)
    return {"Authorization": "Bearer " + client.post("/api/auth/login", json={"username": name, "password": PW}).json()["token"]}


def test_us_lists_start_with_a_few_big_stocks_and_apart_from_the_indian_ones(client):
    h = head(client)
    india = client.get("/api/watchlist", headers=h).json()
    us = client.get("/api/watchlist?market=us", headers=h).json()
    assert {x["symbol"] for x in india} >= {"RELIANCE.NS"} and not any(x["symbol"] == "AAPL" for x in india)
    assert {x["symbol"] for x in us} == {"AAPL", "MSFT", "NVDA", "GOOGL", "AMZN"}
    assert len(client.get("/api/lists?market=us", headers=h).json()) == 3


def test_adding_a_us_stock_goes_only_to_the_us_lists(client):
    h = head(client)
    r = client.post("/api/watchlist", headers=h, json={"symbol": "tsla", "market": "us"})
    assert r.status_code == 201 and r.json()["symbol"] == "TSLA"
    assert any(x["symbol"] == "TSLA" for x in client.get("/api/watchlist?market=us", headers=h).json())
    assert not any(x["symbol"] == "TSLA" for x in client.get("/api/watchlist", headers=h).json())
    assert client.post("/api/watchlist", headers=h, json={"symbol": "BRK.B", "market": "us"}).json()["symbol"] == "BRK-B"
    assert client.post("/api/watchlist", headers=h, json={"symbol": "RELIANCE.NS", "market": "us"}).status_code == 422


def test_a_us_list_cannot_take_an_indian_stock_and_the_other_way_round(client):
    h = head(client)
    us_list = client.get("/api/lists?market=us", headers=h).json()[0]["id"]
    assert client.post("/api/watchlist", headers=h, json={"symbol": "INFY", "list_id": us_list}).status_code == 404  # an Indian add into a US list


def test_us_lists_are_created_and_kept_per_market(client):
    h = head(client)
    assert client.post("/api/lists", headers=h, json={"name": "Tech", "market": "us"}).status_code == 201
    assert client.post("/api/lists", headers=h, json={"name": "Tech"}).status_code == 201  # the same name is fine in the other market
    assert client.post("/api/lists", headers=h, json={"name": "Tech", "market": "us"}).status_code == 422
    assert len(client.get("/api/lists?market=us", headers=h).json()) == 4
    assert len(client.get("/api/lists", headers=h).json()) == 4


def test_symbol_rules():
    assert market.normalize_symbol("aapl", "us") == "AAPL"
    assert market.normalize_symbol("TCS") == "TCS.NS"
    with pytest.raises(ValueError):
        market.normalize_symbol("not a ticker!", "us")
    assert market.is_us_symbol("AAPL") and market.is_us_symbol("BRK-B")
    assert not any(market.is_us_symbol(s) for s in ("TCS.NS", "^NSEI", "GC=F", "USDINR=X", "DX-Y.NYB", "MCX:GOLD"))
