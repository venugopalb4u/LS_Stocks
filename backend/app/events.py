"""Upcoming and recent corporate events (earnings, dividends, splits) from yfinance."""
from datetime import date, datetime, timedelta

import yfinance as yf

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
                                "title": f"Dividend ₹{row['Dividends']:.2f} (ex-date)"})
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
