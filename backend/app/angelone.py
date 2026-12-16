"""Angel One SmartAPI live feed: publisher login (redirect), real-time quotes and today's intraday candles.

Create an app at https://smartapi.angelone.in/ and set its redirect URL. Users log in through
https://smartapi.angelone.in/publisher-login and Angel redirects back with auth_token/feed_token.
"""
import json
import threading
import time
from datetime import datetime
from urllib.parse import urlencode

import httpx
import pandas as pd

from .brokerlib import INDEX_NAMES, TokenStore
from .config import DATA_DIR, config
from .market import IST

NAME = "angelone"
LABEL = "Angel One"
API = "https://apiconnect.angelbroking.com"
MASTER_URL = "https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json"
MASTER_FILE = DATA_DIR / "angelone_master.json"
_store = TokenStore(NAME)
_state = {"error": ""}
_lock = threading.Lock()
_instr: dict | None = None


def configured() -> bool:
    return bool(config.angel_api_key)


def login_url() -> str:
    return "https://smartapi.angelone.in/publisher-login?" + urlencode({"api_key": config.angel_api_key, "state": "ls-stocks"})


def complete_login(params: dict) -> None:
    token = params.get("auth_token")
    if not token:
        raise RuntimeError("Angel One did not return an auth token")
    _store.save(access_token=token, feed_token=params.get("feed_token", ""), refresh_token=params.get("refresh_token", ""), user="")
    _state["error"] = ""


def connected() -> bool:
    return _store.load() is not None


def status() -> dict:
    t = _store.load()
    return {"name": NAME, "label": LABEL, "configured": configured(), "connected": t is not None,
            "user": (t or {}).get("user", ""), "error": _state["error"], "redirect_uri": config.redirect_uri(NAME),
            "needs": "ANGEL_API_KEY", "console": "smartapi.angelone.in", "supports_options": False}


def disconnect() -> None:
    _store.clear()


def saved_at() -> float:
    return _store.saved_at()


def _post(path: str, body: dict):
    t = _store.load()
    if not t:
        raise PermissionError("Angel One is not connected")
    r = httpx.post(f"{API}{path}", json=body, timeout=10, headers={
        "Authorization": f"Bearer {t['access_token']}", "Content-Type": "application/json", "Accept": "application/json",
        "X-UserType": "USER", "X-SourceID": "WEB", "X-PrivateKey": config.angel_api_key,
        "X-ClientLocalIP": "127.0.0.1", "X-ClientPublicIP": "127.0.0.1", "X-MACAddress": "00:00:00:00:00:00"})
    if r.status_code in (401, 403):
        disconnect()
        _state["error"] = "Angel One session expired. Log in again."
        raise PermissionError(_state["error"])
    r.raise_for_status()
    data = r.json()
    if data.get("status") is False:
        raise RuntimeError(data.get("message", "Angel One error"))
    return data


def _load_instruments() -> dict:
    global _instr
    with _lock:
        if _instr is not None:
            return _instr
        if not MASTER_FILE.exists() or time.time() - MASTER_FILE.stat().st_mtime > 20 * 3600:
            r = httpx.get(MASTER_URL, timeout=90, follow_redirects=True)
            r.raise_for_status()
            MASTER_FILE.write_bytes(r.content)
        eq, idx = {}, {}
        for x in json.loads(MASTER_FILE.read_bytes()):
            if x.get("exch_seg") != "NSE":
                continue
            if x.get("symbol", "").endswith("-EQ"):
                eq[x["symbol"][:-3].upper()] = x["token"]
            elif x.get("instrumenttype") == "AMXIDX":
                idx[x["name"].lower()] = x["token"]
        _instr = {"eq": eq, "idx": idx}
        return _instr


def token_for(symbol: str) -> str | None:
    try:
        ins = _load_instruments()
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Could not load Angel One instruments: {e}"[:200]
        return None
    if symbol in INDEX_NAMES:
        return ins["idx"].get(INDEX_NAMES[symbol].lower())
    return ins["eq"].get(symbol[:-3]) if symbol.endswith(".NS") else None


def parse_quotes(payload: dict, token_to_symbol: dict) -> list[dict]:
    out = []
    for v in (payload.get("data") or {}).get("fetched") or []:
        sym = token_to_symbol.get(str(v.get("symbolToken")))
        if not sym or v.get("ltp") is None:
            continue
        last = float(v["ltp"])
        prev = float(v.get("close") or last)
        out.append({
            "symbol": sym, "price": round(last, 2), "prev_close": round(prev, 2),
            "change": round(last - prev, 2), "change_pct": round((last - prev) / prev * 100, 2) if prev else 0.0,
            "day_high": round(float(v.get("high") or last), 2), "day_low": round(float(v.get("low") or last), 2),
            "ok": True, "source": NAME,
        })
    return out


def fetch_quotes(symbols: list[str]) -> list[dict]:
    t2s = {str(t): s for s in symbols if (t := token_for(s))}
    if not t2s:
        return []
    try:
        payload = _post("/rest/secure/angelbroking/market/v1/quote/", {"mode": "FULL", "exchangeTokens": {"NSE": list(t2s)}})
    except PermissionError:
        return []
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Angel One quote error: {e}"[:200]
        return []
    _state["error"] = ""
    return parse_quotes(payload, t2s)


_INTERVAL = {"1m": "ONE_MINUTE", "5m": "FIVE_MINUTE", "15m": "FIFTEEN_MINUTE", "1h": "ONE_HOUR"}


def parse_candles(payload: dict) -> pd.DataFrame:
    rows = payload.get("data") or []
    if not rows:
        return pd.DataFrame(columns=["open", "high", "low", "close", "volume"])
    df = pd.DataFrame([r[:6] for r in rows], columns=["ts", "open", "high", "low", "close", "volume"])
    df.index = pd.to_datetime(df.pop("ts"), utc=True).dt.tz_convert(IST)
    return df.sort_index().astype(float)


def intraday_candles(symbol: str, interval: str) -> pd.DataFrame | None:
    if interval not in _INTERVAL or not connected():
        return None
    tok = token_for(symbol)
    if not tok:
        return None
    now = datetime.now(IST)
    try:
        df = parse_candles(_post("/rest/secure/angelbroking/historical/v1/getCandleData", {
            "exchange": "NSE", "symboltoken": tok, "interval": _INTERVAL[interval],
            "fromdate": now.strftime("%Y-%m-%d 09:15"), "todate": now.strftime("%Y-%m-%d %H:%M")}))
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Angel One candle error: {e}"[:200]
        return None
    return df if not df.empty else None
