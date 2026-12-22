"""MCX commodity futures (gold, silver, crude oil) from Upstox: live prices in rupees, with candles.

A symbol like "MCX:GOLD" always means the nearest contract that is not about to expire, so charts and watchlists
need no change when a contract rolls over. Prices: gold per 10 grams, silver per kg, crude oil per barrel.
"""
import gzip
import json
import threading
import time
from datetime import date, datetime, timedelta

import httpx
import pandas as pd

from .config import DATA_DIR
from .market import IST

PREFIX = "MCX:"
URL = "https://assets.upstox.com/market-quote/instruments/exchange/MCX.json.gz"
FILE = DATA_DIR / "upstox_mcx.json.gz"
ROLL_DAYS = 3  # use the next contract once the nearest one is this close to expiry (its trading thins out)

NAMES = {"GOLD": "Gold", "SILVER": "Silver", "CRUDEOIL": "Crude oil"}
UNITS = {"GOLD": "per 10 grams", "SILVER": "per kilogram", "CRUDEOIL": "per barrel"}

# interval -> (Upstox unit, number, days of history to ask for; Upstox limits minutes to a month and hours to a quarter)
FRAMES = {"1m": ("minutes", 1, 7), "5m": ("minutes", 5, 29), "15m": ("minutes", 15, 29), "1h": ("hours", 1, 89),
          "2h": ("hours", 2, 89), "4h": ("hours", 4, 89), "1d": ("days", 1, 730), "1wk": ("weeks", 1, 3650)}

_lock = threading.Lock()
_loaded: dict | None = None
_loaded_at = 0.0


def is_mcx(symbol: str) -> bool:
    return symbol.upper().startswith(PREFIX)


def underlying(symbol: str) -> str:
    return symbol.upper()[len(PREFIX):]


def is_open(now: datetime | None = None) -> bool:
    """MCX trades Monday to Friday, about 9:00 to 23:30 (23:55 while the US is on summer time)."""
    now = (now or datetime.now(IST)).astimezone(IST)
    return now.weekday() < 5 and 9 <= now.hour + now.minute / 60 < 23.9


def _contracts() -> dict:
    """underlying -> [(expiry date, instrument key, trading symbol)] for the futures, nearest first. Refreshed daily."""
    global _loaded, _loaded_at
    with _lock:
        if _loaded is not None and time.time() - _loaded_at < 6 * 3600:
            return _loaded
        if not FILE.exists() or time.time() - FILE.stat().st_mtime > 20 * 3600:
            r = httpx.get(URL, timeout=60, follow_redirects=True)
            r.raise_for_status()
            FILE.write_bytes(r.content)
        out: dict[str, list] = {n: [] for n in NAMES}
        for x in json.loads(gzip.decompress(FILE.read_bytes())):
            u = x.get("underlying_symbol")
            if x.get("instrument_type") == "FUT" and u in out and x.get("segment") == "MCX_FO":
                out[u].append((datetime.fromtimestamp(x["expiry"] / 1000, IST).date(), x["instrument_key"], x["trading_symbol"]))
        for v in out.values():
            v.sort()
        _loaded, _loaded_at = out, time.time()
        return out


def contract(name: str, today: date | None = None) -> tuple[date, str, str] | None:
    """The contract in use for GOLD / SILVER / CRUDEOIL: (expiry, instrument key, trading symbol)."""
    today = today or datetime.now(IST).date()
    rows = _contracts().get(name.upper(), [])
    for row in rows:
        if row[0] >= today + timedelta(days=ROLL_DAYS):
            return row
    return rows[-1] if rows else None


def instrument_key(symbol: str) -> str | None:
    try:
        c = contract(underlying(symbol))
    except Exception:  # noqa: BLE001 - the instrument list could not be downloaded
        return None
    return c[1] if c else None


def label(symbol: str) -> str:
    c = contract(underlying(symbol))
    return f"{NAMES[underlying(symbol)]} future, expires {c[0].strftime('%d %b %Y').lstrip('0')}" if c else ""


def history(symbol: str, interval: str) -> pd.DataFrame:
    """Candles of the current contract. Empty when Upstox is not connected or has nothing."""
    from . import upstox
    empty = pd.DataFrame(columns=["open", "high", "low", "close", "volume"])
    key = instrument_key(symbol)
    if not key or not upstox.connected():
        return empty
    unit, n, days = FRAMES[interval]
    today = datetime.now(IST).date()
    enc = key.replace("|", "%7C")
    parts = []
    try:
        parts.append(upstox.parse_candles(upstox._get(f"/v3/historical-candle/{enc}/{unit}/{n}/{today.isoformat()}/{(today - timedelta(days=days)).isoformat()}")))
        if unit in ("minutes", "hours"):  # today's candles come from the intraday call
            parts.append(upstox.parse_candles(upstox._get(f"/v3/historical-candle/intraday/{enc}/{unit}/{n}")))
    except PermissionError:
        return empty
    except Exception as e:  # noqa: BLE001
        upstox._state["error"] = f"Upstox candle error: {e}"[:200]
    parts = [p for p in parts if not p.empty]
    if not parts:
        return empty
    df = pd.concat(parts)
    df = df[~df.index.duplicated(keep="last")].sort_index()
    if unit in ("days", "weeks"):  # the first days of a new contract: flat price, one lot
        df = df[~((df["high"] == df["low"]) & (df["volume"] <= 1))]
    return df
