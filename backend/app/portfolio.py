"""Portfolio: the buys the user records (stock, quantity, price, date). Nothing here places an order with a broker."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from . import market
from .analysis import analyze
from .ideas import SECTOR_OF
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
        prev = round(float(c.iloc[-2]), 2) if len(c) > 1 else None  # previous session's close, for today's change
        return {"market_price": round(last, 2), "prev_close": prev, "trend": trend}
    except Exception:  # noqa: BLE001 - a price lookup failure must not hide the holding
        return {"market_price": None, "prev_close": None, "trend": None}


def _owner(request: Request) -> str:
    """Whose portfolio this request is about: the signed-in user ('' when sign-in is switched off)."""
    return getattr(request.state, "user", "")


def _row(h: Holding) -> dict:
    return {"id": h.id, "symbol": h.symbol, "qty": h.qty, "price": h.price, "bought_on": h.bought_on}


@router.get("")
def list_holdings(request: Request, symbol: str | None = None):
    with Session(engine) as s:
        q = s.query(Holding).filter(Holding.user == _owner(request))
        if symbol:
            q = q.filter(Holding.symbol == symbol.upper())
        rows = [_row(h) for h in q.order_by(Holding.bought_on, Holding.id)]
    syms = sorted({r["symbol"] for r in rows})
    with ThreadPoolExecutor(4) as pool:
        view = dict(zip(syms, pool.map(_market_view, syms)))
    return [{**r, **view[r["symbol"]]} for r in rows]


@router.post("", status_code=201)
def add_holding(body: Buy, request: Request):
    clean, errors = _validate(body)
    if not errors and market.fetch_history(clean["symbol"], "1d").empty:
        errors["symbol"] = f"No market data found for {clean['symbol']}"
    if errors:
        raise HTTPException(422, {"errors": errors})
    with Session(engine) as s:
        h = Holding(**clean, user=_owner(request))
        s.add(h)
        s.commit()
        return _row(h)


@router.put("/{holding_id}")
def update_holding(holding_id: int, body: Buy, request: Request):
    clean, errors = _validate(body)
    if errors:
        raise HTTPException(422, {"errors": errors})
    with Session(engine) as s:
        h = s.get(Holding, holding_id)
        if not h or h.user != _owner(request):  # someone else's purchase looks like one that does not exist
            raise HTTPException(404, "That purchase no longer exists")
        h.qty, h.price, h.bought_on = clean["qty"], clean["price"], clean["bought_on"]
        s.commit()
        return _row(h)


@router.delete("/{holding_id}", status_code=204)
def delete_holding(holding_id: int, request: Request):
    with Session(engine) as s:
        h = s.get(Holding, holding_id)
        if not h or h.user != _owner(request):
            raise HTTPException(404, "That purchase no longer exists")
        s.delete(h)
        s.commit()


# ---------- suggestions ----------
ADD_STEP = 0.25   # one top-up adds at most 25% of what the holding is worth now
MAX_WEIGHT = 0.20  # ... and never takes a stock past 20% of the portfolio


def suggest(qty: int, price: float, value_total: float, long_label: str, levels: dict, sma20: float, low20: float) -> dict:
    """Plain, fixed rules on top of the long-term signal. Returns what to do, at what price and how many shares."""
    value = qty * price
    weight = value / value_total if value_total else 0.0
    out = {"action": "HOLD", "sell_qty": None, "sell_at": None, "exit_below": None,
           "buy_qty": None, "buy_low": None, "buy_high": None, "stop": None, "note": ""}
    if long_label == "REDUCE / AVOID":
        # trend is broken: lighten on a bounce to the 20-day average, the rest goes if the recent low gives way
        out.update(action="EXIT", sell_qty=(qty + 1) // 2, sell_at=round(max(sma20, price), 2), exit_below=round(low20, 2))
        out["note"] = ("Sell about half on a bounce to the 20-day average" if sma20 > price else "Sell about half now")
        out["note"] += "; sell the rest if it closes below the 20-day low."
    elif long_label == "ACCUMULATE":
        low, high = levels.get("accumulate_zone") or [price, price]
        room = max(0.0, MAX_WEIGHT * value_total - value)
        add = int(min(ADD_STEP * value, room) // high) if high else 0
        out.update(action="ACCUMULATE" if add else "HOLD", buy_qty=add or None, buy_low=round(low, 2), buy_high=round(high, 2),
                   stop=levels.get("invalidation"))
        out["note"] = ("Buy in parts inside the zone; drop the idea below the stop." if add
                       else f"Signal is positive, but this is already {weight:.0%} of your portfolio: do not add.")
    else:
        out.update(exit_below=round(low20, 2))
        out["note"] = "No clear edge either way. Hold, and review if it closes below the 20-day low."
        if weight > MAX_WEIGHT:
            out["note"] += f" It is {weight:.0%} of your portfolio, so do not add."
    return out


@router.get("/plan")
def plan(request: Request):
    """A suggestion for every stock held."""
    with Session(engine) as s:
        rows = [_row(h) for h in s.query(Holding).filter(Holding.user == _owner(request))]
    held: dict[str, list[dict]] = {}
    for r in rows:
        held.setdefault(r["symbol"], []).append(r)

    def read(sym):
        try:
            df = market.fetch_history(sym, "1d")
            c = df["close"]
            a = analyze(sym)
            return sym, {"price": float(c.iloc[-1]), "sma20": float(c.tail(20).mean()), "low20": float(df["low"].tail(20).min()),
                         "long": a["long_term"], "swing": a["swing"]}
        except Exception as e:  # noqa: BLE001 - one bad symbol must not break the section
            return sym, {"error": str(getattr(e, "detail", e))[:120]}

    with ThreadPoolExecutor(4) as pool:
        info = dict(pool.map(read, held))
    total = sum(sum(x["qty"] for x in lots) * info[sym]["price"] for sym, lots in held.items() if "price" in info[sym])
    out = []
    for sym, lots in held.items():
        i = info[sym]
        sector = SECTOR_OF.get(sym)
        if not sector:
            try:
                sector = market.get_profile(sym).get("sector") or "Other"
            except Exception:  # noqa: BLE001
                sector = "Other"
        base = {"symbol": sym, "sector": sector, "qty": sum(x["qty"] for x in lots)}
        if "error" in i:
            out.append({**base, "error": i["error"]})
            continue
        lt = i["long"]
        why = [f["text"] for f in sorted(lt["factors"], key=lambda f: -abs(f["score"])) if abs(f["score"]) >= 0.3][:2]
        out.append({**base, "price": round(i["price"], 2), "weight_pct": round(base["qty"] * i["price"] / total * 100, 1) if total else 0,
                    "long_term": lt.get("label") or lt["action"], "swing": i["swing"]["action"], "reasons": why,
                    **suggest(base["qty"], i["price"], total, lt.get("label", ""), lt.get("levels") or {}, i["sma20"], i["low20"])})
    order = {"EXIT": 0, "ACCUMULATE": 1, "HOLD": 2}
    out.sort(key=lambda x: (order.get(x.get("action"), 3), -x.get("weight_pct", 0)))
    return out
