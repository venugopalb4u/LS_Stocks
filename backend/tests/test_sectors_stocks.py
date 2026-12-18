from app import sectors


def test_sector_stocks_best_first_and_missing_last(monkeypatch):
    monkeypatch.setattr(sectors, "members", lambda idx: [{"symbol": s + ".NS", "name": s} for s in ("AAA", "BBB", "CCC", "DDD")])
    q = {"AAA.NS": 1.2, "BBB.NS": -0.5, "CCC.NS": 3.4}
    monkeypatch.setattr(sectors.market, "fetch_quotes", lambda syms: [
        {"symbol": s, "ok": s in q, "price": 100.0, "change": 1.0, "change_pct": q.get(s)} for s in syms])
    from app import newopps
    monkeypatch.setattr(newopps, "swing_view", lambda s: None)
    out = sectors.sector_stocks("^CNXIT")
    assert [r["symbol"] for r in out["stocks"]] == ["CCC.NS", "AAA.NS", "BBB.NS", "DDD.NS"]
    assert out["stocks"][-1]["price"] is None and out["name"] == "IT"


def test_unknown_sector_has_no_members():
    assert sectors.members("^NOPE") == []
