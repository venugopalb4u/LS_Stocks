"""IPOs from NSE's public JSON: issues open now or coming, issues waiting to list, and listed ones with how they have done since.

NSE only answers a client that carries the cookies of a page visit, so the session visits the home page first.
Listing-day prices come from Yahoo (the first daily bar from the listing date) and are kept in the key-value store,
so each IPO is looked up once and then only refreshed for its latest price.
"""
from __future__ import annotations

import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import httpx
import yfinance as yf

from . import market
from .db import kv_get, kv_set

NSE = "https://www.nseindia.com"
HEAD = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9",
        "Referer": NSE + "/market-data/all-upcoming-issues-ipo"}
IST = timezone(timedelta(hours=5, minutes=30))
KEEP_DAYS = 400  # how far back listed issues are kept (the page offers up to 12 months)
WAIT_DAYS = 14  # an issue closed this long ago and still not listed is treated as withdrawn
PAID_SERIES = {"Equity": ("Mainboard", "EQ"), "SME": ("SME", "SME")}  # debt, InvITs and REITs are not stocks to trade

_client: httpx.Client | None = None
_clock = threading.Lock()


def _today() -> date:
    return datetime.now(IST).date()


def _nse(path: str):
    """JSON from an NSE api path. A refused call starts a new session (new cookies) and tries once more."""
    global _client
    err: Exception | None = None
    for attempt in (0, 1):
        with _clock:
            if _client is None or attempt:
                _client = httpx.Client(headers=HEAD, timeout=25, follow_redirects=True)
                try:
                    _client.get(NSE + "/")  # answers 403 to a program, but sets the cookies the api wants
                except httpx.HTTPError:
                    pass
            client = _client
        try:
            r = client.get(f"{NSE}/api/{path}")
            if r.status_code == 200:
                return r.json()
            err = RuntimeError(f"NSE answered {r.status_code}")
        except (httpx.HTTPError, ValueError) as e:
            err = e
    raise RuntimeError(f"NSE is not answering: {err}")


# ---------- reading NSE's text ----------
def _date(s) -> date | None:
    """'30-Dec-2026', '30-DEC-2026', '2026-12-30 00:00:00' or '2026-12-30' -> date; '-' or empty -> None."""
    s = str(s or "").strip()
    if not s or s == "-":
        return None
    for fmt, n in (("%d-%b-%Y", 11), ("%Y-%m-%d", 10)):
        try:
            return datetime.strptime(s[:n].title(), fmt).date()
        except ValueError:
            continue
    return None


def _nums(s) -> list[float]:
    return [float(x.replace(",", "")) for x in re.findall(r"\d[\d,]*\.?\d*", str(s or ""))]


def _num(x) -> float | None:
    try:
        v = float(str(x).replace(",", ""))
        return v if v == v else None
    except (TypeError, ValueError):
        return None


def _pick(d: dict, *keys):
    for k in keys:
        if d.get(k) not in (None, "", "-"):
            return d[k]
    return None


def _as_list(j) -> list[dict]:
    """The upcoming feed is an empty list or an empty object when nothing is announced, so read both."""
    if isinstance(j, dict):
        j = j.get("data") or j.get("rows") or []
    return [x for x in j if isinstance(x, dict)] if isinstance(j, list) else []


def _workdays_after(d: date, n: int) -> date:
    while n > 0:
        d += timedelta(days=1)
        if d.weekday() < 5:
            n -= 1
    return d


# ---------- the base list (no network per row) ----------
def _row(code: str, name: str, board: str, series: str, kind: str, open_: date | None, close: date | None, listing: date | None,
         band: list[float], final, size_cr, today: date) -> dict:
    low, high = (band[0], band[-1]) if band else (None, None)
    issue = _num(final) or None
    if listing and listing <= today:
        status = "listed"
    elif close and close < today:
        status = "closed"
    elif open_ and open_ > today:
        status = "upcoming"
    else:
        status = "open"
    est = _workdays_after(close, 3) if close and not listing else None
    return {"code": code, "symbol": f"{code}.NS", "name": name, "board": board, "series": series, "type": kind, "status": status,
            "open": open_.isoformat() if open_ else None, "close": close.isoformat() if close else None,
            "listing": listing.isoformat() if listing else None, "listing_est": est.isoformat() if est else None,
            "price_low": low, "price_high": high, "issue_price": issue or high, "size_cr": size_cr, "sub": None}


def _build_base() -> list[dict]:
    today = _today()
    rows: dict[tuple, dict] = {}
    # 1. open now and announced: the live feeds
    feeds = [("ipo-current-issue", None)]
    for cat in ("ipo", "sme"):
        feeds.append((f"all-upcoming-issues?category={cat}", cat))
    for path, _cat in feeds:
        try:
            data = _as_list(_nse(path))
        except RuntimeError:
            continue
        for d in data:
            code = str(_pick(d, "symbol") or "").strip().upper()
            if not code:
                continue
            sme = str(_pick(d, "series", "segment", "securityType") or "").upper().startswith("SM") or str(d.get("segment") or "").upper() == "SME"
            board, series = ("SME", "SME") if sme else ("Mainboard", "EQ")
            band = _nums(_pick(d, "issuePrice", "priceRange"))
            shares = _num(_pick(d, "issueSize"))
            size = round(shares * band[-1] / 1e7, 1) if shares and band else None
            r = _row(code, str(_pick(d, "companyName", "company") or code), board, series, str(_pick(d, "issueType") or ""),
                     _date(_pick(d, "issueStartDate", "ipoStartDate")), _date(_pick(d, "issueEndDate", "ipoEndDate")), None, band, None, size, today)
            tot = _num(d.get("noOfTime"))
            if tot is not None:
                r["sub"] = {"total": round(tot, 2), "qib": None, "nii": None, "retail": None}
            rows[(code, r["open"])] = r
    # 2. closed, waiting to list, and listed: the past-issues file
    cutoff = today - timedelta(days=KEEP_DAYS)
    try:
        past = _as_list(_nse("public-past-issues"))
    except RuntimeError:
        past = []
    for d in past:
        kind = PAID_SERIES.get(str(d.get("securityType")))
        close = _date(d.get("ipoEndDate"))
        if not kind or not close or close < cutoff:
            continue
        listing, code = _date(d.get("listingDate")), str(d.get("symbol") or "").strip().upper()
        if not code or (not listing and (today - close).days > WAIT_DAYS):
            continue  # withdrawn, or never listed
        r = _row(code, str(d.get("company") or code), kind[0], kind[1], str(d.get("issueType") or ""), _date(d.get("ipoStartDate")), close, listing,
                 _nums(d.get("priceRange")), d.get("issuePrice"), None, today)
        if (code, r["open"]) not in rows:
            rows[(code, r["open"])] = r
    out = list(rows.values())
    out.sort(key=lambda r: r["open"] or "", reverse=True)
    return out


# ---------- what is kept per IPO: listing-day figures and the final subscription ----------
_mem: dict[str, dict | None] = {}
_mem_lock = threading.Lock()


def _stored(key: str) -> dict | None:
    with _mem_lock:
        if key in _mem:
            return _mem[key]
    try:
        v = json.loads(kv_get(key) or "null")
    except ValueError:
        v = None
    with _mem_lock:
        _mem[key] = v
    return v


def _store(key: str, v: dict) -> None:
    with _mem_lock:
        _mem[key] = v
    kv_set(key, json.dumps(v))


def _perf_ttl(p: dict) -> float:
    if p.get("none"):
        return 3 * 3600  # not on Yahoo yet: look again later
    return 600 if market.is_market_open() else 6 * 3600


def _fetch_perf(code: str, listing: date) -> dict:
    """Day-1 open / high / low / close, the high and low since, and the last close, from Yahoo's daily bars."""
    try:
        h = yf.Ticker(f"{code}.NS").history(period="max", interval="1d", auto_adjust=False).dropna(subset=["Close"])
    except Exception:  # noqa: BLE001 - Yahoo errors are varied
        h = None
    if h is None or h.empty:
        return {"none": True, "t": time.time()}
    h = h[[d >= listing for d in h.index.date]]
    if h.empty:
        return {"none": True, "t": time.time()}
    first = h.iloc[0]
    from_day_one = (h.index[0].date() - listing).days <= 4  # Yahoo can lack the first days of a very new listing
    out = {"t": time.time(), "d": h.index[0].date().isoformat(), "n": len(h), "hi": float(h["High"].max()), "lo": float(h["Low"].min()),
           "last": float(h["Close"].iloc[-1]), "prev": float(h["Close"].iloc[-2]) if len(h) > 1 else None}
    if from_day_one:
        out.update(o=float(first["Open"]), h_=float(first["High"]), l_=float(first["Low"]), c=float(first["Close"]))
    return out


def _fetch_sub(code: str, series: str) -> dict:
    """Final subscription by category (times the part offered). NSE keeps this for mainboard issues only."""
    try:
        bids = (_nse(f"ipo-detail?symbol={code}&series={series}") or {}).get("bidDetails") or []
    except RuntimeError:
        return {"none": True, "t": time.time()}
    by = {str(b.get("srNo")): _num(b.get("noOfTime")) for b in bids}
    tot = next((_num(b.get("noOfTime")) for b in bids if b.get("category") == "Total"), None)
    sub = {"total": tot, "qib": by.get("1"), "nii": by.get("2"), "retail": by.get("3")}
    if all(v is None for v in sub.values()):
        return {"none": True, "t": time.time()}
    return {"t": time.time(), **{k: round(v, 2) if v is not None else None for k, v in sub.items()}}


_running = threading.Lock()


def _fill(todo: list[tuple]) -> None:
    """Looks up what is missing, a few at a time, in the background (the page polls until it is done)."""
    if not _running.acquire(blocking=False):
        return

    def one(job):
        kind, code, arg = job
        try:
            if kind == "perf":
                _store(f"ipo:perf:{code}", _fetch_perf(code, arg))
            else:
                _store(f"ipo:sub:{code}", _fetch_sub(code, arg))
        except Exception:  # noqa: BLE001 - one bad symbol must not stop the rest
            pass

    def run():
        try:
            with ThreadPoolExecutor(4) as pool:
                list(pool.map(one, todo))
        finally:
            _running.release()

    threading.Thread(target=run, daemon=True).start()


# ---------- the answer ----------
def _pct(a: float | None, b: float | None) -> float | None:
    return round((a / b - 1) * 100, 2) if a and b else None


def _derive(r: dict, p: dict) -> None:
    """Listing gain, return since issue and a one-word read, from the issue price and the stored prices."""
    iss = r["issue_price"]
    cur = p.get("last")
    r["cur"] = round(cur, 2) if cur else None
    r["list_open"], r["list_close"] = p.get("o"), p.get("c")
    r["list_gain"] = _pct(p.get("o"), iss)  # opening price against the issue price
    r["day1_pct"] = _pct(p.get("c"), iss)
    r["cur_pct"] = _pct(cur, iss)  # now against the issue price
    r["since_list"] = _pct(cur, p.get("c"))  # now against the first day's close
    r["high"], r["low"] = round(p["hi"], 2), round(p["lo"], 2)
    r["off_high"] = _pct(cur, p.get("hi"))  # negative: how far it is under its high
    r["days_listed"] = p.get("n")
    r["day_pct"] = _pct(cur, p.get("prev"))
    if r["cur_pct"] is None:
        return
    if r["cur_pct"] < 0:
        r["call"] = "below"
    elif r["cur_pct"] >= 15 and (r["off_high"] or 0) > -6:
        r["call"] = "strong"
    elif (r["off_high"] or 0) <= -12:
        r["call"] = "dip"
    else:
        r["call"] = "steady"


def snapshot() -> dict:
    base = market._cached(("ipo-base",), 300, _build_base)
    out, todo = [], []
    for b in base:
        r = dict(b)
        code = r["code"]
        if r["status"] == "open":
            if r["sub"] is not None:  # the split by investor group, on top of the total the feed already gave
                d = market._cached(("ipo-sub", code), 300, lambda c=code, s=r["series"]: _fetch_sub(c, s))
                if not d.get("none"):
                    r["sub"] = {"total": r["sub"]["total"], "qib": d.get("qib"), "nii": d.get("nii"), "retail": d.get("retail")}
        elif r["status"] == "closed" and r["board"] == "Mainboard":
            d = _stored(f"ipo:sub:{code}")
            if d is None or time.time() - d["t"] > 3600:  # the numbers settle after the close: look again for an hour or so
                todo.append(("sub", code, r["series"]))
            if d and not d.get("none"):
                r["sub"] = {k: d.get(k) for k in ("total", "qib", "nii", "retail")}
        elif r["status"] == "listed":
            listing = date.fromisoformat(r["listing"])
            p = _stored(f"ipo:perf:{code}")
            if p is None or time.time() - p["t"] > _perf_ttl(p):
                todo.append(("perf", code, listing))
            if p and not p.get("none"):
                _derive(r, p)
            if r["board"] == "Mainboard":
                d = _stored(f"ipo:sub:{code}")
                if d is None:
                    todo.append(("sub", code, r["series"]))
                elif not d.get("none"):
                    r["sub"] = {k: d.get(k) for k in ("total", "qib", "nii", "retail")}
        out.append(r)
    missing = [t for t in todo if _stored(f"ipo:{t[0]}:{t[1]}") is None]
    if todo:
        _fill(todo)
    return {"rows": out, "pending": len(missing), "as_of": datetime.now(IST).isoformat(timespec="seconds"), "source": "NSE"}
