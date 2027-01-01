"""Market data via yfinance (NSE). Delayed ~15 min; swap `fetch_*` for a broker feed later."""
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time as dtime
from zoneinfo import ZoneInfo

import pandas as pd
import yfinance as yf

IST = ZoneInfo("Asia/Kolkata")

# interval -> (yfinance interval, yfinance period)
INTERVALS = {
    "1m": ("1m", "5d"),
    "5m": ("5m", "1mo"),
    "15m": ("15m", "1mo"),
    "1h": ("60m", "3mo"),
    "2h": ("60m", "3mo"),  # built from the hourly candles
    "4h": ("60m", "3mo"),
    "1d": ("1d", "2y"),
    "1wk": ("1wk", "10y"),
}

_cache: dict = {}
_lock = threading.Lock()
_pool = ThreadPoolExecutor(max_workers=8)


_key_locks: dict = {}


def _cached(key, ttl, fn):
    """TTL cache. The timestamp is taken *after* fn finishes (slow Yahoo calls used to expire instantly),
    and concurrent callers for the same key wait for one fetch instead of each starting their own."""
    with _lock:
        hit = _cache.get(key)
        if hit and time.time() - hit[0] < ttl:
            return hit[1]
        lk = _key_locks.setdefault(key, threading.Lock())
    with lk:
        with _lock:
            hit = _cache.get(key)
            if hit and time.time() - hit[0] < ttl:
                return hit[1]
        value = fn()
        with _lock:
            _cache[key] = (time.time(), value)
        return value


def normalize_symbol(raw: str, market: str = "in") -> str:
    """RELIANCE -> RELIANCE.NS ; keep .NS/.BO suffixes and ^indices as typed. For the US page: AAPL stays AAPL, BRK.B -> BRK-B."""
    s = raw.strip().upper().replace(" ", "")
    if not s:
        raise ValueError("Enter a symbol")
    if market == "us":
        s = s.replace(".", "-")
        if not re.fullmatch(r"[A-Z0-9]{1,6}(-[A-Z0-9]{1,2})?", s):
            raise ValueError("Enter a US ticker, for example AAPL")
        return s
    if s.startswith("MCX:"):  # a commodity future on MCX, e.g. MCX:GOLD (see mcx.py)
        return s
    if s.startswith("^") or s.endswith(".NS") or s.endswith(".BO") or s.endswith("=F") or s.endswith("=X") or s == "DX-Y.NYB":  # =F: futures such as GC=F (gold); =X: currencies such as USDINR=X
        return s
    return s + ".NS"


def is_market_open(now: datetime | None = None) -> bool:
    """NSE regular session, Mon-Fri 09:15-15:30 IST (exchange holidays not modelled yet)."""
    now = (now or datetime.now(IST)).astimezone(IST)
    return now.weekday() < 5 and dtime(9, 15) <= now.time() <= dtime(15, 30)


NY = ZoneInfo("America/New_York")


def is_us_symbol(symbol: str) -> bool:
    """A plain ticker such as AAPL or BRK-B: not an NSE (.NS), index (^), future (=F), currency (=X) or MCX symbol."""
    return bool(re.fullmatch(r"[A-Z0-9]{1,6}(-[A-Z0-9]{1,2})?", symbol)) and symbol != "DX-Y.NYB"


def is_us_open(now: datetime | None = None) -> bool:
    """US regular session, Mon-Fri 09:30-16:00 New York time (holidays not modelled)."""
    now = (now or datetime.now(NY)).astimezone(NY)
    return now.weekday() < 5 and dtime(9, 30) <= now.time() <= dtime(16, 0)


def _fill_open_bar(tk, raw: pd.DataFrame, interval: str) -> pd.DataFrame:
    """Yahoo sometimes sends the newest daily/weekly bar with no close yet (open, high, low and volume only), and the
    chart would then stop a session early. Give that bar the latest price as its close."""
    if interval not in ("1d", "1wk") or raw is None or raw.empty:
        return raw
    last = raw.index[-1]
    if pd.isna(raw.at[last, "Close"]) and not pd.isna(raw.at[last, "High"]):
        try:
            px = float(tk.fast_info["last_price"])
        except Exception:  # noqa: BLE001 - no price: leave the bar out as before
            return raw
        raw = raw.copy()
        raw.at[last, "Close"] = min(max(px, raw.at[last, "Low"]), raw.at[last, "High"])
    return raw


def _to_frame(raw: pd.DataFrame) -> pd.DataFrame:
    if raw is None or raw.empty:
        return pd.DataFrame(columns=["open", "high", "low", "close", "volume"])
    if isinstance(raw.columns, pd.MultiIndex):
        raw.columns = raw.columns.get_level_values(0)
    df = raw.rename(columns=str.lower)[["open", "high", "low", "close", "volume"]].dropna(subset=["close"])
    idx = df.index
    idx = idx.tz_localize(IST) if idx.tz is None else idx.tz_convert(IST)
    df.index = idx
    return df[~df.index.duplicated(keep="last")].sort_index()  # some feeds (currencies) repeat a bar; the chart needs strictly rising times


_GROUP = {"2h": 2, "4h": 4}


def _regroup(df: pd.DataFrame, hours: int) -> pd.DataFrame:
    """Join hourly candles into 2 or 4 hour ones, counted from the 9:15 open of each day (so 4H is 9:15-13:15 and 13:15-close)."""
    if df.empty:
        return df
    d = df.assign(start=df.index, day=df.index.normalize())
    d["slot"] = d.groupby("day").cumcount() // hours
    out = d.groupby(["day", "slot"]).agg(start=("start", "first"), open=("open", "first"), high=("high", "max"),
                                         low=("low", "min"), close=("close", "last"), volume=("volume", "sum"))
    out.index = pd.DatetimeIndex(out.pop("start"))
    return out.sort_index()


def fetch_history(symbol: str, interval: str) -> pd.DataFrame:
    if symbol.startswith("MCX:"):
        from . import mcx
        from . import upstox as _ux
        return _cached(("hist", symbol, interval, _ux.scope()), 4 if mcx.is_open() and interval != "1d" and interval != "1wk" else 300, lambda: mcx.history(symbol, interval))
    if interval in _GROUP:
        return _regroup(fetch_history(symbol, "1h"), _GROUP[interval])
    yf_interval, period = INTERVALS[interval]

    def go():
        tk = yf.Ticker(symbol)
        df = _to_frame(_fill_open_bar(tk, tk.history(period=period, interval=yf_interval, auto_adjust=False), interval))
        return _with_live_today(symbol, interval, _with_today_bar(symbol, interval, _with_upstox_days(symbol, interval, df)))

    intraday = interval.endswith("m") or interval == "1h"
    from . import brokers
    ttl = (4 if brokers.active() else 45) if intraday else (15 if interval == "1d" and is_market_open() else 300)  # with a live broker feed, fetch again almost every time
    from . import upstox
    return _cached(("hist", symbol, interval, upstox.scope()), ttl, go)


def _with_upstox_days(symbol: str, interval: str, df: pd.DataFrame) -> pd.DataFrame:
    """Yahoo's newest daily bars can lag or come without a close; where the Upstox account is connected its recent
    daily candles replace the same days and add any missing ones."""
    if interval != "1d" or df.empty:
        return df
    from . import upstox
    recent = upstox.recent_daily(symbol)
    if recent is None:
        return df
    recent = recent.copy()
    recent.index = recent.index.normalize()
    first = recent.index[0]
    return pd.concat([df[df.index < first], recent])


def _with_today_bar(symbol: str, interval: str, df: pd.DataFrame) -> pd.DataFrame:
    """The daily chart's last candle is today's session so far, built from today's minute candles (daily feeds only
    show a day once it has closed, or lag behind during it)."""
    if interval != "1d" or not (symbol.endswith((".NS", ".BO")) or symbol.startswith("^")):
        return df
    now = datetime.now(IST)
    if now.weekday() >= 5 or now.time() < dtime(9, 15):
        return df
    try:
        m = fetch_history(symbol, "1m")
    except Exception:  # noqa: BLE001 - keep the daily data as it is
        return df
    m = m[m.index.date == now.date()] if not m.empty else m
    if m.empty:
        return df
    row = pd.DataFrame([{"open": float(m["open"].iloc[0]), "high": float(m["high"].max()), "low": float(m["low"].min()),
                         "close": float(m["close"].iloc[-1]), "volume": float(m["volume"].sum())}],
                       index=pd.DatetimeIndex([pd.Timestamp(now.date()).tz_localize(IST)]))
    if not df.empty and df.index[-1].date() == now.date():
        df = df.iloc[:-1]
    return pd.concat([df, row])


def _with_live_today(symbol: str, interval: str, df: pd.DataFrame) -> pd.DataFrame:
    """Yahoo intraday bars lag ~15 min; replace today's bars with Upstox's real-time ones when connected."""
    if interval in ('1d', '1wk') or df.empty:
        return df
    from . import brokers
    broker = brokers.active()
    live = broker.intraday_candles(symbol, interval) if broker else None
    if live is None:
        return df
    today = datetime.now(IST).date()
    return pd.concat([df[df.index.date < today], live[live.index.date == today]])


def fetch_daily(symbol: str) -> pd.DataFrame:
    return fetch_history(symbol, "1d")


def previous_session_hlc(symbol: str):
    """H/L/C of the last *completed* trading day, used for pivot points."""
    d = fetch_daily(symbol)
    if d.empty:
        return None
    today = datetime.now(IST).date()
    done = d[d.index.date < today] if is_market_open() or d.index[-1].date() == today else d
    if done.empty:
        return None
    r = done.iloc[-1]
    return float(r["high"]), float(r["low"]), float(r["close"]), done.index[-1].date().isoformat()


def _quote_one(symbol: str) -> dict:
    try:
        fi = yf.Ticker(symbol).fast_info
        last = float(fi["last_price"])
        prev = float(fi["previous_close"])
        return {
            "symbol": symbol,
            "price": round(last, 2),
            "prev_close": round(prev, 2),
            "change": round(last - prev, 2),
            "change_pct": round((last - prev) / prev * 100, 2) if prev else 0.0,
            "day_high": round(float(fi["day_high"]), 2),
            "day_low": round(float(fi["day_low"]), 2),
            "ok": True,
        }
    except Exception as e:  # noqa: BLE001 - provider errors are varied; report per symbol
        return {"symbol": symbol, "ok": False, "error": str(e)[:120]}


def _yahoo_quotes(symbols: list[str]) -> dict[str, dict]:
    """One batched Yahoo request for all symbols (per-symbol fast_info calls piled up and starved chart loads)."""

    def go():
        try:
            raw = yf.download(symbols, period="5d", interval="1d", group_by="ticker", progress=False,
                              auto_adjust=False, threads=False)
        except Exception:  # noqa: BLE001
            raw = None
        out = {}
        for s in symbols:
            try:
                d = raw[s].dropna(subset=["Close"])
                last, prev = float(d["Close"].iloc[-1]), float(d["Close"].iloc[-2])
                out[s] = {"symbol": s, "price": round(last, 2), "prev_close": round(prev, 2),
                          "change": round(last - prev, 2), "change_pct": round((last - prev) / prev * 100, 2),
                          "day_high": round(float(d["High"].iloc[-1]), 2), "day_low": round(float(d["Low"].iloc[-1]), 2),
                          "ok": True}
            except Exception:  # noqa: BLE001 - fall back to the slower per-symbol call
                out[s] = _cached(("q", s), 4, lambda s=s: _quote_one(s))
        return out

    return _cached(("yq", tuple(sorted(symbols))), 4, go)


def fetch_quotes(symbols: list[str]) -> list[dict]:
    """Real-time quotes from the connected broker, Yahoo (delayed) for everything else. MCX commodities come from Upstox only."""
    from . import brokers
    broker = brokers.active()
    live: dict[str, dict] = {}
    mcx_syms = [s for s in symbols if s.startswith("MCX:")]
    others = [s for s in symbols if not s.startswith("MCX:")]
    if mcx_syms:  # whichever broker is in use, commodities need the Upstox feed
        from . import upstox
        if upstox.connected():
            live.update({q["symbol"]: q for q in _cached(("mcxq", tuple(sorted(mcx_syms)), upstox.scope()), 1.5, lambda: upstox.fetch_quotes(mcx_syms))})
    if broker and others:
        live.update({q['symbol']: q for q in _cached((broker.NAME, tuple(sorted(others)), broker.scope() if hasattr(broker, "scope") else ""), 0.9, lambda: broker.fetch_quotes(others))})
    rest = [s for s in others if s not in live]
    yq = _yahoo_quotes(rest) if rest else {}
    out = []
    for s in symbols:
        if s in live:
            out.append(live[s])
        elif s.startswith("MCX:"):
            out.append({"symbol": s, "ok": False, "error": "Connect Upstox for MCX prices"})
        else:
            out.append({**yq[s], 'source': 'yahoo'})
    return out


def display_name(symbol: str) -> str:
    if symbol.startswith("MCX:"):
        from . import mcx
        return f"{mcx.NAMES.get(mcx.underlying(symbol), symbol)} (MCX)"
    def go():
        try:
            info = yf.Ticker(symbol).get_info()
            return info.get("longName") or info.get("shortName") or symbol
        except Exception:  # noqa: BLE001
            return symbol

    return _cached(("name", symbol), 86400, go)


def get_profile(symbol: str) -> dict:
    """Company name, sector/industry and key fundamentals (cached for a day)."""
    if symbol.startswith("MCX:"):
        return {"name": symbol, "sector": None, "industry": None}

    def go():
        try:
            i = yf.Ticker(symbol).get_info()
        except Exception:  # noqa: BLE001
            i = {}
        keys = ["trailingPE", "returnOnEquity", "debtToEquity", "earningsGrowth", "revenueGrowth",
                "fiftyTwoWeekHigh", "fiftyTwoWeekLow", "marketCap", "dividendYield"]
        return {
            "name": i.get("longName") or i.get("shortName") or symbol,
            "sector": i.get("sector"),
            "industry": i.get("industry"),
            **{k: i.get(k) for k in keys},
        }

    return _cached(("profile", symbol), 86400, go)


def fetch_range_daily(symbol: str, years: int) -> pd.DataFrame:
    """Long daily history for backtesting (split-adjusted by Yahoo, not dividend-adjusted)."""

    def go():
        return _to_frame(yf.Ticker(symbol).history(period=f"{years + 1}y", interval="1d", auto_adjust=False))

    return _cached(("range", symbol, years), 3600, go)
