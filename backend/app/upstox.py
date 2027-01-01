"""Upstox live feed: OAuth login, instrument lookup, real-time quotes and today's intraday candles.

Quotes use REST polling of the Full Market Quote endpoint (one call for the whole watchlist,
well inside the 50/s limit). The token expires every day at 03:30 IST, so log in once each morning.
"""
import gzip
import json
import contextvars
import threading
import time
from datetime import datetime, timedelta
from urllib.parse import urlencode

import httpx
import pandas as pd

from .config import DATA_DIR, config

NAME = "upstox"
LABEL = "Upstox"
API = "https://api.upstox.com"
INSTRUMENTS_URL = "https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz"
TOKEN_FILE = DATA_DIR / "upstox_token.json"
INSTR_FILE = DATA_DIR / "upstox_nse.json.gz"
BSE_URL = "https://assets.upstox.com/market-quote/instruments/exchange/BSE.json.gz"
BSE_FILE = DATA_DIR / "upstox_bse.json.gz"
# BSE share groups that are ordinary equity (the file also lists bonds and government securities: F, G, IF)
BSE_EQ_TYPES = {"A", "B", "T", "X", "XT", "M", "MT", "MS", "Z", "ZP", "P", "R", "TS", "E"}

from .market import IST  # noqa: E402  (after constants; market imports this module lazily)

_lock = threading.Lock()
# the signed-in subscriber's own login for the request being served: (username, token). Unset: the shared admin feed is used.
_user_ctx: contextvars.ContextVar[tuple[str, str] | None] = contextvars.ContextVar("upstox_user", default=None)
_instr: dict | None = None
_state = {"error": ""}

# Yahoo index symbol -> Upstox NSE_INDEX name
INDEX_NAMES = {"^NSEI": "Nifty 50", "^NSEBANK": "Nifty Bank", "^CNXIT": "Nifty IT", "^CNXAUTO": "Nifty Auto",
               "^CNXPHARMA": "Nifty Pharma", "^CNXFMCG": "Nifty FMCG", "^CNXMETAL": "Nifty Metal",
               "^CNXENERGY": "Nifty Energy", "^CNXREALTY": "Nifty Realty", "^CNXINFRA": "Nifty Infra",
               "^CNXPSE": "Nifty PSE", "^NSMIDCP": "Nifty Next 50", "NIFTY_FIN_SERVICE.NS": "Nifty Fin Service"}


# ---------------------------------------------------------------- auth
def configured() -> bool:
    return bool(config.upstox_api_key and config.upstox_api_secret) or bool(config.upstox_analytics_token.strip())


def login_url(state: str | None = None) -> str:
    q = urlencode({"response_type": "code", "client_id": config.upstox_api_key,
                   "redirect_uri": config.redirect_uri(NAME), **({"state": state} if state else {})})
    return f"{API}/v2/login/authorization/dialog?{q}"


def next_expiry(now: datetime | None = None) -> datetime:
    """Upstox tokens die at 03:30 IST: today's if it is earlier than that, else tomorrow's."""
    now = (now or datetime.now(IST)).astimezone(IST)
    exp = now.replace(hour=3, minute=30, second=0, microsecond=0)
    return exp if now < exp else exp + timedelta(days=1)


def complete_login(params: dict) -> None:
    code = params.get("code")
    if not code:
        raise RuntimeError("Upstox did not return a login code")
    exchange_code(code)


def saved_at() -> float:
    try:
        return TOKEN_FILE.stat().st_mtime
    except FileNotFoundError:
        return 0.0


def exchange(code: str) -> dict:
    """Swap the login code for an access token (returned, not stored)."""
    r = httpx.post(f"{API}/v2/login/authorization/token", timeout=15,
                   headers={"accept": "application/json"},
                   data={"code": code, "client_id": config.upstox_api_key, "client_secret": config.upstox_api_secret,
                         "redirect_uri": config.redirect_uri(NAME), "grant_type": "authorization_code"})
    if r.status_code != 200:
        raise RuntimeError(f"Upstox rejected the login ({r.status_code}): {r.text[:200]}")
    return r.json()


def exchange_code(code: str) -> None:
    """The shared (admin) login: the token is kept in a file for everyone."""
    body = exchange(code)
    TOKEN_FILE.write_text(json.dumps({
        "access_token": body["access_token"], "user": body.get("user_name", ""),
        "expires_at": next_expiry().isoformat(),
    }))
    _state["error"] = ""


def _login_token() -> str | None:
    try:
        t = json.loads(TOKEN_FILE.read_text())
    except (FileNotFoundError, ValueError):
        return None
    if datetime.fromisoformat(t["expires_at"]) <= datetime.now(IST):
        return None
    return t["access_token"]


def use_user(user: str, token: str | None) -> contextvars.Token:
    return _user_ctx.set((user, token) if user and token else None)


def call_as(user: str, fn, *args, **kw):
    """Run fn (in this thread) with that subscriber's own token in force, if they have one."""
    from . import userbroker
    t = use_user(user, userbroker.token_for(user))
    try:
        return fn(*args, **kw)
    finally:
        _user_ctx.reset(t)


def user_active() -> bool:
    return _user_ctx.get() is not None


def scope() -> str:
    """Names whose token is serving this request, so cached data is never handed to someone else ('' = the shared feed)."""
    u = _user_ctx.get()
    return f"u:{u[0]}" if u else ""


def _token() -> str | None:
    """The subscriber's own login if they have one; else a fresh daily admin login; else the long-lived Analytics token from .env."""
    u = _user_ctx.get()
    if u:
        return u[1]
    return _login_token() or config.upstox_analytics_token.strip() or None


def connected() -> bool:
    return _token() is not None


def status() -> dict:
    user = ""
    try:
        user = json.loads(TOKEN_FILE.read_text()).get("user", "")
    except (FileNotFoundError, ValueError):
        pass
    analytics = bool(config.upstox_analytics_token.strip()) and _login_token() is None
    return {"name": NAME, "label": LABEL, "configured": configured() or analytics, "connected": connected(),
            "user": "Analytics token (read-only, 1 year)" if analytics else user,
            "error": _state["error"], "redirect_uri": config.redirect_uri(NAME),
            "needs": "UPSTOX_API_KEY and UPSTOX_API_SECRET", "console": "account.upstox.com/developer/apps",
            "supports_options": True}


def disconnect() -> None:
    TOKEN_FILE.unlink(missing_ok=True)


def _headers() -> dict:
    return {"Accept": "application/json", "Authorization": f"Bearer {_token()}"}


def _get(path: str, **params):
    r = httpx.get(f"{API}{path}", params=params or None, headers=_headers(), timeout=10)
    if r.status_code == 401 and _user_ctx.get():
        from . import userbroker
        userbroker.expire(_user_ctx.get()[0])
        _user_ctx.set(None)  # the rest of this request falls back to the shared feed
        raise PermissionError("Your Upstox session expired. Reconnect it in Settings.")
    if r.status_code == 401:
        disconnect()
        _state["error"] = ("Upstox rejected the token. If you use the Analytics token, generate a new one."
                           if config.upstox_analytics_token.strip() else "Upstox session expired. Log in again.")
        raise PermissionError(_state["error"])
    r.raise_for_status()
    return r.json()


# ---------------------------------------------------------------- instruments
def _load_instruments() -> dict:
    global _instr
    with _lock:
        if _instr is not None:
            return _instr
        stale = not INSTR_FILE.exists() or time.time() - INSTR_FILE.stat().st_mtime > 20 * 3600
        if stale:
            r = httpx.get(INSTRUMENTS_URL, timeout=60, follow_redirects=True)
            r.raise_for_status()
            INSTR_FILE.write_bytes(r.content)
        rows = json.loads(gzip.decompress(INSTR_FILE.read_bytes()))
        eq, idx = {}, {}
        for x in rows:
            if x.get("segment") == "NSE_EQ" and x.get("instrument_type") == "EQ":
                eq[x["trading_symbol"].upper()] = x["instrument_key"]
            elif x.get("segment") == "NSE_INDEX":
                idx[x.get("name") or x.get("trading_symbol")] = x["instrument_key"]
        _instr = {"eq": eq, "idx": idx, "bse": {}, "bse_rows": []}
        try:  # BSE shares (symbol.BO); if that file cannot be had, NSE and the indices still work
            if not BSE_FILE.exists() or time.time() - BSE_FILE.stat().st_mtime > 20 * 3600:
                r = httpx.get(BSE_URL, timeout=60, follow_redirects=True)
                r.raise_for_status()
                BSE_FILE.write_bytes(r.content)
            for x in json.loads(gzip.decompress(BSE_FILE.read_bytes())):
                if x.get("segment") == "BSE_EQ" and x.get("instrument_type") in BSE_EQ_TYPES:
                    sym = x["trading_symbol"].upper()
                    _instr["bse"][sym] = x["instrument_key"]
                    _instr["bse_rows"].append({"symbol": sym, "name": x.get("name") or sym, "isin": x.get("isin") or ""})
        except Exception:  # noqa: BLE001
            pass
        return _instr


def instrument_key(symbol: str) -> str | None:
    """RELIANCE.NS -> NSE_EQ|INE002A01018 ; KEI.BO -> BSE_EQ|INE... ; ^NSEI -> NSE_INDEX|Nifty 50."""
    try:
        ins = _load_instruments()
    except Exception as e:  # noqa: BLE001 - instrument download problems just disable the feed
        _state["error"] = f"Could not load Upstox instruments: {e}"
        return None
    if symbol in INDEX_NAMES:
        return ins["idx"].get(INDEX_NAMES[symbol])
    if symbol.endswith(".NS"):
        return ins["eq"].get(symbol[:-3])
    if symbol.endswith(".BO"):
        return ins["bse"].get(symbol[:-3])
    if symbol.startswith("MCX:"):
        from . import mcx
        return mcx.instrument_key(symbol)
    return None


def nse_symbol_for_bse(code: str) -> str | None:
    """A BSE scrip code/name (OLECTRA) -> the NSE symbol of the same company (matched by ISIN), or None when it is BSE-only."""
    try:
        ins = _load_instruments()
    except Exception:  # noqa: BLE001
        return None
    isin = next((r["isin"] for r in ins["bse_rows"] if r["symbol"] == code.upper()), "")
    if not isin:
        return None
    for sym, key in ins["eq"].items():
        if key.endswith("|" + isin):
            return sym
    return None


# ---------------------------------------------------------------- market data
def parse_quotes(payload: dict, key_to_symbol: dict) -> list[dict]:
    out = []
    for v in (payload.get("data") or {}).values():
        sym = key_to_symbol.get(v.get("instrument_token"))
        if not sym or v.get("last_price") is None:
            continue
        last = float(v["last_price"])
        net = v.get("net_change")
        ohlc = v.get("ohlc") or {}
        prev = last - float(net) if net is not None else float(ohlc.get("close") or last)
        out.append({
            "symbol": sym, "price": round(last, 2), "prev_close": round(prev, 2),
            "change": round(last - prev, 2), "change_pct": round((last - prev) / prev * 100, 2) if prev else 0.0,
            "day_high": round(float(ohlc.get("high") or last), 2), "day_low": round(float(ohlc.get("low") or last), 2),
            "ok": True, "source": "upstox",
        })
    return out


def fetch_quotes(symbols: list[str]) -> list[dict]:
    """Real-time quotes for every mappable symbol; unmapped ones are simply absent from the result."""
    key_to_symbol = {k: s for s in symbols if (k := instrument_key(s))}
    if not key_to_symbol:
        return []
    try:
        payload = _get("/v2/market-quote/quotes", instrument_key=",".join(key_to_symbol))
    except PermissionError:
        return []
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Upstox quote error: {e}"[:200]
        return []
    _state["error"] = ""
    return parse_quotes(payload, key_to_symbol)


_INTRADAY = {"1m": ("minutes", 1), "5m": ("minutes", 5), "15m": ("minutes", 15), "1h": ("hours", 1)}


def parse_candles(payload: dict) -> pd.DataFrame:
    rows = (payload.get("data") or {}).get("candles") or []
    if not rows:
        return pd.DataFrame(columns=["open", "high", "low", "close", "volume"])
    df = pd.DataFrame([r[:6] for r in rows], columns=["ts", "open", "high", "low", "close", "volume"])
    df.index = pd.to_datetime(df.pop("ts"), utc=True).dt.tz_convert(IST)
    return df.sort_index().astype(float)


def intraday_candles(symbol: str, interval: str) -> pd.DataFrame | None:
    """Today's candles from Upstox, or None when unavailable (caller falls back to Yahoo)."""
    if interval not in _INTRADAY or not connected():
        return None
    key = instrument_key(symbol)
    if not key:
        return None
    unit, n = _INTRADAY[interval]
    try:
        df = parse_candles(_get(f"/v3/historical-candle/intraday/{key}/{unit}/{n}"))
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Upstox candle error: {e}"[:200]
        return None
    return df if not df.empty else None


def recent_daily(symbol: str, days: int = 30) -> pd.DataFrame | None:
    """The last few completed daily candles from Upstox (None when not connected or nothing came back)."""
    if not connected():
        return None
    key = instrument_key(symbol)
    if not key:
        return None
    today = datetime.now(IST).date()
    try:
        df = parse_candles(_get(f"/v3/historical-candle/{key.replace('|', '%7C')}/days/1/{today.isoformat()}/{(today - timedelta(days=days)).isoformat()}"))
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Upstox candle error: {e}"[:200]
        return None
    return df if not df.empty else None


def get_json(path: str, **params):
    """Authenticated GET for modules that need endpoints beyond quotes/candles (e.g. options)."""
    return _get(path, **params)
