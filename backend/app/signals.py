"""Swing and long-term signal engines.

Each factor yields a score in [-1, 1]; the signal is the weighted sum. Pure functions
over pandas frames and plain dicts, so they are unit-testable without network access.
"""
import math

import pandas as pd

from . import indicators as ind

SWING_WEIGHTS = {"trend": .20, "rsi": .15, "macd": .20, "pivots": .15, "volume": .10, "news": .10, "sector": .10}
LONG_WEIGHTS = {"trend": .25, "momentum": .15, "returns": .10, "dip": .10, "fundamentals": .25, "sector": .10, "news": .05}
SWING_THRESHOLD = 0.30
LONG_THRESHOLD = 0.25
MIN_RR = 1.5


def _clip(x: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def _last(s: pd.Series) -> float:
    return float(s.dropna().iloc[-1])


def _f(score: float, text: str) -> dict:
    return {"score": round(score, 2), "text": text}


def _finish(profile: str, factors: dict, weights: dict, threshold: float, levels: dict | None,
            warnings: list[str], horizon: str) -> dict:
    total = sum(weights[k] * factors[k]["score"] for k in weights)
    sign = 1 if total >= 0 else -1
    agree = sum(weights[k] for k in weights if factors[k]["score"] * sign >= 0.3)
    action = "BUY" if total >= threshold else "SELL" if total <= -threshold else "WATCH"
    return {
        "profile": profile, "action": action, "score": round(total, 2), "confidence": round(agree * 100),
        "factors": [{"name": k, "weight": weights[k], **factors[k]} for k in weights],
        "levels": levels, "warnings": warnings, "horizon": horizon,
    }


# --------------------------------------------------------------------------- swing
def swing_signal(df: pd.DataFrame, prev_hlc: tuple | None, news_score: float, news_count: int,
                 sector: dict | None, earnings_in_days: int | None,
                 weights: dict | None = None, threshold: float | None = None, min_rr: float | None = None) -> dict:
    """df: daily OHLCV (>= 60 bars). prev_hlc: (high, low, close) of the last completed session.

    weights / threshold / min_rr override the defaults (used by the backtester to test variations)."""
    weights = weights or SWING_WEIGHTS
    threshold = SWING_THRESHOLD if threshold is None else threshold
    min_rr = MIN_RR if min_rr is None else min_rr
    c = df["close"]
    last = float(c.iloc[-1])
    a = _last(ind.atr(df))
    sma20, sma50 = _last(ind.sma(c, 20)), _last(ind.sma(c, 50))
    r = ind.rsi(c)
    rsi_now, rsi_prev = _last(r), float(r.iloc[-4])
    line, sig, hist = ind.macd(c)
    f: dict = {}

    # trend
    if last > sma20 > sma50:
        t, tx = 1.0, "Uptrend: price above 20 and 50-day averages"
    elif last > sma50:
        t, tx = 0.3, "Above the 50-day average but below the 20-day (pullback)"
    elif last < sma20 < sma50:
        t, tx = -1.0, "Downtrend: price below 20 and 50-day averages"
    elif last < sma50:
        t, tx = -0.3, "Below the 50-day average"
    else:
        t, tx = 0.0, "No clear trend"
    # the 100-day average is the medium-term line between the 50 and 200: above it supports the trend, below it weakens it
    s100 = ind.sma(c, 100).dropna()
    if len(s100):
        above = last > float(s100.iloc[-1])
        t = max(-1.0, min(1.0, t + (0.15 if above else -0.15)))
        tx += "; above the 100-day average" if above else "; below the 100-day average"
    f["trend"] = _f(t, tx)

    # RSI
    if rsi_now < 30:
        s, tx = (0.8 if t >= -0.3 else 0.4), f"RSI {rsi_now:.0f}: oversold"
    elif rsi_now < 40 and rsi_now > rsi_prev:
        s, tx = 0.6, f"RSI {rsi_now:.0f} turning up from a low zone"
    elif rsi_now > 70:
        s, tx = -0.8, f"RSI {rsi_now:.0f}: overbought"
    elif rsi_now > 65:
        s, tx = -0.3, f"RSI {rsi_now:.0f}: stretched"
    elif 40 <= rsi_now <= 60:
        s, tx = (0.2 if t > 0 else 0.0), f"RSI {rsi_now:.0f}: neutral"
    else:
        s, tx = 0.0, f"RSI {rsi_now:.0f}"
    f["rsi"] = _f(s, tx)

    # MACD
    d = (line - sig).dropna()
    crossed_up = len(d) > 3 and d.iloc[-1] > 0 and (d.iloc[-4:-1] <= 0).any()
    crossed_dn = len(d) > 3 and d.iloc[-1] < 0 and (d.iloc[-4:-1] >= 0).any()
    h_now, h_prev = float(hist.iloc[-1]), float(hist.iloc[-2])
    if crossed_up:
        s, tx = 1.0, "MACD bullish crossover in the last 3 days"
    elif crossed_dn:
        s, tx = -1.0, "MACD bearish crossover in the last 3 days"
    elif h_now > 0:
        s, tx = (0.4, "MACD positive and strengthening") if h_now > h_prev else (0.1, "MACD positive but fading")
    else:
        s, tx = (-0.4, "MACD negative and weakening") if h_now < h_prev else (-0.1, "MACD negative but improving")
    f["macd"] = _f(s, tx)

    # pivots
    piv = None
    if prev_hlc:
        piv = ind.pivot_levels(*prev_hlc)["classic"]
        near = 0.5 * a
        if last > piv["R1"]:
            s, tx = 0.8, f"Broke above R1 {piv['R1']:.2f}"
        elif abs(last - piv["S1"]) <= near:
            s, tx = 0.7, f"Near S1 {piv['S1']:.2f}: support/bounce zone"
        elif last < piv["S1"]:
            if abs(last - piv["S2"]) <= near:
                s, tx = 0.6, f"At S2 {piv['S2']:.2f}: possible bounce zone"
            else:
                s, tx = -0.7, f"Below S1 {piv['S1']:.2f}"
        elif abs(last - piv["R1"]) <= near:
            s, tx = -0.5, f"Near R1 {piv['R1']:.2f}: resistance ahead"
        elif last > piv["P"]:
            s, tx = 0.3, f"Above pivot {piv['P']:.2f}"
        else:
            s, tx = -0.3, f"Below pivot {piv['P']:.2f}"
    else:
        s, tx = 0.0, "No pivot data"
    f["pivots"] = _f(s, tx)

    # volume
    vol = df["volume"]
    ratio = float(vol.iloc[-1] / vol.iloc[-21:-1].mean()) if vol.iloc[-21:-1].mean() > 0 else 1.0
    direction = 1 if last >= float(c.iloc[-2]) else -1
    if ratio >= 1.5:
        s, tx = direction * 0.8, f"Volume {ratio:.1f}x average on a {'up' if direction > 0 else 'down'} day"
    elif ratio >= 1.2:
        s, tx = direction * 0.4, f"Volume {ratio:.1f}x average"
    else:
        s, tx = 0.0, "Normal volume"
    f["volume"] = _f(s, tx)

    # news
    if news_count >= 2:
        s = _clip(news_score * 1.5)
        tx = f"News sentiment {news_score:+.2f} across {news_count} recent headlines"
    else:
        s, tx = 0.0, "Too little recent news"
    f["news"] = _f(s, tx)

    # sector
    f["sector"] = _sector_factor(sector, week=True)

    # levels
    lows10, highs10 = float(df["low"].iloc[-10:].min()), float(df["high"].iloc[-10:].max())
    res = [x for x in ([piv[k] for k in ("R1", "R2", "R3")] if piv else []) + [float(df["high"].iloc[-20:].max())] if x > last + a]
    sup = [x for x in ([piv[k] for k in ("S1", "S2", "S3")] if piv else []) + [float(df["low"].iloc[-20:].min())] if x < last - a]
    total_preview = sum(weights[k] * f[k]["score"] for k in weights)
    warnings: list[str] = []
    levels = None
    if total_preview >= 0:
        stop = max(last - 2 * a, lows10 - 0.25 * a)
        stop = min(stop, last - 0.5 * a)
        target = min(res) if res else last + 3 * a
        levels = {"entry": last, "stop": stop, "target": target}
    else:
        stop = min(last + 2 * a, highs10 + 0.25 * a)
        stop = max(stop, last + 0.5 * a)
        target = max(sup) if sup else last - 3 * a
        levels = {"entry": last, "stop": stop, "target": target}
    risk = abs(levels["entry"] - levels["stop"])
    levels["rr"] = round(abs(levels["target"] - levels["entry"]) / risk, 2) if risk else None
    levels = {k: (round(v, 2) if v is not None else None) for k, v in levels.items()}
    levels["atr"] = round(a, 2)

    out = _finish("swing", f, weights, threshold, levels, warnings, "3-15 trading days")

    if out["action"] == "BUY" and (levels["rr"] or 0) < min_rr:
        out["action"] = "WATCH"
        warnings.append(f"Bullish setup, but reward:risk is only {levels['rr']} (need {min_rr}+). Wait for a better entry")
    if earnings_in_days is not None and 0 <= earnings_in_days <= 7:
        warnings.append(f"Results due in {earnings_in_days} day(s): expect a gap either way")
        if earnings_in_days <= 2 and out["action"] in ("BUY", "SELL"):
            out["action"] = "WATCH"
            warnings.append("Held at WATCH until results are out")
    if out["action"] == "SELL":
        warnings.append("SELL = exit/avoid for cash-segment holders; levels shown are for reference")
    return out


def _sector_factor(sector: dict | None, week: bool) -> dict:
    if not sector:
        return _f(0.0, "No sector data")
    sec = sector["sector_returns"]
    if week:
        base, rel = sec.get("1w"), sector.get("stock_vs_sector_1m")
        scale_b = 3.0
        txt_b = f"{sector['sector']} sector {base:+.1f}% this week" if base is not None else ""
    else:
        base, rel = sec.get("3m"), sector.get("stock_vs_sector_1m")
        scale_b = 10.0
        txt_b = f"{sector['sector']} sector {base:+.1f}% over 3 months" if base is not None else ""
    if base is None:
        return _f(0.0, "No sector data")
    s = _clip(base / scale_b) * 0.6 + (_clip(rel / 8) * 0.4 if rel is not None else 0)
    tx = txt_b + (f"; stock {rel:+.1f}% vs sector over 1 month" if rel is not None else "")
    return _f(s, tx)


# --------------------------------------------------------------------------- long term
def long_term_signal(daily: pd.DataFrame, weekly: pd.DataFrame, profile: dict,
                     news_score: float, news_count: int, sector: dict | None) -> dict:
    c = daily["close"]
    last = float(c.iloc[-1])
    sma50 = _last(ind.sma(c, 50))
    sma200_s = ind.sma(c, 200).dropna()
    sma200 = float(sma200_s.iloc[-1]) if len(sma200_s) else None
    sma100_s = ind.sma(c, 100).dropna()
    sma100 = float(sma100_s.iloc[-1]) if len(sma100_s) else None
    f: dict = {}

    # trend vs 200-DMA
    if sma200 is None:
        f["trend"] = _f(0.0, "Not enough history for the 200-day average")
    elif last > sma200 and sma50 > sma200:
        f["trend"] = _f(1.0, "Above a rising 200-day average with 50-day above it (golden-cross zone)")
    elif last > sma200:
        f["trend"] = _f(0.3, "Above the 200-day average but the 50-day is still below it")
    elif sma50 > sma200:
        f["trend"] = _f(-0.3, "Below the 200-day average (50-day still above): weakening")
    else:
        f["trend"] = _f(-1.0, "Below the 200-day average with 50-day below it (death-cross zone)")
    # the 100-day average is the middle step: holding above it confirms the trend, losing it is an early warning
    if sma100 is not None:
        above = last > sma100
        f["trend"] = _f(max(-1.0, min(1.0, f["trend"]["score"] + (0.15 if above else -0.15))),
                        f["trend"]["text"] + ("; above the 100-day average" if above else "; below the 100-day average"))

    # weekly momentum
    wc = weekly["close"]
    _, _, wh = ind.macd(wc)
    wr = _last(ind.rsi(wc))
    s = 0.5 * (1 if float(wh.iloc[-1]) > 0 else -1) + 0.5 * _clip((wr - 50) / 20)
    f["momentum"] = _f(s, f"Weekly MACD {'positive' if wh.iloc[-1] > 0 else 'negative'}, weekly RSI {wr:.0f}")

    # returns
    def mapping(r: float) -> float:
        return 0.7 if r > 25 else 0.3 if r > 10 else 0.0 if r > 0 else -0.3 if r > -10 else -0.7

    r1 = (last / float(c.iloc[-252]) - 1) * 100 if len(c) > 252 else None
    r3 = ((last / float(wc.iloc[-156])) ** (1 / 3) - 1) * 100 if len(wc) > 156 else None
    parts = []
    if r1 is not None:
        parts.append(mapping(r1))
    if r3 is not None:
        parts.append(0.7 if r3 > 18 else 0.4 if r3 > 10 else 0.0 if r3 > 0 else -0.5)
    txt = ", ".join(x for x in [f"1-year {r1:+.0f}%" if r1 is not None else "", f"3-year {r3:+.0f}%/yr" if r3 is not None else ""] if x)
    f["returns"] = _f(sum(parts) / len(parts) if parts else 0.0, txt or "Not enough history")

    # dip within an uptrend
    hi52 = float(profile.get("fiftyTwoWeekHigh") or c.iloc[-252:].max())
    dd = (last / hi52 - 1) * 100
    tscore = f["trend"]["score"]
    if tscore > 0 and -25 <= dd <= -10:
        f["dip"] = _f(0.7, f"{dd:.0f}% below the 52-week high while the trend is intact: accumulation zone")
    elif tscore > 0 and dd > -5:
        f["dip"] = _f(-0.1, f"Near the 52-week high ({dd:.0f}%): avoid chasing")
    elif tscore <= 0 and dd < -30:
        f["dip"] = _f(-0.5, f"{dd:.0f}% below the high with a broken trend")
    else:
        f["dip"] = _f(0.0, f"{dd:.0f}% from the 52-week high")

    # fundamentals
    fs, notes = 0.0, []
    roe, de, eg, rg, pe = (profile.get(k) for k in ("returnOnEquity", "debtToEquity", "earningsGrowth", "revenueGrowth", "trailingPE"))
    financial = (profile.get("sector") == "Financial Services")
    if roe is not None:
        fs += 0.5 if roe > .25 else 0.3 if roe > .15 else -0.2 if roe < .08 else 0
        notes.append(f"ROE {roe * 100:.0f}%")
    if de is not None and not financial:
        fs += 0.2 if de < 50 else -0.4 if de > 150 else 0
        notes.append(f"Debt/equity {de:.0f}%")
    if eg is not None:
        fs += 0.3 if eg > .10 else -0.4 if eg < 0 else 0
        notes.append(f"earnings growth {eg * 100:.0f}%")
    if rg is not None:
        fs += 0.2 if rg > .08 else -0.2 if rg < 0 else 0
        notes.append(f"revenue growth {rg * 100:.0f}%")
    if pe is not None:
        fs += 0.2 if 0 < pe < 25 else -0.4 if pe > 60 else -0.5 if pe < 0 else 0
        notes.append(f"P/E {pe:.0f}")
    f["fundamentals"] = _f(_clip(fs), ", ".join(notes) if notes else "No fundamentals available")

    f["sector"] = _sector_factor(sector, week=False)
    if news_count >= 2:
        f["news"] = _f(_clip(news_score * 1.5), f"News sentiment {news_score:+.2f}")
    else:
        f["news"] = _f(0.0, "Too little recent news")

    zone_lo = min(sma200 or last * .95, sma50)
    levels = {
        "entry": round(last, 2),
        "accumulate_zone": [round(min(zone_lo, last), 2), round(min(max(sma50, zone_lo), last), 2)],
        "invalidation": round((sma200 or float(wc.iloc[-52:].min())) * 0.95, 2),
        "target": round(max(hi52, last * 1.25), 2),
    }
    out = _finish("long_term", f, LONG_WEIGHTS, LONG_THRESHOLD, levels, [], "6-24 months")
    out["label"] = {"BUY": "ACCUMULATE", "SELL": "REDUCE / AVOID", "WATCH": "HOLD / WAIT"}[out["action"]]
    return out
