import numpy as np
import pandas as pd

from app import signals
from app.news import aggregate_sentiment, headline_score


def frame(closes, vol=1_000_000):
    c = pd.Series(closes, dtype=float)
    return pd.DataFrame({
        "open": c.shift().fillna(c.iloc[0]), "high": c * 1.01, "low": c * 0.99, "close": c,
        "volume": [vol] * len(c),
    })


def uptrend(n=260, start=100, step=0.4):
    rng = np.random.default_rng(1)
    return frame(start + np.arange(n) * step + rng.normal(0, 0.5, n))


SECTOR_UP = {"sector": "IT", "sector_returns": {"1w": 3.0, "3m": 12.0}, "stock_vs_sector_1m": 4.0}
SECTOR_DOWN = {"sector": "IT", "sector_returns": {"1w": -3.0, "3m": -12.0}, "stock_vs_sector_1m": -4.0}


def hlc(df):
    r = df.iloc[-2]
    return float(r["high"]), float(r["low"]), float(r["close"])


def test_swing_uptrend_is_bullish_with_sane_levels():
    df = uptrend()
    out = signals.swing_signal(df, hlc(df), 0.4, 6, SECTOR_UP, None)
    assert out["score"] > 0
    lv = out["levels"]
    assert lv["stop"] < lv["entry"] < lv["target"]


def test_swing_downtrend_is_bearish_with_inverted_levels():
    df = frame(np.linspace(200, 100, 260))
    out = signals.swing_signal(df, hlc(df), -0.5, 6, SECTOR_DOWN, None)
    assert out["score"] < 0
    lv = out["levels"]
    assert lv["target"] < lv["entry"] < lv["stop"]


def test_earnings_tomorrow_forces_watch():
    df = uptrend()
    out = signals.swing_signal(df, hlc(df), 0.9, 8, SECTOR_UP, 1)
    assert out["action"] == "WATCH"
    assert any("Results due" in w for w in out["warnings"])


def test_weights_sum_to_one():
    assert abs(sum(signals.SWING_WEIGHTS.values()) - 1) < 1e-9
    assert abs(sum(signals.LONG_WEIGHTS.values()) - 1) < 1e-9


def test_confidence_between_0_and_100():
    df = uptrend()
    out = signals.swing_signal(df, hlc(df), 0, 0, None, None)
    assert 0 <= out["confidence"] <= 100


STRONG = {"returnOnEquity": 0.3, "debtToEquity": 10, "earningsGrowth": 0.2, "revenueGrowth": 0.15,
          "trailingPE": 20, "sector": "Technology", "fiftyTwoWeekHigh": 400}
WEAK = {"returnOnEquity": 0.03, "debtToEquity": 300, "earningsGrowth": -0.2, "revenueGrowth": -0.1,
        "trailingPE": 90, "sector": "Technology", "fiftyTwoWeekHigh": 400}


def weekly_of(daily):
    return daily.iloc[::5].reset_index(drop=True).pipe(lambda w: pd.concat([w] * 1)).iloc[-160:]


def test_long_term_strong_vs_weak_fundamentals():
    d = uptrend(n=800, step=0.3)
    w = weekly_of(d)
    good = signals.long_term_signal(d, w, STRONG, 0.2, 5, SECTOR_UP)
    bad = signals.long_term_signal(d, w, WEAK, 0.2, 5, SECTOR_UP)
    assert good["score"] > bad["score"]
    assert good["label"] in {"ACCUMULATE", "HOLD / WAIT", "REDUCE / AVOID"}


def test_long_term_downtrend_not_accumulate():
    d = frame(np.linspace(400, 150, 800))
    out = signals.long_term_signal(d, weekly_of(d), WEAK, -0.4, 5, SECTOR_DOWN)
    assert out["action"] != "BUY"


def test_headline_sentiment():
    assert headline_score("Infosys shares surge after strong profit beat") > 0.3
    assert headline_score("Stock plunges on fraud probe, downgrade") < -0.3
    assert headline_score("Company holds annual meeting") == 0


def test_aggregate_recency_weighting():
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)
    items = [
        {"published": (now - timedelta(hours=2)).isoformat(), "sentiment": 0.8},
        {"published": (now - timedelta(days=12)).isoformat(), "sentiment": -0.8},
    ]
    assert aggregate_sentiment(items, now)["score"] > 0.5
