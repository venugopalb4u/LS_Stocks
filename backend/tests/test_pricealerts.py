import pandas as pd
import pytest

from app import market, pricealerts
from app.db import init_db


def _quotes(monkeypatch, price):
    monkeypatch.setattr(market, "fetch_quotes", lambda syms: [{"symbol": s, "ok": True, "price": price, "change_pct": 1.0} for s in syms])


def test_validate_rejects_bad_input():
    for args in (("", 10, 1), ("X.NS", "abc", 1), ("X.NS", 0, 1), ("X.NS", 100, -1), ("X.NS", 10, 10)):
        with pytest.raises(ValueError):
            pricealerts.validate(*args)
    assert pricealerts.validate("x.ns", "1525", "20") == ("X.NS", 1525.0, 20.0)


def test_reached_within_range_or_crossed():
    it = {"price": 1525.0, "tol": 20.0, "last": None}
    assert pricealerts.reached(it, 1540) and pricealerts.reached(it, 1505)
    assert not pricealerts.reached(it, 1560)
    assert pricealerts.reached({**it, "last": 1600.0}, 1500.0 - 40) is True  # jumped through the level
    assert not pricealerts.reached({**it, "last": 1600.0}, 1580.0)


def test_check_marks_reached_and_creates_alert(monkeypatch):
    init_db()
    u = "pa-test-user"
    item = pricealerts.add(u, "POLYMED.NS", 1525, 20, "pull-back")
    _quotes(monkeypatch, 1700)
    out = pricealerts.check(u)
    assert out[0]["status"] == "active" and out[0]["now"] == 1700
    _quotes(monkeypatch, 1530)
    out = pricealerts.check(u)
    assert out[0]["status"] == "hit" and out[0]["hit_price"] == 1530
    assert pricealerts.public(out)[0]["id"] == item["id"]
    assert pricealerts.rearm(u, item["id"]) and pricealerts.load(u)[0]["status"] == "active"
    assert pricealerts.remove(u, item["id"]) and pricealerts.load(u) == []


def _history(monkeypatch, path):
    days = pd.date_range("2026-01-01", periods=len(path), freq="D", tz="Asia/Kolkata")
    df = pd.DataFrame({"open": path, "high": [v * 1.005 for v in path], "low": [v * 0.995 for v in path], "close": path}, index=days)
    monkeypatch.setattr(market, "fetch_history", lambda s, i: df)


def _path(*points):
    return [a + (b - a) * k / 15 for a, b in zip(points, points[1:]) for k in range(15)] + [points[-1]]


def _fresh(user):
    init_db()
    for i in pricealerts.load(user):
        pricealerts.remove(user, i["id"])
    return user


def test_buy_level_fires_at_or_below_even_after_a_gap(monkeypatch):
    u = _fresh("pa-gap")
    pricealerts.add(u, "A.NS", 154, 1.5, side="hh", pct=-23, ref=200, ref_date="2026-01-01")
    _quotes(monkeypatch, 170)
    assert pricealerts.check(u)[0]["status"] == "active"
    _quotes(monkeypatch, 120)  # far below the range, e.g. a gap down
    assert pricealerts.check(u)[0]["status"] == "hit"
    pricealerts.rearm(u, pricealerts.load(u)[0]["id"])
    assert pricealerts.check(u)[0]["status"] == "active"  # not again while it is still below
    _quotes(monkeypatch, 180)
    pricealerts.check(u)
    _quotes(monkeypatch, 154)
    assert pricealerts.check(u)[0]["status"] == "hit"


def test_buy_level_follows_a_new_high_and_never_moves_down(monkeypatch):
    u = _fresh("pa-hh")
    item = pricealerts.add(u, "B.NS", 154, 1.54, side="hh", pct=-23, ref=200, ref_date="2026-01-01", follow=True, tol_auto=True)
    assert item["note"] == "Buy: 23% below HH 200.00"
    _history(monkeypatch, _path(200, 260, 240))
    _quotes(monkeypatch, 240)
    moved = pricealerts.check(u)[0]
    assert moved["ref"] == 261.3 and moved["price"] == 201.2 and moved["tol"] == 2.01 and "261.30" in moved["note"]
    assert moved["status"] == "active"
    _history(monkeypatch, _path(200, 210))
    stored = pricealerts.load(u)
    stored[0]["looked"] = 0
    pricealerts._save(u, stored)
    assert pricealerts.check(u)[0]["price"] == 201.2


def test_exit_level_follows_a_newer_higher_low(monkeypatch):
    u = _fresh("pa-hl")
    pricealerts.add(u, "C.NS", 99.5, 1, note="mine", side="hl", pct=0, ref=99.5, ref_date="2026-01-01", follow=True)
    _history(monkeypatch, _path(130, 100, 160, 120, 180, 140, 200, 170))
    _quotes(monkeypatch, 170)
    it = pricealerts.check(u)[0]
    assert it["price"] == 139.3 and it["note"] == "mine" and it["status"] == "active"


def test_delete_during_a_check_stays_deleted(monkeypatch):
    u = _fresh("pa-race")
    item = pricealerts.add(u, "D.NS", 100, 1)

    def quotes(syms):
        pricealerts.remove(u, item["id"])
        return [{"symbol": "D.NS", "ok": True, "price": 150, "change_pct": 0}]

    monkeypatch.setattr(market, "fetch_quotes", quotes)
    pricealerts.check(u)
    assert pricealerts.load(u) == []


def test_following_needs_a_correction():
    with pytest.raises(ValueError):
        pricealerts.add("pa-bad", "E.NS", 210, 1, side="hh", pct=5, ref=200, ref_date="2026-01-01", follow=True)


def test_already_at_level_when_set_waits_for_a_later_visit(monkeypatch):
    init_db()
    u = "pa-test-future"
    pricealerts.add(u, "X.NS", 1525, 20)
    _quotes(monkeypatch, 1530)  # already inside the range when the reminder is set
    assert pricealerts.check(u)[0]["status"] == "active"
    assert pricealerts.check(u)[0]["status"] == "active"
    _quotes(monkeypatch, 1600)  # leaves the range
    assert pricealerts.check(u)[0]["status"] == "active"
    _quotes(monkeypatch, 1535)  # comes back: now it is an event
    assert pricealerts.check(u)[0]["status"] == "hit"


def test_swing_reminder_already_past_does_not_fire(monkeypatch):
    init_db()
    u = "pa-test-swing"
    pricealerts.add(u, "Y.NS", 1400, 14, side="hl", pct=-2, ref=1428, ref_date="2026-10-01")
    _quotes(monkeypatch, 1300)  # already below the exit level
    assert pricealerts.check(u)[0]["status"] == "active"
    _quotes(monkeypatch, 1500)
    pricealerts.check(u)
    _quotes(monkeypatch, 1395)
    assert pricealerts.check(u)[0]["status"] == "hit"
