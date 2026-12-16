"""Walk-forward backtest of the swing signal on daily NSE data.

Rules, chosen to avoid flattering the results:
- The signal is computed from data up to the close of day t only (no look-ahead).
- A BUY is entered at the *next day's open*; stop and target are the signal's own levels.
- If a bar touches both stop and target, the stop is assumed to hit first.
- A gap through the stop exits at the open (worse than the stop); a gap over the target fills at the open.
- A trade that hits neither is closed at the close after `max_hold` bars.
- One position per stock at a time, long-only (cash segment), costs charged on both sides.

What it cannot test: news sentiment (no history, scored 0), results-date warnings (no history), and the
long-term signal (needs historical fundamentals). Sector strength uses the sector index's own history.
"""
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from . import signals

WINDOW = 160  # bars of history handed to the signal on each day
WARMUP = 60
FACTORS = list(signals.SWING_WEIGHTS)


@dataclass
class Params:
    years: int = 3
    threshold: float = signals.SWING_THRESHOLD
    min_rr: float = signals.MIN_RR
    max_hold: int = 15
    cost_pct: float = 0.15  # per side, % (brokerage + STT + stamp + GST + slippage, roughly)
    weights: dict = field(default_factory=lambda: dict(signals.SWING_WEIGHTS))


def _sector_ctx(sec: np.ndarray | None, close: np.ndarray, i: int) -> dict | None:
    if sec is None or i < 22 or np.isnan(sec[i]) or np.isnan(sec[i - 21]):
        return None
    pct = lambda a, b: (a / b - 1) * 100  # noqa: E731
    return {
        "sector": "sector",
        "sector_returns": {"1w": pct(sec[i], sec[i - 5]), "3m": pct(sec[i], sec[i - 63]) if i >= 63 else None},
        "stock_vs_sector_1m": pct(close[i], close[i - 21]) - pct(sec[i], sec[i - 21]),
    }


def simulate(df: pd.DataFrame, sector_close: pd.Series | None, p: Params, start_date=None) -> dict:
    """Runs one stock. Returns trades and a daily equity curve (starts at 1.0, marked to market)."""
    o, h, l, c = (df[k].to_numpy(float) for k in ("open", "high", "low", "close"))
    n = len(df)
    sec = sector_close.reindex(df.index, method="ffill").to_numpy(float) if sector_close is not None else None
    cost = p.cost_pct / 100
    first = WARMUP
    if start_date is not None:
        first = max(WARMUP, int((df.index < start_date).sum()))

    trades, eq, curve = [], 1.0, []
    pos = pending = None
    for i in range(first, n):
        if pending is not None and pos is None:
            entry = o[i]
            if pending["stop"] < entry < pending["target"]:  # skip gaps that already broke the plan
                pos = {**pending, "i": i, "entry": entry, "base": eq}
        pending = None

        if pos is not None:
            reason = price = None
            if l[i] <= pos["stop"]:
                reason, price = "stop", min(pos["stop"], o[i])
            elif h[i] >= pos["target"]:
                reason, price = "target", max(pos["target"], o[i])
            elif i - pos["i"] >= p.max_hold:
                reason, price = "time", c[i]
            if reason:
                eq = pos["base"] * (1 - cost) * (price / pos["entry"]) * (1 - cost)
                trades.append({
                    "entry_date": df.index[pos["i"]].date().isoformat(), "exit_date": df.index[i].date().isoformat(),
                    "entry": round(pos["entry"], 2), "exit": round(float(price), 2), "reason": reason,
                    "days": i - pos["i"], "return_pct": round((eq / pos["base"] - 1) * 100, 2),
                    "score": pos["score"], "factors": pos["factors"],
                })
                pos = None
            else:
                eq_now = pos["base"] * (1 - cost) * c[i] / pos["entry"]
                curve.append(eq_now)
        if pos is None:
            curve.append(eq)
            if i < n - 1:
                sig = signals.swing_signal(
                    df.iloc[max(0, i - WINDOW + 1): i + 1], (h[i], l[i], c[i]), 0.0, 0,
                    _sector_ctx(sec, c, i), None,
                    weights=p.weights, threshold=p.threshold, min_rr=p.min_rr)
                lv = sig["levels"]
                if sig["action"] == "BUY" and lv:
                    pending = {"stop": lv["stop"], "target": lv["target"], "score": sig["score"],
                               "factors": {f["name"]: f["score"] for f in sig["factors"]}}
    if pos is not None:  # still open at the end: close at the last close, flagged
        eq = pos["base"] * (1 - cost) * (c[-1] / pos["entry"]) * (1 - cost)
        trades.append({
            "entry_date": df.index[pos["i"]].date().isoformat(), "exit_date": df.index[-1].date().isoformat(),
            "entry": round(pos["entry"], 2), "exit": round(float(c[-1]), 2), "reason": "open",
            "days": n - 1 - pos["i"], "return_pct": round((eq / pos["base"] - 1) * 100, 2),
            "score": pos["score"], "factors": pos["factors"]})
        curve[-1] = eq
    idx = df.index[first:]
    return {"trades": trades, "equity": pd.Series(curve, index=idx),
            "buyhold": pd.Series(c[first:] / c[first], index=idx)}


def max_drawdown(s: pd.Series) -> float:
    if s.empty:
        return 0.0
    return float(((s / s.cummax()) - 1).min() * 100)


def trade_stats(trades: list[dict]) -> dict:
    if not trades:
        return {"trades": 0}
    r = np.array([t["return_pct"] for t in trades])
    wins, losses = r[r > 0], r[r <= 0]
    gross_loss = -losses.sum()
    reasons: dict[str, int] = {}
    for t in trades:
        reasons[t["reason"]] = reasons.get(t["reason"], 0) + 1
    return {
        "trades": len(r), "win_rate": round(float((r > 0).mean() * 100), 1),
        "avg_return": round(float(r.mean()), 2),
        "avg_win": round(float(wins.mean()), 2) if len(wins) else 0.0,
        "avg_loss": round(float(losses.mean()), 2) if len(losses) else 0.0,
        "profit_factor": round(float(wins.sum() / gross_loss), 2) if gross_loss > 0 else None,
        "best": round(float(r.max()), 2), "worst": round(float(r.min()), 2),
        "avg_days": round(float(np.mean([t["days"] for t in trades])), 1), "exits": reasons,
    }


def factor_stats(trades: list[dict]) -> list[dict]:
    """For each factor: how trades did when that factor was clearly bullish (>= 0.3) at entry vs not."""
    out = []
    for name in FACTORS:
        on = [t["return_pct"] for t in trades if t["factors"].get(name, 0) >= 0.3]
        off = [t["return_pct"] for t in trades if t["factors"].get(name, 0) < 0.3]
        fmt = lambda xs: {"n": len(xs), "avg": round(float(np.mean(xs)), 2) if xs else None,  # noqa: E731
                          "win": round(float(np.mean([x > 0 for x in xs]) * 100), 1) if xs else None}
        out.append({"factor": name, "bullish": fmt(on), "other": fmt(off)})
    return out


def run(frames: dict[str, pd.DataFrame], sectors: dict[str, pd.Series | None], p: Params, today=None) -> dict:
    today = today or pd.Timestamp.now(tz="Asia/Kolkata")
    start = today - pd.DateOffset(years=p.years)
    per_stock, all_trades, eqs, bhs = [], [], {}, {}
    for sym, df in frames.items():
        if len(df) < WARMUP + 30:
            per_stock.append({"symbol": sym, "error": "Not enough history"})
            continue
        r = simulate(df, sectors.get(sym), p, start_date=start)
        for t in r["trades"]:
            t["symbol"] = sym
        all_trades += r["trades"]
        eqs[sym], bhs[sym] = r["equity"], r["buyhold"]
        st = trade_stats(r["trades"])
        invested = sum(t["days"] for t in r["trades"]) / max(1, len(r["equity"])) * 100
        per_stock.append({
            "symbol": sym, "trades": st["trades"], "win_rate": st.get("win_rate"),
            "strategy_return": round(float(r["equity"].iloc[-1] - 1) * 100, 1),
            "buyhold_return": round(float(r["buyhold"].iloc[-1] - 1) * 100, 1),
            "max_drawdown": round(max_drawdown(r["equity"]), 1), "time_in_market": round(invested, 0)})
    if not eqs:
        return {"error": "No stock had enough history", "per_stock": per_stock}

    port = pd.DataFrame(eqs).sort_index().ffill().fillna(1.0).mean(axis=1)
    bh = pd.DataFrame(bhs).sort_index().ffill().fillna(1.0).mean(axis=1)
    to_time = lambda ix: [int(ts.timestamp()) + 19800 for ts in ix]  # noqa: E731
    all_trades.sort(key=lambda t: t["entry_date"])
    stats = trade_stats(all_trades)
    return {
        "params": {"years": p.years, "threshold": p.threshold, "min_rr": p.min_rr, "max_hold": p.max_hold,
                   "cost_pct": p.cost_pct, "weights": p.weights},
        "summary": {**stats, "strategy_return": round(float(port.iloc[-1] - 1) * 100, 1),
                    "buyhold_return": round(float(bh.iloc[-1] - 1) * 100, 1),
                    "max_drawdown": round(max_drawdown(port), 1),
                    "buyhold_drawdown": round(max_drawdown(bh), 1)},
        "curve": {"time": to_time(port.index), "strategy": [round(float(v), 4) for v in port],
                  "buyhold": [round(float(v), 4) for v in bh]},
        "per_stock": per_stock, "factors": factor_stats(all_trades),
        "trades": [{k: v for k, v in t.items() if k != "factors"} for t in all_trades[-200:]],
        "notes": ["News sentiment and results-date warnings can't be backtested (no history): they count as neutral.",
                  "The long-term signal needs historical fundamentals, so only the swing signal is tested.",
                  "Prices are Yahoo's split-adjusted daily data; costs are an estimate."],
    }
