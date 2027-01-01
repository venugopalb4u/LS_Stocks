"""A subscriber's holdings as their own broker reports them (read-only). Kept apart from the portfolio entered in the app:
nothing here is written to the Holding table, and it is only ever read with the subscriber's own token, never the shared one."""
from __future__ import annotations

from . import market, upstox


def _f(v) -> float | None:
    try:
        return None if v is None else float(v)
    except (TypeError, ValueError):
        return None


def parse_holdings(payload: dict) -> list[dict]:
    rows = []
    for h in (payload.get("data") or []):
        code = str(h.get("trading_symbol") or h.get("tradingsymbol") or "").strip().upper()
        qty = _f(h.get("quantity"))
        if not code or not qty:
            continue
        exch = str(h.get("exchange") or "NSE").upper()
        avg, ltp = _f(h.get("average_price")), _f(h.get("last_price")) or _f(h.get("close_price"))
        invested = None if avg is None else round(avg * qty, 2)
        value = None if ltp is None else round(ltp * qty, 2)
        pnl = _f(h.get("pnl"))
        if pnl is None and invested is not None and value is not None:
            pnl = round(value - invested, 2)
        rows.append({"symbol": f"{code}.{'BO' if exch.startswith('BSE') else 'NS'}", "code": code, "name": h.get("company_name") or code, "qty": qty,
                     "avg_price": avg, "ltp": ltp, "invested": invested, "value": value, "pnl": pnl,
                     "pnl_pct": None if not invested or pnl is None else round(pnl / invested * 100, 2),
                     "day_change": _f(h.get("day_change")), "day_change_pct": _f(h.get("day_change_percentage"))})
    return rows


def holdings() -> dict:
    """Needs the signed-in subscriber's own Upstox login in force for this request."""
    if not upstox.user_active():
        return {"connected": False, "rows": [], "totals": None}
    scope = upstox.scope()
    payload = market._cached(("broker-holdings", scope), 45, lambda: upstox.get_json("/v2/portfolio/long-term-holdings"))
    rows = parse_holdings(payload)
    inv = sum(r["invested"] or 0 for r in rows)
    val = sum(r["value"] or 0 for r in rows)
    pnl = sum(r["pnl"] or 0 for r in rows)
    return {"connected": True, "rows": rows, "totals": {"invested": round(inv, 2), "value": round(val, 2), "pnl": round(pnl, 2),
                                                        "pnl_pct": round(pnl / inv * 100, 2) if inv else None}}
