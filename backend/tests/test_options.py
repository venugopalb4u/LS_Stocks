import pytest

from app import options as op


def leg(ltp, oi, prev_oi, close=None, iv=20):
    return {"instrument_key": "NSE_FO|1", "market_data": {"ltp": ltp, "oi": oi, "prev_oi": prev_oi,
            "close_price": close if close is not None else ltp, "volume": 10}, "option_greeks": {"iv": iv, "delta": .5}}


def payload(spot, strikes):
    """strikes: {strike: (call_oi, call_prev, put_oi, put_prev)}"""
    return {"status": "success", "data": [
        {"expiry": "2026-12-29", "strike_price": k, "underlying_spot_price": spot,
         "call_options": leg(10, c, cp), "put_options": leg(10, p, pp)}
        for k, (c, cp, p, pp) in strikes.items()]}


BULL = {90: (100, 100, 900, 700), 95: (200, 200, 1500, 1000), 100: (600, 600, 800, 700),
        105: (900, 900, 300, 300), 110: (1500, 1500, 100, 100)}
BEAR = {90: (100, 100, 200, 200), 95: (200, 200, 300, 300), 100: (800, 600, 700, 700),
        105: (1600, 1000, 300, 300), 110: (2000, 1500, 100, 100)}


def test_parse_chain_computes_oi_change_and_sorts():
    c = op.parse_chain(payload(100, {105: (5, 3, 1, 1), 95: (1, 1, 6, 2)}))
    assert [r["strike"] for r in c["rows"]] == [95, 105]
    assert c["rows"][0]["put"]["oi_change"] == 4 and c["rows"][1]["call"]["oi_change"] == 2
    assert c["spot"] == 100


def test_max_pain_is_the_balanced_strike():
    rows = op.parse_chain(payload(100, {90: (0, 0, 100, 0), 100: (100, 0, 100, 0), 110: (100, 0, 0, 0)}))["rows"]
    assert op.max_pain(rows) == 100


def test_bullish_chain_signal():
    a = op.oi_signals(op.parse_chain(payload(100, BULL)))
    assert a["signal"]["label"] == "BULLISH" and a["pcr"] > 1
    assert a["support"] == 95 and a["resistance"] == 110


def test_bearish_chain_signal():
    a = op.oi_signals(op.parse_chain(payload(100, BEAR)))
    assert a["signal"]["label"] == "BEARISH" and a["pcr"] < 1
    assert a["resistance"] == 110


def test_support_resistance_respect_spot():
    a = op.oi_signals(op.parse_chain(payload(100, BULL)))
    assert a["support"] <= 100 <= a["resistance"]


def test_buildup_labels():
    assert op.buildup_label(True, True) == "Long buildup"
    assert op.buildup_label(False, True) == "Short buildup"
    assert op.buildup_label(True, False) == "Short covering"
    assert op.buildup_label(False, False) == "Long unwinding"


def test_overall_buildup_uses_price_and_net_oi_change():
    c = op.parse_chain(payload(100, BEAR))  # net OI up
    assert op.oi_signals(c, price_change_pct=-1.0)["buildup"] == "Short buildup"
    assert op.oi_signals(c, price_change_pct=+1.0)["buildup"] == "Long buildup"


def test_key_strikes_tag_writing():
    d = payload(100, {100: (900, 500, 100, 100), 90: (10, 10, 10, 10)})
    d["data"][0]["call_options"]["market_data"]["ltp"] = 8  # premium fell vs close 10 while OI rose
    ks = op.oi_signals(op.parse_chain(d))["key_strikes"]
    top = next(k for k in ks if k["type"] == "CE" and k["strike"] == 100)
    assert top["buildup"] == "Short buildup" and top["oi_change"] == 400


def test_table_rows_marks_atm_and_pcr():
    c = op.parse_chain(payload(99, BULL))
    t = op.table_rows(c, width=1)
    assert [r["strike"] for r in t] == [95, 100, 105] and [r["atm"] for r in t] == [False, True, False]
    assert t[1]["pcr"] == pytest.approx(800 / 600, abs=0.01)


def test_unavailable_when_not_connected(monkeypatch):
    monkeypatch.setattr(op.upstox, "connected", lambda: False)
    monkeypatch.setattr(op.upstox, "instrument_key", lambda s: "NSE_EQ|X")
    with pytest.raises(op.OptionsUnavailable, match="Upstox"):
        op.fetch_expiries("ZZZ.NS")
