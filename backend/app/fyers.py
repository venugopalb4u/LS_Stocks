"""Fyers live feed (API v3): OAuth login, real-time quotes and today's intraday candles.

Symbols need no instrument master: NSE:RELIANCE-EQ for stocks, NSE:NIFTY50-INDEX for indices.
Create an app at https://myapi.fyers.in/dashboard (app id looks like ABC123XYZ-100).
"""
import hashlib
import time
from datetime import datetime
from urllib.parse import urlencode

import httpx
import pandas as pd

from .brokerlib import INDEX_NAMES, TokenStore
from .config import config
from .market import IST

NAME = "fyers"
LABEL = "Fyers"
API = "https://api-t1.fyers.in/api/v3"
DATA = "https://api-t1.fyers.in/data"
_store = TokenStore(NAME)
_state = {"error": ""}

_INDEX_SYMBOL = {"Nifty 50": "NIFTY50", "Nifty Bank": "NIFTYBANK", "Nifty IT": "NIFTYIT", "Nifty Auto": "NIFTYAUTO",
                 "Nifty Pharma": "NIFTYPHARMA", "Nifty FMCG": "NIFTYFMCG", "Nifty Metal": "NIFTYMETAL",
                 "Nifty Energy": "NIFTYENERGY", "Nifty Realty": "NIFTYREALTY", "Nifty Infra": "NIFTYINFRA",
                 "Nifty PSE": "NIFTYPSE", "Nifty Next 50": "NIFTYNEXT50", "Nifty Fin Service": "FINNIFTY"}


def configured() -> bool:
    return bool(config.fyers_app_id and config.fyers_secret)


def login_url() -> str:
    q = urlencode({"client_id": config.fyers_app_id, "redirect_uri": config.redirect_uri(NAME),
                   "response_type": "code", "state": "ls-stocks"})
    return f"{API}/generate-authcode?{q}"


def complete_login(params: dict) -> None:
    code = params.get("auth_code")
    if not code:
        raise RuntimeError(params.get("message") or "Fyers did not return an auth code")
    app_hash = hashlib.sha256(f"{config.fyers_app_id}:{config.fyers_secret}".encode()).hexdigest()
    r = httpx.post(f"{API}/validate-authcode", timeout=15,
                   json={"grant_type": "authorization_code", "appIdHash": app_hash, "code": code})
    body = r.json() if r.content else {}
    if r.status_code != 200 or body.get("s") != "ok":
        raise RuntimeError(f"Fyers rejected the login: {body.get('message') or r.text[:150]}")
    _store.save(access_token=body["access_token"], user="")
    _state["error"] = ""


def connected() -> bool:
    return _store.load() is not None


def status() -> dict:
    t = _store.load()
    return {"name": NAME, "label": LABEL, "configured": configured(), "connected": t is not None,
            "user": (t or {}).get("user", ""), "error": _state["error"], "redirect_uri": config.redirect_uri(NAME),
            "needs": "FYERS_APP_ID and FYERS_SECRET", "console": "myapi.fyers.in/dashboard",
            "supports_options": False}


def disconnect() -> None:
    _store.clear()


def saved_at() -> float:
    return _store.saved_at()


def _get(url: str, **params):
    t = _store.load()
    if not t:
        raise PermissionError("Fyers is not connected")
    r = httpx.get(url, params=params, timeout=10,
                  headers={"Authorization": f"{config.fyers_app_id}:{t['access_token']}"})
    if r.status_code in (401, 403):
        disconnect()
        _state["error"] = "Fyers session expired. Log in again."
        raise PermissionError(_state["error"])
    r.raise_for_status()
    body = r.json()
    if body.get("s") == "error":
        raise RuntimeError(body.get("message", "Fyers error"))
    return body


def fyers_symbol(symbol: str) -> str | None:
    if symbol in INDEX_NAMES:
        idx = _INDEX_SYMBOL.get(INDEX_NAMES[symbol])
        return f"NSE:{idx}-INDEX" if idx else None
    return f"NSE:{symbol[:-3]}-EQ" if symbol.endswith(".NS") else None


def parse_quotes(payload: dict, sym_map: dict) -> list[dict]:
    out = []
    for item in payload.get("d") or []:
        v = item.get("v") or {}
        sym = sym_map.get(item.get("n"))
        if not sym or item.get("s") != "ok" or v.get("lp") is None:
            continue
        last = float(v["lp"])
        prev = float(v.get("prev_close_price") or (last - float(v.get("ch") or 0)))
        out.append({
            "symbol": sym, "price": round(last, 2), "prev_close": round(prev, 2),
            "change": round(last - prev, 2), "change_pct": round((last - prev) / prev * 100, 2) if prev else 0.0,
            "day_high": round(float(v.get("high_price") or last), 2), "day_low": round(float(v.get("low_price") or last), 2),
            "ok": True, "source": NAME,
        })
    return out


def fetch_quotes(symbols: list[str]) -> list[dict]:
    sym_map = {f: s for s in symbols if (f := fyers_symbol(s))}
    if not sym_map:
        return []
    try:
        payload = _get(f"{DATA}/quotes", symbols=",".join(sym_map))
    except PermissionError:
        return []
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Fyers quote error: {e}"[:200]
        return []
    _state["error"] = ""
    return parse_quotes(payload, sym_map)


_RESOLUTION = {"1m": "1", "5m": "5", "15m": "15", "1h": "60"}


def parse_candles(payload: dict) -> pd.DataFrame:
    rows = payload.get("candles") or []
    if not rows:
        return pd.DataFrame(columns=["open", "high", "low", "close", "volume"])
    df = pd.DataFrame([r[:6] for r in rows], columns=["ts", "open", "high", "low", "close", "volume"])
    df.index = pd.to_datetime(df.pop("ts"), unit="s", utc=True).dt.tz_convert(IST)
    return df.sort_index().astype(float)


def intraday_candles(symbol: str, interval: str) -> pd.DataFrame | None:
    if interval not in _RESOLUTION or not connected():
        return None
    fsym = fyers_symbol(symbol)
    if not fsym:
        return None
    start = datetime.now(IST).replace(hour=0, minute=0, second=0, microsecond=0)
    try:
        df = parse_candles(_get(f"{DATA}/history", symbol=fsym, resolution=_RESOLUTION[interval], date_format=0,
                                range_from=int(start.timestamp()), range_to=int(time.time()), cont_flag=1))
    except Exception as e:  # noqa: BLE001
        _state["error"] = f"Fyers candle error: {e}"[:200]
        return None
    return df if not df.empty else None
