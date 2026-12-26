"""New opportunities: Nifty 200 stocks in an uptrend that sit near a higher low, with recent heavy volume and RSI / MACD turning their way.

The scan only measures; the page does the filtering, so every filter reacts instantly."""
import datetime as dt
import io
import math
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import httpx

import numpy as np
import pandas as pd

from . import ideas, indicators as ind, market, news as news_mod, search
from .nifty200 import NIFTY200

BARS = 260  # about a year of daily candles
VOL_DAYS = 20  # how many recent days of volume ratios are sent
MIN_BARS = 120  # needs the 100-day average


def zigzag(high: np.ndarray, low: np.ndarray, dev: float) -> list[dict]:
    """Percentage-reversal ZigZag (same rules as the chart): swings labelled HH / LH for highs and HL / LL for lows."""
    n = len(high)
    out: list[dict] = []
    if n < 3:
        return out
    d, cand, hi, lo = 0, 0, 0, 0
    for i in range(1, n):
        if high[i] > high[hi]:
            hi = i
        if low[i] < low[lo]:
            lo = i
        if d == 0:
            if (high[hi] - low[lo]) / low[lo] >= dev:
                if lo < hi:
                    out.append({"i": lo, "price": low[lo], "high": False}); d = 1; cand = hi
                else:
                    out.append({"i": hi, "price": high[hi], "high": True}); d = -1; cand = lo
        elif d == 1:
            if high[i] > high[cand]:
                cand = i
            elif (high[cand] - low[i]) / high[cand] >= dev:
                out.append({"i": cand, "price": high[cand], "high": True}); d = -1; cand = i
        else:
            if low[i] < low[cand]:
                cand = i
            elif (high[i] - low[cand]) / low[cand] >= dev:
                out.append({"i": cand, "price": low[cand], "high": False}); d = 1; cand = i
    if d == 1:
        out.append({"i": cand, "price": high[cand], "high": True})
    elif d == -1:
        out.append({"i": cand, "price": low[cand], "high": False})
    ph = pl = None
    for s in out:
        s["label"] = ""
        if s["high"]:
            if ph is not None:
                s["label"] = "HH" if s["price"] > ph else "LH"
            ph = s["price"]
        else:
            if pl is not None:
                s["label"] = "HL" if s["price"] > pl else "LL"
            pl = s["price"]
    return out


def zigzag_dev(high: np.ndarray, low: np.ndarray, close: np.ndarray, mult: float = 2.5) -> float:
    m = min(len(high), 60)
    return max(0.004, mult * float(np.mean((high[-m:] - low[-m:]) / close[-m:])))


def _num(x) -> float | None:
    return None if x is None or pd.isna(x) else round(float(x), 2)


BREAK_DAYS = 20  # how far back a breakout is looked for


def _breakouts(c: np.ndarray, h: np.ndarray, swings: list[dict], s50: np.ndarray, s100: np.ndarray) -> tuple[dict | None, dict | None]:
    """The latest breakout in the last 20 days that still holds (the price is still above the level).

    Up breakout: a close above the highest high of the 20 days before it.
    Down-trend breakout: a close above the last lower high (LH) while the stock was in a downtrend (its last swing low
    a lower low and the 50-day average under the 100-day), i.e. a falling stock that has broken its falling resistance."""
    n = len(c)
    close = float(c[-1])

    def pack(level: float, k: int) -> dict:
        return {"level": round(float(level), 2), "days_ago": int(n - 1 - k), "pct_above": round(float((close - level) / level * 100), 1)}

    up = down = None
    for k in range(n - 1, max(n - 1 - BREAK_DAYS, 21), -1):
        if up is None:
            level = float(np.max(h[k - 20:k]))
            if c[k] > level >= c[k - 1] and close > level:
                up = pack(level, k)
        if down is None:
            before = [s for s in swings if s["i"] <= k - 2 and s.get("label")]
            lhs = [s for s in before if s["high"] and s["label"] == "LH"]
            lows = [s for s in before if not s["high"]]
            if lhs and lows and not np.isnan(s50[k - 1]) and not np.isnan(s100[k - 1]):
                level = float(lhs[-1]["price"])
                # downtrend: the last swing low was a lower low and the 50-day average sits under the 100-day
                if c[k] > level >= c[k - 1] and close > level and lows[-1]["label"] == "LL" and s50[k - 1] < s100[k - 1]:
                    down = pack(level, k)
    return up, down


CHANNEL_BARS = 120  # the trend channel is fitted to about six months of closes


def _channel(c: np.ndarray) -> dict | None:
    """A straight line through the last 120 closes (log scale) with a band 2 standard deviations either side:
    its slope (% per 20 days) and where the price sits in it (0 = on the lower line, 100 = on the upper line)."""
    m = min(len(c), CHANNEL_BARS)
    y = np.log(c[-m:])
    x = np.arange(m)
    slope, icpt = np.polyfit(x, y, 1)
    sd = float(np.std(y - (slope * x + icpt)))
    if sd <= 0:
        return None
    mid = slope * (m - 1) + icpt
    pos = (y[-1] - (mid - 2 * sd)) / (4 * sd) * 100
    return {"slope_pct": round(float(math.exp(slope * 20) - 1) * 100, 1), "pos": int(round(float(np.clip(pos, -20, 120)))),
            "lower": round(float(math.exp(mid - 2 * sd)), 2), "upper": round(float(math.exp(mid + 2 * sd)), 2)}


def _retest(c: np.ndarray, swings: list[dict]) -> dict | None:
    """The latest higher high (HH) that price later closed above (a real breakout: it ran 3% or more past it and never closed
    3% back under it) and that price has now come back to, within 1.5% under to 4% over the level: the retest of the broken level."""
    n = len(c)
    close = float(c[-1])
    best = None
    for s in swings:
        if not (s["high"] and s["label"] == "HH"):
            continue
        lvl, i = float(s["price"]), s["i"]
        above = np.nonzero(c[i + 3:] > lvl)[0]
        if len(above) == 0:
            continue
        k = i + 3 + int(above[0])
        if n - 1 - k > 60 or k >= n - 1:
            continue
        top = float(np.max(c[k:]))
        gap = (close - lvl) / lvl * 100
        if top < lvl * 1.03 or float(np.min(c[k:])) < lvl * 0.97 or not -1.5 <= gap <= 4 or top < close * 1.01:
            continue
        best = {"level": round(lvl, 2), "broke_days_ago": int(n - 1 - k), "gap_pct": round(gap, 1), "ran_pct": round((top - lvl) / lvl * 100, 1)}
    return best


def _volume_quality(o, c, h, l, rv, low_i: int | None, hi_i: int | None) -> dict:
    """The heaviest green and red day of the last 10, how strong the green one closed, whether it sits at the swing low,
    and whether volume dried up while the stock pulled back (quiet selling)."""
    n = len(c)
    out: dict = {"buy": None, "sell": None, "dryup": None}
    greens = [k for k in range(n - 10, n) if c[k] >= o[k]]
    reds = [k for k in range(n - 10, n) if c[k] < o[k]]
    if greens:
        k = max(greens, key=lambda x: rv[x])
        rng = h[k] - l[k]
        out["buy"] = {"ratio": round(float(rv[k]), 1), "days_ago": int(n - 1 - k), "close_pos": round(float((c[k] - l[k]) / rng), 2) if rng > 0 else 0.5,
                      "at_low": bool(low_i is not None and abs(k - low_i) <= 3)}
    if reds:
        k = max(reds, key=lambda x: rv[x])
        out["sell"] = {"ratio": round(float(rv[k]), 1), "days_ago": int(n - 1 - k)}
    if low_i is not None and hi_i is not None and low_i - hi_i >= 3:
        out["dryup"] = round(float(np.mean(rv[hi_i + 1:low_i + 1])), 2)
    return out


def measure(df: pd.DataFrame) -> dict | None:
    """Everything the page filters on, for one stock's daily candles."""
    df = df.tail(BARS)
    if len(df) < MIN_BARS:
        return None
    o, c, h, l, v = (df[k].to_numpy(dtype=float) for k in ("open", "close", "high", "low", "volume"))
    n = len(c)
    close = float(c[-1])
    cs = df["close"]
    avgs = {k: ind.sma(cs, k).iloc[-1] for k in (50, 100, 200)}  # 200 is empty for stocks with under 200 candles

    sw = zigzag(h, l, zigzag_dev(h, l, c))
    last_high = next((s for s in reversed(sw) if s["high"] and s["label"]), None)
    last_low = next((s for s in reversed(sw) if not s["high"] and s["label"]), None)

    def level(s: dict | None, above: bool) -> dict | None:
        """A swing's price, how far the price is from it (as % above it, or below it when `above`) and how long ago it formed."""
        if not s:
            return None
        gap = (s["price"] - close) / close * 100 if above else (close - s["price"]) / s["price"] * 100
        return {"label": s["label"], "price": round(float(s["price"]), 2), "gap_pct": round(float(gap), 2), "days_ago": int(n - 1 - s["i"])}

    # the swing high just before that higher low: when it is a higher high, the stock is coming down from HH to HL
    higher_high = None
    if last_low and last_low["label"] == "HL":
        before = next((s for s in reversed(sw) if s["high"] and s["i"] < last_low["i"]), None)
        if before and before["label"] == "HH":
            higher_high = {"price": round(float(before["price"]), 2), "days_ago": int(n - 1 - before["i"]),
                           "fall_pct": round(float((before["price"] - last_low["price"]) / before["price"] * 100), 1)}

    up_break, down_break = _breakouts(c, h, sw, ind.sma(cs, 50).to_numpy(), ind.sma(cs, 100).to_numpy())

    # each of the last 20 days' volume against the average of the 20 days before it
    ratios, ups = [], []
    for i in range(n - VOL_DAYS, n):
        avg = float(np.mean(v[max(0, i - 20):i]))
        ratios.append(round(float(v[i] / avg), 1) if avg > 0 else 0.0)
        ups.append(bool(c[i] >= o[i]))  # a green candle, the same colour its volume bar has on the chart

    r = ind.rsi(cs)
    line, sig, hist = ind.macd(cs)

    rv = np.zeros(n)  # every day's volume against the average of the 20 days before it
    for i in range(20, n):
        avg = float(np.mean(v[i - 20:i]))
        rv[i] = v[i] / avg if avg > 0 else 0.0
    ch = _channel(c)
    hl_swing = last_low if last_low and last_low["label"] == "HL" else None
    structure_up = bool(last_high and last_high["label"] == "HH" and hl_swing)  # the last swings were a higher high and a higher low
    uptrend = bool(structure_up and ch and ch["slope_pct"] > 0.3)
    retest = _retest(c, sw)
    hi_before = next((s for s in reversed(sw) if s["high"] and last_low and s["i"] < last_low["i"]), None)
    vq = _volume_quality(o, c, h, l, rv, last_low["i"] if last_low else None, hi_before["i"] if hi_before else None)

    # a stop under the nearest support below the price: the last swing low, or the broken level (a failed breakout / retest)
    cands = []
    if last_low:
        cands.append(float(last_low["price"]) * 0.99)
    if up_break:
        cands.append(up_break["level"] * 0.99)
    if retest:
        cands.append(retest["level"] * 0.97)
    stop = max((x for x in cands if x < close * 0.995), default=None)
    # a target at the upper channel line or the last swing high, whichever is higher and above the price
    tops = [x for x in (ch["upper"] if ch else None, float(last_high["price"]) if last_high else None) if x and x > close * 1.01]
    target = max(tops) if tops else None
    rr = round(min(10.0, (target - close) / (close - stop)), 1) if stop and target else None  # capped: a stop hugging the price gives silly ratios

    rsi_now, rsi_before = float(r.iloc[-1]), float(r.iloc[-4])
    sell = []  # reasons to think about booking profit
    last_hl = next((s for s in reversed(sw) if not s["high"] and s["label"] == "HL" and n - 1 - s["i"] <= 90), None)  # the last higher low that held
    if last_hl and close < float(last_hl["price"]) * 0.998:
        sell.append({"key": "broke", "level": "danger", "text": f"Closed below the last higher low ({last_hl['price']:.2f}): the uptrend structure is broken. Exit or tighten the stop."})
    if ch and ch["pos"] >= 90:
        sell.append({"key": "top", "level": "warn", "text": "At the top of its channel: a good place to book part of the profit."})
    if vq["sell"] and vq["sell"]["ratio"] >= 2 and vq["sell"]["days_ago"] <= 2 and ((ch and ch["pos"] >= 60) or close >= float(np.max(h[-20:])) * 0.95):
        sell.append({"key": "redvol", "level": "warn", "text": f"Heavy selling ({vq['sell']['ratio']}× the usual volume on a red day) near the highs: big sellers may be leaving."})
    if rsi_now > 70 and (rsi_now < rsi_before or float(hist.iloc[-1]) < float(hist.iloc[-2])):
        sell.append({"key": "rsi", "level": "warn", "text": f"RSI {rsi_now:.0f} is overbought and momentum is turning down."})
    return {
        "price": round(close, 2), "change_pct": round(float((c[-1] - c[-2]) / c[-2] * 100), 2),
        "as_of": df.index[-1].date().isoformat(),
        "sma50": _num(avgs[50]), "sma100": _num(avgs[100]), "sma200": _num(avgs[200]),
        "higher_high": higher_high,
        "up_break": up_break, "down_break": down_break,
        "at_hh": level(last_high, True) if last_high and last_high["label"] == "HH" else None,  # last swing high when it is a higher high; gap_pct = % the price is below it (negative once above it)
        "lower_high": level(last_high, True) if last_high and last_high["label"] == "LH" else None,
        "lower_low": level(last_low, False) if last_low and last_low["label"] == "LL" else None,
        "higher_low": level(last_low, False) if last_low and last_low["label"] == "HL" else None,
        "vol_ratios": ratios, "vol_up": ups,
        "ret": {k: (round(float((c[-1] / c[-1 - b] - 1) * 100), 1) if n > b else None) for k, b in (("m1", 21), ("m3", 63), ("m6", 126))},  # return over about 1, 3 and 6 months
        "uptrend": uptrend, "structure_up": structure_up, "channel": ch, "retest": retest, "vol_q": vq,
        "stop": round(stop, 2) if stop else None, "target": round(target, 2) if target else None, "rr": rr, "sell": sell,
        "rsi": round(rsi_now, 1), "rsi_prev": round(rsi_before, 1),
        "macd": round(float(line.iloc[-1]), 2), "macd_signal": round(float(sig.iloc[-1]), 2),
        "macd_hist": round(float(hist.iloc[-1]), 3), "macd_hist_prev": round(float(hist.iloc[-2]), 3),
    }


def scan(extra: list[str]) -> list[dict]:
    """Nifty 200 plus any stock on your watchlists."""
    symbols = list(dict.fromkeys([f"{k}.NS" for k in NIFTY200] + extra))

    def go():
        def one(sym: str):
            # measured once per stock and kept 10 minutes, so a warm-up of the Nifty 200 also serves every user's own watchlist stocks
            try:
                m = market._cached(("newopp1", sym), 600, lambda: measure(market.fetch_history(sym, "1d")))
            except Exception:  # noqa: BLE001 - one failing symbol must not break the page
                return None
            if not m:
                return None
            short = sym.replace(".NS", "")
            name, industry = NIFTY200.get(short, (short, ideas.SECTOR_OF.get(sym, "Other")))
            if short not in NIFTY200:
                try:
                    name = search_names.get(short, short)
                except Exception:  # noqa: BLE001
                    pass
            cap = ideas._market_cap_cr(sym)
            return {"symbol": sym, "name": name, "sector": industry, "market_cap_cr": cap, "cap_class": ideas.cap_class(cap), **m}

        try:
            search_names = {s["symbol"]: s["name"] for s in search._load()}
        except Exception:  # noqa: BLE001
            search_names = {}
        with ThreadPoolExecutor(8) as pool:
            rows = [x for x in pool.map(one, symbols) if x]
        dl = delivery()
        for r in rows:
            r["delivery"] = dl.get(r["symbol"].replace(".NS", ""))
            r["score"] = score(r)
        return rows

    return market._cached(("newopps", tuple(sorted(symbols))), 600, go)


# ---------------------------------------------------------------- news
# what a headline is about; the page treats a positive headline with one of these as a catalyst
TAGS = {
    "Results": r"\b(results?|earnings|net profit|profit|q[1-4]|quarter(?:ly)?|revenue|pat|ebitda)\b",
    "Orders": r"\b(orders?|contracts?|bags|wins?|won|secures?|awarded|letter of intent|loi|deals?)\b",
    "Upgrade": r"\b(upgrade[sd]?|initiates?|target price|price target|buy rating|outperform|overweight)\b",
    "Dividend": r"\b(dividend|bonus|buyback|stock split)\b",
    "Expansion": r"\b(expansion|expands?|capex|acquisitions?|acquires?|partnership|launch(?:es)?|commissions?)\b",
}
MAX_NEWS = 60


def tag_headline(title: str) -> list[str]:
    t = title.lower()
    return [k for k, pat in TAGS.items() if re.search(pat, t)]


def about(title: str, name: str, symbol: str) -> bool:
    """The headline really names the company (a short ticker such as KEI also matches unrelated stories)."""
    clean = news_mod._clean_name(name)
    first = clean.split()[0] if clean else ""
    if clean and re.search(re.escape(clean), title, re.I):
        return True
    if len(first) >= 4 and re.search(rf"\b{re.escape(first)}\b", title, re.I):
        return True
    return bool(re.search(rf"\b{re.escape(symbol)}\b", title))  # the ticker as written, in capitals


def news_check(symbols: list[str]) -> dict[str, dict]:
    """Recent headlines (last 14 days) for each stock with a tone and what they are about. The page decides what counts as confirming."""
    try:
        names = {s["symbol"]: s["name"] for s in search._load()}
    except Exception:  # noqa: BLE001
        names = {}

    def one(sym: str):
        short = sym.replace(".NS", "")
        name = NIFTY200[short][0] if short in NIFTY200 else names.get(short, short)
        try:
            items = news_mod.fetch_news(sym, name, limit=20)
        except Exception:  # noqa: BLE001
            items = []
        items = [i for i in items if about(i["title"], name, short)]
        agg = news_mod.aggregate_sentiment(items)
        heads = [{**i, "tags": tag_headline(i["title"])} for i in items]
        return sym, {"score": agg["score"], "label": agg["label"], "count": agg["count"], "headlines": heads[:6]}

    with ThreadPoolExecutor(6) as pool:
        return dict(pool.map(one, symbols[:MAX_NEWS]))


# ---------------------------------------------------------------- delivery %, results dates
# NSE publishes the share of each day's traded shares that were actually taken home (delivered). A volume spike with a high
# delivery % is real buying by investors; a spike with a low one is mostly day traders.
_deliv: dict = {"t": 0.0, "v": {}}
_dlock = threading.Lock()
DELIVERY_URL = "https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{:%d%m%Y}.csv"


def _load_delivery() -> dict[str, dict]:
    days = [d for d in (dt.date.today() - dt.timedelta(days=i) for i in range(0, 14)) if d.weekday() < 5]

    def get(d: dt.date):
        try:
            r = httpx.get(DELIVERY_URL.format(d), headers={"User-Agent": "Mozilla/5.0"}, timeout=25, follow_redirects=True)
            return d, r.text if r.status_code == 200 else None
        except Exception:  # noqa: BLE001
            return d, None

    with ThreadPoolExecutor(6) as pool:
        files = [(d, t) for d, t in pool.map(get, days) if t][:5]  # the 5 latest trading days that were published
    series: dict[str, list[float]] = {}
    for _, text in files:  # newest first
        df = pd.read_csv(io.StringIO(text), skipinitialspace=True)
        df.columns = [c.strip() for c in df.columns]
        df = df[df["SERIES"].astype(str).str.strip() == "EQ"]
        pct = pd.to_numeric(df["DELIV_PER"], errors="coerce")
        for sym, p in zip(df["SYMBOL"].astype(str).str.strip(), pct):
            if not pd.isna(p):
                series.setdefault(sym, []).append(float(p))
    return {s: {"latest": round(v[0], 1), "avg": round(sum(v) / len(v), 1), "days": len(v)} for s, v in series.items()}


def delivery() -> dict[str, dict]:
    """{symbol: {latest, avg, days}} of delivery % from NSE's daily file; empty when NSE can't be reached (kept 6 hours)."""
    with _dlock:
        if time.time() - _deliv["t"] < (21600 if _deliv["v"] else 900):
            return _deliv["v"]
        try:
            v = _load_delivery()
        except Exception:  # noqa: BLE001
            v = {}
        _deliv["t"] = time.time() if v else time.time() - 21600 + 900  # on failure try again in 15 minutes
        if v:
            _deliv["v"] = v
        return _deliv["v"]


def results_dates(symbols: list[str]) -> dict[str, dict | None]:
    """Next results (earnings) date for each stock, from Yahoo, kept 12 hours. {symbol: {date, days}} or None when unknown."""
    import yfinance as yf

    def one(sym: str):
        def go():
            try:
                cal = yf.Ticker(sym).calendar
                dates = [d for d in (cal.get("Earnings Date") or []) if d >= dt.date.today()]
                return {"date": min(dates).isoformat(), "days": (min(dates) - dt.date.today()).days} if dates else None
            except Exception:  # noqa: BLE001
                return None
        return sym, market._cached(("results", sym), 43200, go)

    with ThreadPoolExecutor(6) as pool:
        return dict(pool.map(one, symbols[:MAX_NEWS]))


# ---------------------------------------------------------------- score and the buy check
def score(m: dict) -> int:
    """0-100: how many things line up for a buy. An uptrend (20), a low spot in the channel (15), volume quality (30),
    RSI (10), MACD (10), reward against risk (10) and delivery % (5)."""
    s = 20 if m.get("uptrend") else 0
    ch = m.get("channel")
    if ch:
        s += 15 if ch["pos"] <= 25 else 10 if ch["pos"] <= 45 else 4 if ch["pos"] <= 70 else -10 if ch["pos"] > 90 else 0
    b = (m.get("vol_q") or {}).get("buy")
    if b:
        s += 15 if b["ratio"] >= 3 else 10 if b["ratio"] >= 2 else 5 if b["ratio"] >= 1.5 else 0
        if b["ratio"] >= 1.5:
            s += (5 if b["at_low"] else 0) + (5 if b["close_pos"] >= 0.5 else 0)
    dry = (m.get("vol_q") or {}).get("dryup")
    if dry is not None and dry < 0.9:
        s += 5
    if 40 <= m["rsi"] <= 65 and m["rsi"] > m["rsi_prev"]:
        s += 10
    elif 40 <= m["rsi"] <= 70:
        s += 5
    if m["macd"] > m["macd_signal"] or m["macd_hist"] > m["macd_hist_prev"]:
        s += 10
    if m.get("rr"):
        s += 10 if m["rr"] >= 3 else 7 if m["rr"] >= 2 else 3 if m["rr"] >= 1.5 else 0
    d = m.get("delivery")
    if d and d["latest"] >= 50:
        s += 5
    return max(0, min(100, s))


def buy_checks(m: dict, results: dict | None) -> dict:
    """The checklist shown before a buy: each check is good / warn / bad / na with a plain-language line, and an overall verdict."""
    checks: list[dict] = []

    def add(key: str, title: str, status: str, detail: str):
        checks.append({"key": key, "title": title, "status": status, "detail": detail})

    ch, vq = m.get("channel"), m.get("vol_q") or {}
    add("trend", "Uptrend structure", "good" if m["uptrend"] else "bad",
        "The channel slopes up and the last swings were a higher high and a higher low." if m["uptrend"]
        else "Not an uptrend by the channel and swing rules (needs a rising channel, a higher high and a higher low). Buying here is a bet on a reversal.")
    if ch:
        pos = ch["pos"]
        add("channel", "Place in the channel", "good" if pos <= 45 else "warn" if pos <= 80 else "bad",
            f"{pos}% of the way up its channel ({ch['lower']:.2f} to {ch['upper']:.2f}). " + ("Near the lower line: the cheap part of the range." if pos <= 45 else "Middle of the range." if pos <= 80 else "Extended near the top line: chasing here has the least room left."))
    b, sl = vq.get("buy"), vq.get("sell")
    if b and b["ratio"] >= 2:
        add("vol", "Heavy buying volume", "good", f"A green day on {b['ratio']}× the usual volume, {'today' if b['days_ago'] == 0 else str(b['days_ago']) + ' days ago'}.")
    elif b and b["ratio"] >= 1.5:
        add("vol", "Heavy buying volume", "warn", f"Only {b['ratio']}× the usual volume on its best green day in 10 days. Not a clear institutional footprint yet.")
    else:
        add("vol", "Heavy buying volume", "bad", "No heavy green volume in the last 10 days. Without it there is no sign big buyers are in.")
    if sl and sl["ratio"] >= 2:
        add("redvol", "Heavy selling volume", "bad", f"A red day on {sl['ratio']}× the usual volume, {'today' if sl['days_ago'] == 0 else str(sl['days_ago']) + ' days ago'}: big sellers were active.")
    if b and b["ratio"] >= 1.5:
        bits = [("closed in the upper half of its range" if b["close_pos"] >= 0.5 else "closed in the lower half of its range (buyers did not hold the move)"),
                ("at the swing low" if b["at_low"] else "not at the swing low")]
        dry = vq.get("dryup")
        if dry is not None:
            bits.append("volume dried up during the pullback" if dry < 0.9 else "volume stayed heavy during the pullback")
        good = b["close_pos"] >= 0.5 and (b["at_low"] or (dry is not None and dry < 0.9))
        add("quality", "Quality of the volume", "good" if good else "warn", "The spike " + ", ".join(bits) + ".")
    dl = m.get("delivery")
    if dl:
        add("delivery", "Delivery % (real buying)", "good" if dl["latest"] >= 50 else "bad" if dl["latest"] < 35 else "warn",
            f"{dl['latest']}% of the last day's shares were delivered ({dl['avg']}% average over {dl['days']} days). Above 50% means investors, not day traders, did the trading.")
    else:
        add("delivery", "Delivery % (real buying)", "na", "Not available from NSE right now.")
    rsi = m["rsi"]
    add("rsi", "RSI", "bad" if rsi > 70 else "good" if 40 <= rsi <= 65 and rsi > m["rsi_prev"] else "warn",
        f"RSI {rsi:.0f}, " + ("overbought, so it is stretched." if rsi > 70 else "rising from a healthy zone." if 40 <= rsi <= 65 and rsi > m["rsi_prev"] else "not yet rising from a healthy zone (40 to 65)."))
    mac_ok = m["macd"] > m["macd_signal"] or m["macd_hist"] > m["macd_hist_prev"]
    add("macd", "MACD", "good" if mac_ok else "warn", "Above its signal line or its histogram is rising: momentum is turning up." if mac_ok else "Below its signal line and falling: momentum is still down.")
    if m.get("rr") and m.get("stop") and m.get("target"):
        add("rr", "Reward against risk", "good" if m["rr"] >= 2 else "warn" if m["rr"] >= 1.2 else "bad",
            f"Stop {m['stop']:.2f} ({(m['price'] - m['stop']) / m['price'] * 100:.1f}% below), target {m['target']:.2f} ({(m['target'] - m['price']) / m['price'] * 100:.1f}% above): about {m['rr']} to 1.")
    else:
        add("rr", "Reward against risk", "na", "No clear stop or target below / above the price.")
    if results:
        d = results["days"]
        add("results", "Results date", "bad" if d <= 7 else "warn" if d <= 14 else "good",
            f"Results on {results['date']} (in {d} day{'s' if d != 1 else ''}). " + ("Buying just before results is a coin flip." if d <= 14 else "No results soon."))
    else:
        add("results", "Results date", "na", "Date not known.")
    for t in m["sell"]:
        add("sell_" + t["key"], "Sell trigger active", "bad", t["text"])

    bad = sum(c["status"] == "bad" for c in checks)
    warn = sum(c["status"] == "warn" for c in checks)
    if any(c["key"] == "sell_broke" for c in checks) or not m["uptrend"] or bad >= 2:
        verdict, headline = "avoid", "Not a good buy right now"
    elif bad == 1 or warn >= 3:
        verdict, headline = "wait", "Wait or buy small: some checks are not met"
    else:
        verdict, headline = "good", "The setup lines up"
    return {"verdict": verdict, "headline": headline, "checks": checks}


def analyse(symbols: list[str]) -> dict[str, dict]:
    """The full analysis of any stocks (the buy-check popup and the sell alerts on the Portfolio page)."""
    dl = delivery()

    def one(sym: str):
        try:
            m = measure(market.fetch_history(sym, "1d"))
        except Exception as e:  # noqa: BLE001
            return sym, {"error": str(e)}
        if not m:
            return sym, {"error": "Not enough price history"}
        m["delivery"] = dl.get(sym.replace(".NS", ""))
        m["score"] = score(m)
        return sym, m

    with ThreadPoolExecutor(6) as pool:
        out = dict(pool.map(one, symbols[:40]))
    res = results_dates([s for s, m in out.items() if "error" not in m]) if len(out) <= 3 else {}
    for sym, m in out.items():
        if "error" not in m:
            m["results"] = res.get(sym)
            m["check"] = buy_checks(m, m["results"])
    return out


def swing_view(sym: str) -> dict | None:
    """The same measurements as the New opportunity scan for any one stock (swing levels, volume, RSI, MACD, channel, delivery, score), kept 10 minutes.
    The Trade ideas page uses it to filter by pullback, at HH and at HL."""
    def go():
        try:
            m = measure(market.fetch_history(sym, "1d"))
        except Exception:  # noqa: BLE001
            return None
        if m:
            m["delivery"] = delivery().get(sym.replace(".NS", ""))
            m["score"] = score(m)
        return m

    return market._cached(("swingview", sym), 600, go)
