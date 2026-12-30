"""Who traded on a volume-spike day: sorting NSE's named deal clients into trading firms, funds and others, and what the day's numbers say."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import market, whotraded
from app.config import config
from app.main import app

DAY = date(2026, 12, 23)


def deal(client, side, qty, price=100.0, kind="bulk"):
    return {"kind": kind, "client": client, "side": side, "qty": qty, "price": price}


def test_round_trips_are_trading_firms_not_investors():
    rows = whotraded._clients([
        deal("JUMP TRADING FINANCIAL INDIA PRIVATE LIMITED", "BUY", 500000), deal("JUMP TRADING FINANCIAL INDIA PRIVATE LIMITED", "SELL", 500000),
        deal("SOME PERSON", "BUY", 100000), deal("SOME PERSON", "BUY", 50000),
        deal("HDFC MUTUAL FUND", "BUY", 200000, kind="block"),
        deal("GOLDMAN SACHS FUND PLC", "SELL", 300000),
    ])
    by = {r["client"]: r for r in rows}
    jump = by["JUMP TRADING FINANCIAL INDIA PRIVATE LIMITED"]
    assert jump["kind"] == "trading" and jump["churn"] and jump["net_qty"] == 0
    assert by["SOME PERSON"]["kind"] == "other" and not by["SOME PERSON"]["churn"] and by["SOME PERSON"]["buy_qty"] == 150000  # two deals, one client
    assert by["HDFC MUTUAL FUND"]["kind"] == "dii" and by["HDFC MUTUAL FUND"]["deal"] == "block"
    assert by["GOLDMAN SACHS FUND PLC"]["kind"] == "fii" and by["GOLDMAN SACHS FUND PLC"]["net_cr"] < 0
    assert rows[0]["gross_cr"] >= rows[-1]["gross_cr"]  # the biggest first


def test_a_client_that_nearly_nets_out_is_churn_whatever_its_name():
    r = whotraded._clients([deal("RAMESH KUMAR", "BUY", 100000), deal("RAMESH KUMAR", "SELL", 95000)])[0]
    assert r["churn"] and r["kind"] == "trading"  # buying and selling the same shares on the day


def _lean(clients, deliv=None, news=()):
    facts = {"volume": 10_000_000, "deliv_pct": deliv}
    return whotraded._read("XYZ", DAY, whotraded._clients(clients), facts, list(news))


def test_no_named_deal_says_so_plainly():
    lean, notes = _lean([], deliv=52.0)
    assert lean == "none" and "no bulk or block deal" in notes[0] and "52.0%" in " ".join(notes)


def test_trading_firm_churn_is_called_churn_and_low_delivery_is_explained():
    lean, notes = _lean([deal("JUMP TRADING FINANCIAL INDIA PRIVATE LIMITED", "BUY", 600000), deal("JUMP TRADING FINANCIAL INDIA PRIVATE LIMITED", "SELL", 600000)], deliv=5.8)
    text = " ".join(notes)
    assert lean == "churn" and "round-trip" in text and "squared off the same day" in text


def test_real_net_buying_by_a_fund_is_called_buying():
    lean, notes = _lean([deal("NIPPON INDIA MUTUAL FUND", "BUY", 800000, 1000.0)], deliv=61.0)
    assert lean == "buying" and "Net bought" in " ".join(notes) and "taken home" in " ".join(notes)


def test_matching_buys_and_sells_between_accounts_are_a_transfer():
    lean, notes = _lean([deal("VALIANT CAPITAL MASTER FUND L P", "BUY", 400000, 1000.0), deal("VALIANT MAURITIUS PARTNERS LIMITED", "SELL", 400000, 1000.0)])
    assert lean == "transfer" and "own accounts" in " ".join(notes)


def test_who_traded_joins_the_pieces(monkeypatch):
    market._cache.clear()
    monkeypatch.setattr(whotraded, "_deals", lambda code, day: [deal("MICROCURVES TRADING PRIVATE LIMITED", "BUY", 1000), deal("MICROCURVES TRADING PRIVATE LIMITED", "SELL", 1000)])
    monkeypatch.setattr(whotraded, "_day_facts", lambda sym, day: {"volume": 50000, "deliv_pct": 10.0, "ratio": 12.0})
    monkeypatch.setattr(whotraded, "_announcements", lambda code, day: [])
    monkeypatch.setattr(whotraded, "_promoter", lambda code: {"promoter": 50.0})
    r = whotraded.who_traded("ABC.NS", DAY)
    assert r["code"] == "ABC" and r["date"] == "2026-12-23" and r["lean"] == "churn" and r["lean_text"] and r["holding"]["promoter"] == 50.0
    assert r["clients"][0]["kind"] == "trading"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(config, "auth_required", False)
    monkeypatch.setattr(whotraded, "who_traded", lambda sym, d: {"symbol": sym, "date": d.isoformat()})
    return TestClient(app)


def test_the_endpoint_only_takes_nse_stocks_and_a_recent_past_date(client):
    ok = client.get("/api/stocks/olectra/who-traded?date=2026-12-23")
    assert ok.status_code == 200 and ok.json()["symbol"] == "OLECTRA.NS"
    assert client.get("/api/stocks/AAPL.BO/who-traded?date=2026-12-23").status_code == 400
    assert client.get("/api/stocks/%5ENSEI/who-traded?date=2026-12-23").status_code == 400  # an index has no deals
    assert client.get("/api/stocks/TCS/who-traded?date=not-a-date").status_code == 400
    assert client.get("/api/stocks/TCS/who-traded?date=2099-01-01").status_code == 400
    assert client.get("/api/stocks/TCS/who-traded?date=2001-01-01").status_code == 400


def test_a_bse_share_is_read_through_its_nse_listing(client, monkeypatch):
    from app import upstox
    monkeypatch.setattr(upstox, "nse_symbol_for_bse", lambda code: "OLECTRA" if code == "OLECTRA" else None)
    ok = client.get("/api/stocks/OLECTRA.BO/who-traded?date=2026-12-23")
    assert ok.status_code == 200 and ok.json()["symbol"] == "OLECTRA.NS" and ok.json()["via_nse"] == "OLECTRA.NS"
    assert client.get("/api/stocks/BSEONLY.BO/who-traded?date=2026-12-23").status_code == 400  # no NSE listing to read
