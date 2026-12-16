import numpy as np
import pandas as pd
import pytest

from app import backtest as bt
from app.market import IST


def bars(rows, start="2025-01-01"):
    """rows: list of (open, high, low, close) after 60 flat warm-up bars at 100."""
    flat = [(100, 101, 99, 100)] * bt.WARMUP
    allrows = flat + rows
    idx = pd.date_range(start, periods=len(allrows), freq="B", tz=IST)
    return pd.DataFrame(allrows, index=idx, columns=["open", "high", "low", "close"]).assign(volume=1_000_000)


def fake_buy_once(monkeypatch, stop, target, fire_at):
    """Signal returns BUY exactly once, on the bar with index `fire_at` (len(prefix)-1)."""
    def fake(df, prev_hlc, ns, nc, sector, earn, weights=None, threshold=None, min_rr=None):
        buy = len(df) - 1 == fire_at
        return {"action": "BUY" if buy else "WATCH", "score": 0.5,
                "levels": {"entry": 100, "stop": stop, "target": target},
                "factors": [{"name": "trend", "score": 1.0}]}
    monkeypatch.setattr(bt.signals, "swing_signal", fake)


P = bt.Params(cost_pct=0.0, max_hold=5)
FIRE = bt.WARMUP  # signal on the first tradable bar


def test_target_hit_exits_at_target_and_enters_next_open(monkeypatch):
    fake_buy_once(monkeypatch, stop=95, target=110, fire_at=FIRE)
    df = bars([(100, 101, 99, 100),            # signal bar (index 60)
               (101, 104, 100, 103),            # entry at open 101
               (103, 111, 102, 110)])           # target 110 hit
    r = bt.simulate(df, None, P)
    t = r["trades"][0]
    assert t["entry"] == 101 and t["exit"] == 110 and t["reason"] == "target"
    assert t["return_pct"] == pytest.approx((110 / 101 - 1) * 100, abs=0.01)


def test_stop_wins_when_bar_touches_both(monkeypatch):
    fake_buy_once(monkeypatch, 95, 110, FIRE)
    df = bars([(100, 101, 99, 100), (101, 102, 100, 101), (101, 115, 90, 100)])
    t = bt.simulate(df, None, P)["trades"][0]
    assert t["reason"] == "stop" and t["exit"] == 95


def test_gap_down_through_stop_exits_at_open(monkeypatch):
    fake_buy_once(monkeypatch, 95, 110, FIRE)
    df = bars([(100, 101, 99, 100), (101, 102, 100, 101), (90, 92, 88, 91)])
    t = bt.simulate(df, None, P)["trades"][0]
    assert t["reason"] == "stop" and t["exit"] == 90


def test_time_exit_after_max_hold(monkeypatch):
    fake_buy_once(monkeypatch, 80, 130, FIRE)
    df = bars([(100, 101, 99, 100)] + [(101, 103, 100, 102)] * 8)
    t = bt.simulate(df, None, P)["trades"][0]
    assert t["reason"] == "time" and t["days"] == 5 and t["exit"] == 102


def test_entry_skipped_when_gap_breaks_the_plan(monkeypatch):
    fake_buy_once(monkeypatch, 95, 110, FIRE)
    df = bars([(100, 101, 99, 100), (120, 121, 119, 120), (120, 121, 119, 120)])  # opens above target
    assert bt.simulate(df, None, P)["trades"] == []


def test_costs_reduce_return(monkeypatch):
    fake_buy_once(monkeypatch, 95, 110, FIRE)
    df = bars([(100, 101, 99, 100), (100, 101, 99, 100), (100, 111, 99, 110)])
    free = bt.simulate(df, None, bt.Params(cost_pct=0.0))["trades"][0]["return_pct"]
    paid = bt.simulate(df, None, bt.Params(cost_pct=0.5))["trades"][0]["return_pct"]
    assert free - paid == pytest.approx(1.1, abs=0.05)  # 0.5% per side on entry and exit value


def test_one_position_at_a_time(monkeypatch):
    def always_buy(df, *a, **k):
        return {"action": "BUY", "score": .5, "levels": {"entry": 100, "stop": 50, "target": 500},
                "factors": [{"name": "trend", "score": 1}]}
    monkeypatch.setattr(bt.signals, "swing_signal", always_buy)
    df = bars([(100, 101, 99, 100)] * 12)
    trades = bt.simulate(df, None, bt.Params(cost_pct=0, max_hold=4))["trades"]
    for a, b in zip(trades, trades[1:]):
        assert b["entry_date"] >= a["exit_date"]


def test_equity_curve_aligned_and_flat_without_trades(monkeypatch):
    monkeypatch.setattr(bt.signals, "swing_signal", lambda *a, **k: {"action": "WATCH", "levels": None, "factors": [], "score": 0})
    df = bars([(100, 101, 99, 100)] * 10)
    r = bt.simulate(df, None, P)
    assert len(r["equity"]) == len(r["buyhold"]) and (r["equity"] == 1.0).all()


def test_stats_and_factor_split():
    trades = [{"return_pct": 5, "days": 4, "reason": "target", "factors": {"trend": 1.0, "rsi": 0}},
              {"return_pct": -2, "days": 3, "reason": "stop", "factors": {"trend": 0.0, "rsi": 0.8}},
              {"return_pct": -1, "days": 5, "reason": "time", "factors": {"trend": 0.9, "rsi": 0}}]
    s = bt.trade_stats(trades)
    assert s["trades"] == 3 and s["win_rate"] == pytest.approx(33.3, abs=0.1)
    assert s["profit_factor"] == pytest.approx(5 / 3, abs=0.01)
    f = {x["factor"]: x for x in bt.factor_stats(trades)}
    assert f["trend"]["bullish"]["n"] == 2 and f["trend"]["bullish"]["avg"] == 2.0


def test_max_drawdown():
    assert bt.max_drawdown(pd.Series([1, 1.2, 0.9, 1.0])) == pytest.approx(-25.0)


def test_real_signal_runs_on_synthetic_trend():
    rng = np.random.default_rng(3)
    c = 100 + np.cumsum(rng.normal(0.15, 1.0, 400))
    idx = pd.date_range("2024-01-01", periods=400, freq="B", tz=IST)
    df = pd.DataFrame({"open": c, "high": c * 1.01, "low": c * 0.99, "close": c, "volume": 1e6}, index=idx)
    out = bt.run({"X.NS": df}, {"X.NS": pd.Series(c, index=idx)}, bt.Params(years=1), today=idx[-1])
    assert "summary" in out and len(out["curve"]["time"]) == len(out["curve"]["strategy"])
