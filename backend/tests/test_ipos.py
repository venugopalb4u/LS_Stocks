"""IPO page: reading NSE's lists, the listing-gain figures, and who may open it (admins and paid subscribers)."""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import auth, ipos, market
from app.config import config
from app.db import User, engine, init_db
from app.main import app

TODAY = date(2026, 12, 29)
PW = "correct horse 1"


def _d(offset: int, fmt: str = "%d-%b-%Y") -> str:
    return (TODAY + timedelta(days=offset)).strftime(fmt)


def _feeds(monkeypatch, current=(), upcoming=(), past=()):
    monkeypatch.setattr(ipos, "_today", lambda: TODAY)

    def nse(path):
        if path == "ipo-current-issue":
            return list(current)
        if path.startswith("all-upcoming-issues"):
            return list(upcoming) if path.endswith("=ipo") else {}  # NSE answers an empty object when there is nothing
        if path == "public-past-issues":
            return list(past)
        raise RuntimeError("unexpected " + path)

    monkeypatch.setattr(ipos, "_nse", nse)
    market._cache.pop(("ipo-base",), None)


def test_reads_nse_dates_and_prices():
    assert ipos._date("30-Dec-2026") == date(2026, 12, 30) and ipos._date("24-DEC-2026") == date(2026, 12, 24)
    assert ipos._date("2026-12-30 00:00:00") == date(2026, 12, 30)
    assert ipos._date("-") is None and ipos._date("") is None and ipos._date(None) is None
    assert ipos._nums("Rs.100 to Rs.106") == [100.0, 106.0] and ipos._nums("Rs.1,250") == [1250.0] and ipos._nums("-") == []


def test_every_stage_is_told_apart(monkeypatch):
    cur = {"symbol": "OPENCO", "companyName": "Open Co", "series": "EQ", "issueStartDate": _d(-1), "issueEndDate": _d(1), "issuePrice": "Rs.100 to Rs.106",
           "issueSize": "10000000", "issueType": "Fresh Issue", "noOfTime": "2.5"}
    soon = {"symbol": "SOONCO", "companyName": "Soon Co", "issueStartDate": _d(3), "issueEndDate": _d(5), "issuePrice": "Rs.50 to Rs.55"}
    past = [
        {"symbol": "WAITCO", "company": "Wait Co", "securityType": "Equity", "ipoStartDate": _d(-4), "ipoEndDate": _d(-2), "listingDate": "-", "issuePrice": "-", "priceRange": "Rs.90 to Rs.98"},
        {"symbol": "LISTCO", "company": "List Co", "securityType": "SME", "ipoStartDate": _d(-20), "ipoEndDate": _d(-17), "listingDate": _d(-14), "issuePrice": "    120", "priceRange": "Rs.114 to Rs.120"},
        {"symbol": "GONECO", "company": "Gone Co", "securityType": "Equity", "ipoStartDate": _d(-60), "ipoEndDate": _d(-58), "listingDate": "-", "issuePrice": "-", "priceRange": "Rs.10 to Rs.12"},
        {"symbol": "BONDCO", "company": "Bond Co", "securityType": "DEBT", "ipoStartDate": _d(-5), "ipoEndDate": _d(-3), "listingDate": "-", "issuePrice": "-", "priceRange": "Rs.1000"},
        {"symbol": "OLDCO", "company": "Old Co", "securityType": "Equity", "ipoStartDate": _d(-900), "ipoEndDate": _d(-897), "listingDate": _d(-890), "issuePrice": "50", "priceRange": "Rs.48 to Rs.50"},
    ]
    _feeds(monkeypatch, [cur], [soon], past)
    rows = {r["code"]: r for r in ipos._build_base()}
    assert {k: v["status"] for k, v in rows.items()} == {"OPENCO": "open", "SOONCO": "upcoming", "WAITCO": "closed", "LISTCO": "listed"}  # withdrawn, debt and old ones are left out
    assert rows["OPENCO"]["price_low"] == 100 and rows["OPENCO"]["price_high"] == 106 and rows["OPENCO"]["size_cr"] == 106.0  # 1 crore shares at Rs 106
    assert rows["OPENCO"]["sub"]["total"] == 2.5 and rows["OPENCO"]["board"] == "Mainboard"
    assert rows["WAITCO"]["listing_est"] == (TODAY - timedelta(days=2) + timedelta(days=3)).isoformat()  # T+3 working days (here Sat/Sun are skipped)
    assert rows["LISTCO"]["board"] == "SME" and rows["LISTCO"]["issue_price"] == 120.0


def test_listing_gain_and_the_read_of_a_listed_issue(monkeypatch):
    init_db()
    past = [{"symbol": sym, "company": sym, "securityType": "Equity", "ipoStartDate": _d(-20), "ipoEndDate": _d(-17), "listingDate": _d(-14), "issuePrice": "100", "priceRange": "Rs.95 to Rs.100"}
            for sym in ("HOT", "DIP", "UNDER", "FLAT", "NODATA")]
    _feeds(monkeypatch, past=past)
    perf = {  # open, close, high, low, last
        "HOT": dict(o=130, c=135, hi=140, lo=128, last=138), "DIP": dict(o=110, c=112, hi=150, lo=105, last=120),
        "UNDER": dict(o=95, c=92, hi=97, lo=85, last=88), "FLAT": dict(o=104, c=105, hi=110, lo=102, last=106),
    }
    for sym, p in perf.items():
        ipos._store(f"ipo:perf:{sym}", {"t": 9e12, "d": _d(-14, "%Y-%m-%d"), "n": 9, "prev": p["last"], **p})  # t in the far future: never stale
        ipos._store(f"ipo:sub:{sym}", {"t": 9e12, "none": True})
    ipos._store("ipo:perf:NODATA", {"t": 9e12, "none": True})
    ipos._store("ipo:sub:NODATA", {"t": 9e12, "none": True})
    by = {r["code"]: r for r in ipos.snapshot()["rows"]}
    assert by["HOT"]["list_gain"] == 30.0 and by["HOT"]["cur_pct"] == 38.0 and by["HOT"]["call"] == "strong"
    assert by["DIP"]["call"] == "dip" and by["DIP"]["off_high"] == -20.0  # above the issue price but 20% under its high
    assert by["UNDER"]["call"] == "below" and by["UNDER"]["cur_pct"] == -12.0
    assert by["FLAT"]["call"] == "steady"
    assert "call" not in by["NODATA"] and "cur_pct" not in by["NODATA"]  # no Yahoo data: no figures, no call


@pytest.fixture
def client(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    monkeypatch.setattr(config, "signup_mode", "full")
    with Session(engine) as s:
        s.query(User).delete()
        s.commit()
    auth._fails.clear()
    monkeypatch.setattr(ipos, "snapshot", lambda: {"rows": [], "pending": 0, "as_of": "", "source": "NSE"})
    return TestClient(app)


def _login(c, name):
    return {"Authorization": "Bearer " + c.post("/api/auth/login", json={"username": name, "password": PW}).json()["token"]}


def test_only_admins_and_paid_subscribers_may_open_it(client):
    auth.create_user("boss", PW)  # the first account is the admin
    for name, plan in (("trial", "trial"), ("free", "free"), ("month", "1m"), ("half", "6m"), ("late", "ended")):
        auth.create_user(name, PW)
        auth.set_plan(name, plan)
    ok = lambda n: client.get("/api/ipos", headers=_login(client, n)).status_code  # noqa: E731
    assert ok("boss") == 200 and ok("month") == 200 and ok("half") == 200
    r = client.get("/api/ipos", headers=_login(client, "trial"))
    assert r.status_code == 403 and r.json()["code"] == "subscribers_only"
    assert ok("free") == 403
    assert client.get("/api/ipos").status_code == 401  # not signed in
    assert auth.is_subscriber("month") and not auth.is_subscriber("trial") and not auth.is_subscriber("nobody")


def test_an_education_account_is_refused_even_with_a_paid_plan(client):
    auth.create_user("boss", PW)
    auth.create_user("learner", PW)
    auth.set_plan("learner", "3m")
    auth.set_mode("learner", "education")
    r = client.get("/api/ipos", headers=_login(client, "learner"))
    assert r.status_code == 403 and r.json()["code"] == "education_mode"
