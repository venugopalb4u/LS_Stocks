import numpy as np
import pandas as pd

from app import newopps


def frame(close, vol=None):
    n = len(close)
    close = np.asarray(close, float)
    idx = pd.bdate_range("2025-01-01", periods=n)
    return pd.DataFrame({"open": close, "high": close * 1.01, "low": close * 0.99, "close": close,
                         "volume": vol if vol is not None else np.full(n, 1000.0)}, index=idx)


def test_zigzag_labels_a_higher_low_and_a_lower_high():
    # up to 110, down to 100 (HL), up to 112 (HH), down to 104 (HL), up to 108 (LH)
    path = np.concatenate([np.linspace(90, 110, 20), np.linspace(110, 100, 10), np.linspace(100, 112, 15), np.linspace(112, 104, 10), np.linspace(104, 108, 6)])
    sw = newopps.zigzag(path * 1.001, path * 0.999, 0.04)
    labels = [s["label"] for s in sw if s["label"]]
    assert "HL" in labels and "HH" in labels and "LH" in labels


def close_above(m):
    return m["price"] > m["sma50"] > m["sma100"]


def test_measure_reads_trend_volume_and_momentum():
    close = np.concatenate([np.linspace(100, 160, 200), np.linspace(160, 150, 10), np.linspace(150, 156, 5)])
    vol = np.full(len(close), 1000.0)
    vol[-3] = 5000.0  # a heavy day three days ago
    m = newopps.measure(frame(close, vol))
    assert m["sma50"] and m["sma100"] and m["sma200"] is not None and close_above(m)
    assert max(m["vol_ratios"]) >= 4.5 and m["vol_ratios"][-3] >= 4.5
    assert set(["rsi", "macd_hist", "higher_low"]) <= set(m)


def test_measure_needs_enough_history():
    assert newopps.measure(frame(np.linspace(100, 110, 60))) is None


def test_nifty200_list_is_complete_and_has_sectors():
    from app.nifty200 import NIFTY200
    assert len(NIFTY200) == 200 and all(name and industry for name, industry in NIFTY200.values())


def test_higher_high_before_a_higher_low_is_reported():
    # rally to 120 (HH over an earlier 110), fall to 108 (HL over an earlier 100), end just above it
    path = np.concatenate([np.linspace(90, 110, 25), np.linspace(110, 100, 15), np.linspace(100, 120, 25), np.linspace(120, 108, 15), np.linspace(108, 110, 5)])
    path = np.concatenate([np.linspace(80, 90, 100), path])
    m = newopps.measure(frame(path))
    assert m["higher_low"] and m["higher_high"], m
    assert m["higher_high"]["price"] > m["higher_low"]["price"] and m["higher_high"]["fall_pct"] > 5


def test_headlines_are_tagged_by_what_they_are_about():
    assert "Results" in newopps.tag_headline("KEI Industries Q2 net profit jumps 25%")
    assert "Orders" in newopps.tag_headline("Company bags Rs 500 crore order from NTPC")
    assert "Upgrade" in newopps.tag_headline("Brokerage upgrades stock, raises target price")
    assert newopps.tag_headline("Sensex ends flat in thin trade") == []


def test_headline_must_name_the_company():
    assert newopps.about("KEI Industries bags new order", "KEI Industries Ltd.", "KEI")
    assert newopps.about("Trent shares jump after results", "Trent Ltd.", "TRENT")
    assert not newopps.about("Couple turns tiny Japanese truck into Oahu's first food truck", "KEI Industries Ltd.", "KEI")


def test_up_breakout_is_a_fresh_close_above_the_20_day_high():
    close = np.concatenate([np.full(130, 100.0) + np.sin(np.arange(130)) , [108.0, 109.0]])
    m = newopps.measure(frame(close))
    assert m["up_break"] and m["up_break"]["days_ago"] <= 1 and m["up_break"]["pct_above"] > 0
    assert m["down_break"] is None


def test_down_trend_breakout_needs_a_downtrend_and_a_close_above_the_last_lower_high():
    # falling in steps (lower highs, lower lows), then a rally that closes above the last lower high
    steps = []
    top = 200.0
    for _ in range(8):
        steps += list(np.linspace(top, top * 0.88, 12)) + list(np.linspace(top * 0.88, top * 0.95, 6))
        top *= 0.93
    path = np.array(steps)
    path = np.concatenate([path, np.linspace(path[-1], path[-1] * 1.25, 8)])
    m = newopps.measure(frame(path))
    assert m["down_break"], m
    assert m["down_break"]["pct_above"] > 0 and m["down_break"]["days_ago"] <= 10


def test_lower_high_is_reported_when_the_last_swing_high_is_lower():
    # 100 -> 130 (high), down to 110, up to 122 (a lower high), end just under it
    path = np.concatenate([np.linspace(80, 90, 100), np.linspace(90, 130, 30), np.linspace(130, 110, 15), np.linspace(110, 122, 12), np.linspace(122, 119, 4)])
    m = newopps.measure(frame(path))
    assert m["lower_high"] and m["lower_high"]["label"] == "LH"
    assert 0 <= m["lower_high"]["gap_pct"] < 6


def test_lower_low_is_reported_when_the_last_swing_low_is_lower():
    # a fall to 100, a bounce to 115, then a fall to 92 (lower low) and a small lift
    path = np.concatenate([np.linspace(130, 100, 30), np.linspace(100, 115, 12), np.linspace(115, 92, 18), np.linspace(92, 95, 5)])
    path = np.concatenate([np.linspace(140, 130, 70), path])
    m = newopps.measure(frame(path))
    assert m["lower_low"] and m["lower_low"]["label"] == "LL" and m["lower_low"]["gap_pct"] >= 0


def staircase():
    """A steady uptrend made of rallies and dips: HH, HL, HH, HL..., ending in a dip near the last higher low."""
    parts, price = [np.linspace(80, 90, 90)], 90.0
    for up, down in [(14, 6), (16, 7), (18, 8), (20, 9)]:
        top = price * (1 + up / 100)
        parts += [np.linspace(price, top, 18), np.linspace(top, top * (1 - down / 100), 10)]
        price = top * (1 - down / 100)
    return np.concatenate(parts)


def test_uptrend_needs_a_rising_channel_with_hh_and_hl():
    m = newopps.measure(frame(staircase()))
    assert m["channel"]["slope_pct"] > 0.3 and m["structure_up"] and m["uptrend"]
    down = newopps.measure(frame(staircase()[::-1].copy()))
    assert not down["uptrend"]


def test_channel_position_is_low_after_a_dip_and_high_at_the_top():
    path = staircase()
    low = newopps.measure(frame(path))["channel"]["pos"]
    top = newopps.measure(frame(np.concatenate([path, np.linspace(path[-1], path[-1] * 1.25, 12)])))["channel"]["pos"]
    assert low < top and top >= 80


def test_retest_of_a_broken_higher_high():
    # HH at 120, breaks out to 132, then returns to 121
    path = np.concatenate([np.linspace(80, 90, 100), np.linspace(90, 110, 20), np.linspace(110, 100, 10), np.linspace(100, 120, 15),
                           np.linspace(120, 112, 8), np.linspace(112, 132, 15), np.linspace(132, 121, 14)])
    m = newopps.measure(frame(path))
    assert m["retest"] and abs(m["retest"]["level"] - 120) < 3 and -1.5 <= m["retest"]["gap_pct"] <= 4
    assert newopps.measure(frame(np.linspace(80, 140, 200)))["retest"] is None  # a straight rally has nothing to retest


def test_sell_triggers_top_of_channel_and_broken_higher_low():
    path = staircase()
    hot = newopps.measure(frame(np.concatenate([path, np.linspace(path[-1], path[-1] * 1.3, 14)])))
    assert any(t["key"] == "top" for t in hot["sell"])
    broken = newopps.measure(frame(np.concatenate([path, np.linspace(path[-1], path[-1] * 0.85, 8)])))
    assert any(t["key"] == "broke" for t in broken["sell"])
    assert not any(t["key"] == "broke" for t in newopps.measure(frame(path))["sell"])


def test_buy_quality_volume_spike_at_the_low():
    path = staircase()
    vol = np.full(len(path), 1000.0)
    vol[-2] = 4000.0
    df = frame(path, vol)
    df.iloc[-2, df.columns.get_loc("open")] = path[-2] * 0.995  # a green candle
    q = newopps.measure(df)["vol_q"]
    assert q["buy"] and q["buy"]["ratio"] >= 3.5 and q["buy"]["days_ago"] == 1


def test_stop_target_and_reward_to_risk():
    m = newopps.measure(frame(staircase()))
    assert m["stop"] < m["price"] < m["target"] and 0 < m["rr"] <= 10


def test_score_and_verdict():
    m = newopps.measure(frame(staircase()))
    m["delivery"] = {"latest": 60.0, "avg": 55.0, "days": 5}
    s = newopps.score(m)
    assert 0 <= s <= 100
    c = newopps.buy_checks(m, {"date": "2030-01-01", "days": 40})
    assert c["verdict"] in ("good", "wait", "avoid") and {x["key"] for x in c["checks"]} >= {"trend", "channel", "vol", "rsi", "macd", "rr", "results"}
    assert newopps.buy_checks(m, {"date": "2030-01-01", "days": 3})["verdict"] != "good"  # results in 3 days
    flat = newopps.measure(frame(np.linspace(140, 80, 200)))
    assert newopps.buy_checks(flat, None)["verdict"] == "avoid"


def test_returns_over_one_three_and_six_months():
    m = newopps.measure(frame(np.linspace(100, 200, 200)))
    assert m["ret"]["m1"] > 0 and m["ret"]["m6"] > m["ret"]["m3"] > m["ret"]["m1"]


def test_at_hh_reports_the_last_higher_high_and_the_gap():
    m = newopps.measure(frame(staircase()))
    assert m["at_hh"] and m["at_hh"]["label"] == "HH" and m["at_hh"]["gap_pct"] > 0  # the dip ended under the last higher high
    assert newopps.measure(frame(staircase()[::-1].copy()))["at_hh"] is None


def test_swing_view_is_none_without_history(monkeypatch):
    monkeypatch.setattr(newopps.market, "fetch_history", lambda s, i: frame(np.linspace(100, 110, 40)))
    assert newopps.swing_view("ZZZ.NS") is None
