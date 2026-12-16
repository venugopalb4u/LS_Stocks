"""Portfolio: the buys the user records (stock, quantity, price, date). Nothing here places an order with a broker."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from . import market
from .db import Holding, engine

router = APIRouter(prefix="/api/portfolio")


class Buy(BaseModel):
    symbol: str = ""
    qty: str = ""
    price: str = ""
    bought_on: str = ""


def _validate(body: Buy) -> tuple[dict, dict]:
    """(clean values, field errors). Text in, so the form can show a message under the exact field."""
    errors: dict[str, str] = {}
    clean: dict = {}
    try:
        clean["symbol"] = market.normalize_symbol(body.symbol)
    except ValueError as e:
        errors["symbol"] = str(e) if body.symbol.strip() else "Choose a stock"
    try:
        q = float(body.qty)
        if q <= 0 or q != int(q):
            raise ValueError
        clean["qty"] = int(q)
    except (ValueError, OverflowError):
        errors["qty"] = "Enter a whole number of shares, 1 or more"
    try:
        p = float(body.price)
        if not 0 < p < 1e8:
            raise ValueError
        clean["price"] = round(p, 2)
    except ValueError:
        errors["price"] = "Enter the price you paid per share"
    try:
        d = date.fromisoformat(body.bought_on)
        if d > datetime.now(market.IST).date():
            errors["bought_on"] = "The buy date cannot be in the future"
        clean["bought_on"] = d.isoformat()
    except ValueError:
        errors["bought_on"] = "Pick the date you bought"
    return clean, errors


def _market_view(symbol: str) -> dict:
    """Latest price and a plain trend reading: price against its 20 and 50 day averages."""
    try:
        c = market.fetch_history(symbol, "1d")["close"]
        last = float(c.iloc[-1])
        trend = None
        if len(c) >= 50:
            s20, s50 = float(c.tail(20).mean()), float(c.tail(50).mean())
            trend = "Up" if last > s20 > s50 else "Down" if last < s20 < s50 else "Sideways"
        return {"market_price": round(last, 2), "trend": trend}
    except Exception:  # noqa: BLE001 - a price lookup failure must not hide the holding
        return {"market_price": None, "trend": None}


def _row(h: Holding) -> dict:
    return {"id": h.id, "symbol": h.symbol, "qty": h.qty, "price": h.price, "bought_on": h.bought_on}


@router.get("")
def list_holdings(symbol: str | None = None):
    with Session(engine) as s:
        q = s.query(Holding)
        if symbol:
            q = q.filter(Holding.symbol == symbol.upper())
        rows = [_row(h) for h in q.order_by(Holding.bought_on, Holding.id)]
    syms = sorted({r["symbol"] for r in rows})
    with ThreadPoolExecutor(4) as pool:
        view = dict(zip(syms, pool.map(_market_view, syms)))
    return [{**r, **view[r["symbol"]]} for r in rows]


@router.post("", status_code=201)
def add_holding(body: Buy):
    clean, errors = _validate(body)
    if not errors and market.fetch_history(clean["symbol"], "1d").empty:
        errors["symbol"] = f"No market data found for {clean['symbol']}"
    if errors:
        raise HTTPException(422, {"errors": errors})
    with Session(engine) as s:
        h = Holding(**clean)
        s.add(h)
        s.commit()
        return _row(h)


@router.put("/{holding_id}")
def update_holding(holding_id: int, body: Buy):
    clean, errors = _validate(body)
    if errors:
        raise HTTPException(422, {"errors": errors})
    with Session(engine) as s:
        h = s.get(Holding, holding_id)
        if not h:
            raise HTTPException(404, "That purchase no longer exists")
        h.qty, h.price, h.bought_on = clean["qty"], clean["price"], clean["bought_on"]
        s.commit()
        return _row(h)


@router.delete("/{holding_id}", status_code=204)
def delete_holding(holding_id: int):
    with Session(engine) as s:
        h = s.get(Holding, holding_id)
        if not h:
            raise HTTPException(404, "That purchase no longer exists")
        s.delete(h)
        s.commit()
