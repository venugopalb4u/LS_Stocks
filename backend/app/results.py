"""Quarterly results calendar for one month: board-meeting dates NSE has published (confirmed), plus Nifty 200 companies
whose Yahoo calendar points into the month (tentative), with analyst expectations and dividend details."""
from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta

import yfinance as yf

from . import market
from .ipos import _nse, _today
from .nifty200 import NIFTY200

EST_TTL = 6 * 3600
_est: dict[str, tuple[float, dict]] = {}  # symbol -> (fetched at, estimates)
_lock = threading.Lock()
_running = False


def month_range(month: str) -> tuple[date, date]:
    y, m = (int(x) for x in month.split("-"))
    first = date(y, m, 1)
    nxt = date(y + (m == 12), m % 12 + 1, 1)
    return first, nxt - timedelta(days=1)


def quarter_for(d: date) -> dict:
    """The quarter a result announced on d most likely covers (Indian financial year, named by the year it ends)."""
    cut = d - timedelta(days=1)  # a result is always for a quarter that has already ended
    ends = [date(cut.year - 1, 12, 31), date(cut.year, 3, 31), date(cut.year, 6, 30), date(cut.year, 9, 30), date(cut.year, 12, 31)]
    end = max(e for e in ends if e <= cut)
    qn = {6: 1, 9: 2, 12: 3, 3: 4}[end.month]
    fy = end.year + (1 if end.month in (6, 9, 12) else 0)
    start = {1: "Apr", 2: "Jul", 3: "Oct", 4: "Jan"}[qn]
    mon = {1: "Jun", 2: "Sep", 3: "Dec", 4: "Mar"}[qn]
    return {"qn": qn, "label": f"Q{qn} FY {fy - 1}-{str(fy)[2:]}", "span": f"{start}–{mon} {end.year}", "end": end.isoformat()}


def _n(v) -> float | None:
    try:
        v = float(v)
    except (TypeError, ValueError):
        return None
    return None if v != v else v


def _fetch_est(code: str) -> dict:
    """Yahoo's calendar (next earnings date, EPS and revenue expectation, ex-dividend date) and dividend facts for one stock."""
    out: dict = {"date": None, "eps": {"avg": None, "low": None, "high": None}, "revenue_cr": {"avg": None, "low": None, "high": None},
                 "dividend": {"rate": None, "yield_pct": None, "ex_date": None}, "ok": False}
    try:
        t = yf.Ticker(f"{code}.NS")
        cal = t.calendar or {}
        ds = [d for d in (cal.get("Earnings Date") or []) if isinstance(d, date)]
        out["date"] = ds[0].isoformat() if ds else None
        for k, src in (("avg", "Average"), ("low", "Low"), ("high", "High")):
            out["eps"][k] = _n(cal.get(f"Earnings {src}"))
            r = _n(cal.get(f"Revenue {src}"))
            out["revenue_cr"][k] = None if r is None else round(r / 1e7, 1)
        ex = cal.get("Ex-Dividend Date")
        out["dividend"]["ex_date"] = ex.isoformat() if isinstance(ex, date) else None
        info = t.get_info() or {}
        out["dividend"]["rate"] = _n(info.get("dividendRate"))
        y = _n(info.get("dividendYield"))
        out["dividend"]["yield_pct"] = None if y is None else round(y, 2)
        out["ok"] = True
    except Exception:  # noqa: BLE001
        pass
    return out


def _fill(codes: list[str]) -> None:
    global _running
    try:
        def one(c: str) -> None:
            e = _fetch_est(c)
            with _lock:
                _est[c] = (time.time(), e)
        with ThreadPoolExecutor(12) as ex:
            list(ex.map(one, codes))
    finally:
        _running = False


def _stale(codes: list[str]) -> list[str]:
    now = time.time()
    with _lock:
        return [c for c in codes if c not in _est or now - _est[c][0] > EST_TTL]


def _nse_rows(first: date, last: date) -> list[dict]:
    path = f"event-calendar?index=equities&from_date={first.strftime('%d-%m-%Y')}&to_date={last.strftime('%d-%m-%Y')}"
    j = market._cached(("nse-events", first.isoformat()), 3600, lambda: _nse(path))
    return j if isinstance(j, list) else []


def snapshot(month: str, extra: list[str] | None = None) -> dict:
    """Rows for the month, earliest first. `pending` is how many Yahoo look-ups are still running (the page asks again)."""
    global _running
    first, last = month_range(month)
    today = _today()
    rows: dict[str, dict] = {}
    err = ""
    try:
        for r in _nse_rows(first, last):
            purpose = f"{r.get('purpose') or ''} {r.get('bm_desc') or ''}"
            if "financial result" not in purpose.lower():
                continue
            try:
                d = datetime.strptime(str(r.get("date")), "%d-%b-%Y").date()
            except ValueError:
                continue
            code = str(r.get("symbol") or "").strip().upper()
            if not code:
                continue
            cur = rows.get(code)
            if cur and cur["date"] <= d.isoformat():
                cur["dividend_flag"] = cur["dividend_flag"] or "dividend" in purpose.lower()
                continue
            rows[code] = {"code": code, "name": NIFTY200[code][0] if code in NIFTY200 else (r.get("company") or code),
                          "date": d.isoformat(), "status": "confirmed", "dividend_flag": "dividend" in purpose.lower(), "purpose": (r.get("purpose") or "").strip()}
    except Exception as e:  # noqa: BLE001
        err = str(e)

    watch = [s.upper() for s in (extra or [])]
    targets = list(dict.fromkeys([*NIFTY200.keys(), *watch, *(rows.keys() if len(rows) <= 150 else [])]))
    todo = _stale(targets)
    with _lock:
        if todo and not _running:
            _running = True
            threading.Thread(target=_fill, args=(todo,), daemon=True).start()
    out = []
    with _lock:
        est = {c: v[1] for c, v in _est.items()}
    for code in dict.fromkeys([*rows, *targets]):
        e = est.get(code)
        row = rows.get(code)
        if row is None and e and e["date"] and code in NIFTY200 and first.isoformat() <= e["date"] <= last.isoformat() and code in NIFTY200:
            row = {"code": code, "name": NIFTY200[code][0], "date": e["date"], "status": "tentative", "dividend_flag": False, "purpose": "Financial Results (expected)"}
        if row is None:
            continue
        d = date.fromisoformat(row["date"])
        info = NIFTY200.get(code)
        div = (e or {}).get("dividend") or {}
        out.append({**row, "symbol": f"{code}.NS", "sector": info[1] if info else "", "nifty200": code in NIFTY200,
                    "weekday": d.strftime("%a"), "days": (d - today).days, "quarter": quarter_for(d),
                    "eps": (e or {}).get("eps"), "revenue_cr": (e or {}).get("revenue_cr"), "loaded": bool(e and e["ok"]),
                    "dividend": {"rate": div.get("rate"), "yield_pct": div.get("yield_pct"), "ex_date": div.get("ex_date")}})
    out.sort(key=lambda r: (r["date"], r["code"]))
    return {"month": month, "rows": out, "pending": len(todo) if _running else 0, "error": err, "as_of": today.isoformat(),
            "source": "NSE board-meeting calendar (confirmed dates) and Yahoo (expectations, tentative dates)"}
