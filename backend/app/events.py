"""Upcoming and recent corporate events (earnings, dividends, splits) from yfinance."""
from datetime import date, datetime, timedelta

import yfinance as yf

from . import market
from .market import IST, _cached


def _as_date(v) -> date | None:
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    return None


def fetch_events(symbol: str) -> list[dict]:
    def go():
        today = datetime.now(IST).date()
        out: list[dict] = []
        t = yf.Ticker(symbol)
        try:
            cal = t.calendar or {}
        except Exception:  # noqa: BLE001
            cal = {}
        for d in (cal.get("Earnings Date") or []):
            d = _as_date(d)
            if d and d >= today - timedelta(days=1):
                out.append({"type": "earnings", "date": d.isoformat(), "title": "Quarterly results (expected)",
                            "impact": "high"})
                break
        xd = _as_date(cal.get("Ex-Dividend Date"))
        if xd and xd >= today:
            out.append({"type": "dividend", "date": xd.isoformat(), "title": "Ex-dividend date", "impact": "low"})
        try:
            actions = t.actions
        except Exception:  # noqa: BLE001
            actions = None
        if actions is not None and not actions.empty:
            for ts, row in actions.tail(6).iterrows():
                d = ts.date()
                if d < today - timedelta(days=60):
                    continue
                if row.get("Dividends", 0) > 0:
                    out.append({"type": "dividend", "date": d.isoformat(), "impact": "low",
                                "title": f"Dividend {'$' if market.is_us_symbol(symbol) else '₹'}{row['Dividends']:.2f} (ex-date)"})
                if row.get("Stock Splits", 0) > 0:
                    out.append({"type": "split", "date": d.isoformat(), "impact": "medium",
                                "title": f"Stock split {row['Stock Splits']:g}:1"})
        seen, uniq = set(), []
        for e in out:
            k = (e["type"], e["date"])
            if k not in seen:
                seen.add(k)
                e["days_until"] = (date.fromisoformat(e["date"]) - today).days
                uniq.append(e)
        return sorted(uniq, key=lambda e: e["date"])

    return _cached(("events", symbol), 3600, go)


def days_to_earnings(events: list[dict]) -> int | None:
    for e in events:
        if e["type"] == "earnings" and e["days_until"] >= 0:
            return e["days_until"]
    return None


def chart_events(symbol: str) -> dict:
    """Dividend ex-dates and result (earnings) dates, past and coming, to mark on the price chart."""
    cur = "$" if market.is_us_symbol(symbol) else "₹"
    empty = {"currency": cur, "dividends": [], "results": [], "splits": []}
    if not (symbol.endswith(".NS") or symbol.endswith(".BO") or market.is_us_symbol(symbol)):
        return empty  # indices, futures and currencies have neither

    def go():
        today = datetime.now(IST).date()
        t = yf.Ticker(symbol)
        divs, results, splits = [], [], []
        back = today - timedelta(days=5 * 366)  # as far as the 5Y chart goes
        try:
            s = t.dividends
            for ts, amt in s.items():
                if float(amt) > 0 and ts.date() >= back:
                    divs.append({"date": ts.date().isoformat(), "amount": round(float(amt), 2), "future": ts.date() > today})
            last = round(float(s.iloc[-1]), 2) if len(s) else None
        except Exception:  # noqa: BLE001
            last = None
        try:
            ex = _as_date((t.calendar or {}).get("Ex-Dividend Date"))
            if ex and ex > today and not any(d["date"] == ex.isoformat() for d in divs):
                divs.append({"date": ex.isoformat(), "amount": last, "future": True, "estimate": True})  # the amount is not announced yet: last payout shown
        except Exception:  # noqa: BLE001
            pass
        try:
            e = t.get_earnings_dates(limit=24)
            if e is not None:
                num = lambda v: None if v is None or v != v else round(float(v), 2)  # noqa: E731 - NaN (not reported yet) becomes None
                for ts, row in e.iterrows():
                    d = ts.date()
                    if d >= back:
                        eps, est = num(row.get("Reported EPS")), num(row.get("EPS Estimate"))
                        results.append({"date": d.isoformat(), "future": d >= today and eps is None, "eps": eps, "estimate": est, "surprise": num(row.get("Surprise(%)"))})
        except Exception:  # noqa: BLE001
            pass
        if not any(r["future"] for r in results):
            try:
                for d in ((t.calendar or {}).get("Earnings Date") or []):
                    d = _as_date(d)
                    if d and d >= today and not any(r["date"] == d.isoformat() for r in results):
                        results.append({"date": d.isoformat(), "future": True})
            except Exception:  # noqa: BLE001
                pass
        if symbol.endswith(".NS"):
            # NSE's own board-meeting record: the exact dates results were (or will be) announced, past included. Yahoo's earnings
            # dates are often missing or a day off for Indian shares, so NSE's date wins when both name the same result.
            try:
                from .ipos import _nse
                code = symbol[:-3]
                seen: dict[str, str] = {}
                for m in _nse(f"corporate-board-meetings?index=equities&symbol={code}") or []:
                    txt = str(m.get("bm_purpose") or "")
                    if "financial result" not in txt.lower():
                        continue
                    try:
                        d = datetime.strptime(str(m.get("bm_date")), "%d-%b-%Y").date()
                    except ValueError:
                        continue
                    if d >= back and d.isoformat() not in seen:
                        seen[d.isoformat()] = "dividend" if "dividend" in txt.lower() else ""
                for iso, div in seen.items():
                    d = date.fromisoformat(iso)
                    near = next((r for r in results if abs((date.fromisoformat(r["date"]) - d).days) <= 4), None)
                    if near:
                        near["date"], near["future"] = iso, d >= today and near.get("eps") is None
                        near["dividend_meeting"] = bool(div)
                    else:
                        results.append({"date": iso, "future": d >= today, "dividend_meeting": bool(div)})
            except Exception:  # noqa: BLE001
                pass
        try:
            for ts, ratio in t.splits.items():
                if ts.date() >= back and float(ratio) > 0 and float(ratio) != 1:
                    r = float(ratio)
                    splits.append({"date": ts.date().isoformat(), "ratio": r, "text": f"{r:g}:1" if r > 1 else f"1:{1 / r:g}"})
        except Exception:  # noqa: BLE001
            pass
        return {"currency": cur, "dividends": sorted(divs, key=lambda x: x["date"]), "results": sorted(results, key=lambda x: x["date"]),
                "splits": sorted(splits, key=lambda x: x["date"])}

    return _cached(("chartev", symbol), 6 * 3600, go)
