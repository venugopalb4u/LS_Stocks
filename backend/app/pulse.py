"""Home page market pulse: is NSE open tomorrow, the last two Nifty sessions, and FII / DII cash-market flows by day.
NSE publishes only the latest day's FII / DII figures, so each day is saved when first seen and the history grows from there."""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta

import yfinance as yf

from . import market
from .db import kv_get, kv_set
from .ipos import _nse, _today

KV = "flows:daily"


def _num(x) -> float | None:
    try:
        return float(str(x).replace(",", ""))
    except ValueError:
        return None


def record_flows() -> dict:
    """Fetch NSE's latest FII / DII day and keep it (last 40 days)."""
    saved = json.loads(kv_get(KV) or "{}")
    try:
        rows = _nse("fiidiiTradeReact") or []
    except RuntimeError:
        return saved
    changed = False
    for r in rows:
        try:
            d = datetime.strptime(r["date"], "%d-%b-%Y").date().isoformat()
        except (KeyError, ValueError):
            continue
        who = "dii" if str(r.get("category", "")).upper().startswith("DII") else "fii"
        v = {"buy": _num(r.get("buyValue")), "sell": _num(r.get("sellValue")), "net": _num(r.get("netValue"))}
        if saved.setdefault(d, {}).get(who) != v:
            saved[d][who] = v
            changed = True
    if changed:
        for k in sorted(saved)[:-40]:
            del saved[k]
        kv_set(KV, json.dumps(saved))
    return saved


def _holidays() -> dict[str, str]:
    j = market._cached(("nse-holidays",), 12 * 3600, lambda: _nse("holiday-master?type=trading"))
    return {datetime.strptime(h["tradingDate"], "%d-%b-%Y").date().isoformat(): h.get("description", "Holiday") for h in (j.get("CM") or [])}


def next_session(today: date) -> dict:
    try:
        hol = _holidays()
    except Exception:  # noqa: BLE001
        hol = {}
    tm = today + timedelta(days=1)

    def why(d: date) -> str:
        return "Weekend" if d.weekday() >= 5 else hol.get(d.isoformat(), "")

    nxt = tm
    while why(nxt):
        nxt += timedelta(days=1)
    return {"tomorrow": tm.isoformat(), "weekday": tm.strftime("%A"), "open": not why(tm), "reason": why(tm),
            "next_open": nxt.isoformat(), "next_open_weekday": nxt.strftime("%A")}


def nifty_days() -> list[dict]:
    h = yf.Ticker("^NSEI").history(period="10d", interval="1d")
    out = []
    rows = list(h.iterrows())
    for i, (ts, r) in enumerate(rows):
        prev = float(rows[i - 1][1]["Close"]) if i else None
        out.append({"date": ts.date().isoformat(), "open": round(float(r["Open"]), 2), "high": round(float(r["High"]), 2), "low": round(float(r["Low"]), 2),
                    "close": round(float(r["Close"]), 2), "change": None if prev is None else round(float(r["Close"]) - prev, 2),
                    "change_pct": None if prev is None else round((float(r["Close"]) / prev - 1) * 100, 2)})
    return out[-2:]


def snapshot() -> dict:
    today = _today()
    saved = record_flows()
    days = sorted(saved, reverse=True)
    def series(who: str, n: int) -> dict:
        rows = [{"date": d, **saved[d][who]} for d in days if who in saved[d]][:n]
        return {"days": rows, "total": round(sum(r["net"] or 0 for r in rows), 2), "wanted": n}
    return {"as_of": today.isoformat(), "session": next_session(today), "nifty": market._cached(("pulse-nifty",), 300, nifty_days),
            "fii": series("fii", 5), "dii": series("dii", 3)}
