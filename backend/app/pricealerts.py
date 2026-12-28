"""Price reminders: the user picks a stock and a price, and when the stock gets near it (or crosses it)
the reminder is marked reached, an in-app alert is stored, and the stock shows in Home > Alerts.

A reminder can be tied to a swing level ("side": "hh" = buy on a correction from the higher high, "hl" = exit
from the higher low) at "pct" per cent from it. Such a reminder has a direction (fires when the price falls to the
level, or rises to it), and with "follow" the level moves up as the stock makes a new high / a new higher low.

Reminders are kept per account in the kv store as one JSON list.
"""
import json
import threading
import time
import logging
import uuid
from datetime import datetime

from . import market
from .db import kv_get, kv_set, ukey

log = logging.getLogger(__name__)

MAX_PER_USER = 50
FOLLOW_EVERY = 300.0  # how often a following reminder looks for a new high / higher low
_lock = threading.RLock()  # the price check and the user's add / delete must not overwrite each other


def _key(user: str) -> str:
    return ukey(user, "pricealerts")


def load(user: str = "") -> list[dict]:
    raw = kv_get(_key(user))
    return json.loads(raw) if raw else []


def _save(user: str, items: list[dict]) -> None:
    kv_set(_key(user), json.dumps(items))


def validate(symbol, price, tol) -> tuple[str, float, float]:
    sym = str(symbol or "").strip().upper()
    if not sym:
        raise ValueError("Choose a stock first")
    try:
        p = float(price)
    except (TypeError, ValueError):
        raise ValueError("Enter the price to be reminded at") from None
    if not p > 0:
        raise ValueError("The price must be more than 0")
    try:
        t = float(tol if tol not in (None, "") else 0)
    except (TypeError, ValueError):
        raise ValueError("Enter the range as a number, e.g. 20") from None
    if t < 0:
        raise ValueError("The range cannot be negative")
    if t >= p:
        raise ValueError("The range must be smaller than the price")
    return sym, round(p, 2), round(t, 2)


def _swing(side: str, pct, ref, ref_date: str, follow: bool, mult) -> dict:
    """The extra fields of a reminder tied to a swing level."""
    if side not in ("hh", "hl"):
        raise ValueError("Choose buy or exit")
    try:
        pct, ref, mult = float(pct), float(ref), float(mult)
        datetime.strptime(ref_date, "%Y-%m-%d")
    except (TypeError, ValueError):
        raise ValueError("The swing level is missing; open the reminder again") from None
    if not (ref > 0 and -100 < pct <= 1000 and 0 < mult <= 20):
        raise ValueError("Enter a percentage above -100")
    if follow and side == "hh" and pct >= 0:
        raise ValueError("To follow new highs, the percentage must be below 0, e.g. -23")
    return {"side": side, "pct": pct, "ref": round(ref, 2), "ref_date": ref_date, "follow": bool(follow), "mult": mult,
            "dir": "down" if pct < 0 or (side == "hl" and pct == 0) else "up", "wait": False, "looked": 0.0}


def auto_note(item: dict) -> str:
    tag, pct = item["side"].upper(), round(item["pct"], 2)
    where = f"at {tag}" if pct == 0 else f"{abs(pct):g}% {'below' if pct < 0 else 'above'} {tag}"
    return f"{'Buy' if item['side'] == 'hh' else 'Exit'}: {where} {item['ref']:,.2f}"


def add(user: str, symbol, price, tol, note: str = "", side: str = "", pct: float = 0, ref: float = 0,
        ref_date: str = "", follow: bool = False, mult: float = 2.5, tol_auto: bool = False) -> dict:
    sym, p, t = validate(symbol, price, tol)
    swing = _swing(side, pct, ref, ref_date, follow, mult) if side else {}
    with _lock:
        return _add(user, sym, p, t, str(note or "").strip()[:80], swing, bool(tol_auto))


def _add(user: str, sym: str, p: float, t: float, note: str, swing: dict, tol_auto: bool) -> dict:
    items = load(user)
    if len(items) >= MAX_PER_USER:
        raise ValueError(f"You can keep up to {MAX_PER_USER} price reminders; delete one first")
    if any(i["symbol"] == sym and i["price"] == p and i["status"] == "active" for i in items):
        raise ValueError("You already have this reminder")
    item = {"id": uuid.uuid4().hex[:10], "symbol": sym, "price": p, "tol": t, "note": note,
            "status": "active", "created": datetime.utcnow().isoformat() + "Z", "last": None,
            "hit_at": None, "hit_price": None, **swing, "tol_auto": tol_auto, "fresh": True}
    if swing and not note:
        item.update(note=auto_note(item), note_auto=True)
    items.insert(0, item)
    _save(user, items)
    return item


def remove(user: str, item_id: str) -> bool:
    with _lock:
        return _remove(user, item_id)


def _remove(user: str, item_id: str) -> bool:
    items = load(user)
    keep = [i for i in items if i["id"] != item_id]
    if len(keep) == len(items):
        return False
    _save(user, keep)
    return True


def rearm(user: str, item_id: str) -> bool:
    with _lock:
        return _rearm(user, item_id)


def _rearm(user: str, item_id: str) -> bool:
    items = load(user)
    for i in items:
        if i["id"] == item_id:
            i.update(status="active", hit_at=None, hit_price=None, last=None, fresh=False)
            i["wait"] = True  # fire again only after the price has left the level and come back
            _save(user, items)
            return True
    return False


def reached(item: dict, price: float) -> bool:
    """A swing reminder: at the level or beyond it, in its direction. Any other: near the level (within the range
    either side), or the price jumped across it since the last look."""
    if item.get("wait"):  # already at the level when it was set: only a later visit counts
        return False
    if item.get("dir"):
        return price <= item["price"] + item["tol"] if item["dir"] == "down" else price >= item["price"] - item["tol"]
    if abs(price - item["price"]) <= item["tol"]:
        return True
    last = item.get("last")
    return last is not None and (last - item["price"]) * (price - item["price"]) < 0


def new_ref(item: dict, df) -> tuple[float, str] | None:
    """A higher swing level than the stored one, with its date: a new high, or a newer confirmed higher low."""
    from . import newopps
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    h, l = df["high"].to_numpy(float), df["low"].to_numpy(float)
    if item["side"] == "hh":
        since = [(float(h[k]), d) for k, d in enumerate(dates) if d >= item["ref_date"]]
        best = max(since, default=None)
    else:
        c = df["close"].to_numpy(float)
        swings = newopps.zigzag(h, l, newopps.zigzag_dev(h, l, c, item["mult"]))[:-1]  # the last one can still move
        lows = [(float(s["price"]), dates[s["i"]]) for s in swings
                if not s["high"] and s["label"] == "HL" and dates[s["i"]] > item["ref_date"]]
        best = lows[-1] if lows else None
    return (round(best[0], 2), best[1]) if best and round(best[0], 2) > item["ref"] else None


def follow_level(item: dict) -> bool:
    """Moves a following reminder up to the newer swing level. True when the item changed."""
    if not item.get("follow") or time.time() - item.get("looked", 0.0) < FOLLOW_EVERY:
        return False
    try:
        found = new_ref(item, market.fetch_history(item["symbol"], "1d"))
    except Exception:  # noqa: BLE001 - no history now: keep the level, try again later
        found = None
    item["looked"] = time.time()
    if found:
        old = item["price"]
        item.update(ref=found[0], ref_date=found[1], last=None)
        item["price"] = round(found[0] * (1 + item["pct"] / 100), 2)
        item["tol"] = round(item["price"] * 0.01 if item.get("tol_auto") else min(item["tol"], item["price"] * 0.99), 2)
        if item.get("note_auto"):
            item["note"] = auto_note(item)
        log.info("price reminder %s %s moved %s -> %s", item["symbol"], item["id"], old, item["price"])
    return True


def check(user: str = "") -> list[dict]:
    """Looks at the active reminders' prices now. Returns the whole list (reached ones included), live price added."""
    from . import alerts as alerts_mod
    items = load(user)
    if not items:
        return []
    syms = sorted({i["symbol"] for i in items})
    try:
        qs = {q["symbol"]: q for q in market.fetch_quotes(syms)}
    except Exception:  # noqa: BLE001 - a quote outage must not hide the reminders
        qs = {}
    changed = False
    out = []
    for i in items:
        q = qs.get(i["symbol"]) or {}
        px = q.get("price") if q.get("ok") else None
        if i["status"] == "active" and follow_level(i):
            changed = True
        if i.get("fresh") and px is not None and i["status"] == "active":
            # the first price seen after the reminder was set: if it is already at the level that is the past, not an event
            i["fresh"] = False
            i["wait"] = bool(i.get("wait")) or reached({**i, "wait": False}, px)
            i["last"] = px
            changed = True
        elif i.get("wait") and px is not None:
            d = i.get("dir")
            left = px > i["price"] + i["tol"] if d == "down" else px < i["price"] - i["tol"] if d == "up" else abs(px - i["price"]) > i["tol"]
            if left:
                i["wait"] = False
                i["last"] = px
                changed = True
        if px is not None and i["status"] == "active":
            if reached(i, px):
                i.update(status="hit", hit_at=datetime.utcnow().isoformat() + "Z", hit_price=round(px, 2))
                name = i["symbol"].replace(".NS", "").replace(".BO", "")
                band = f" (within {i['tol']:g} of it)" if i["tol"] else ""
                alerts_mod.create_alert(
                    "price", f"{name} reached {i['price']:g}",
                    f"{name} is at {px:,.2f}, at your reminder price {i['price']:,.2f}{band}."
                    + (f"\nNote: {i['note']}" if i["note"] else ""),
                    symbol=i["symbol"], dedupe=f"price:{i['id']}:{i['hit_at']}", user=user)
                changed = True
            elif i.get("last") != px:
                i["last"] = px
                changed = True
        out.append({**i, "now": px, "change_pct": q.get("change_pct") if px is not None else None})
    if changed:
        mine = {i["id"]: i for i in items}
        with _lock:  # keep anything added or deleted while the prices were being fetched
            _save(user, [mine.get(i["id"], i) for i in load(user)])
    return out


def public(items: list[dict]) -> list[dict]:
    """Reached ones first (newest first), then the ones still waiting, nearest to the price first."""
    hit = sorted((i for i in items if i["status"] == "hit"), key=lambda i: i["hit_at"] or "", reverse=True)
    wait = sorted((i for i in items if i["status"] != "hit"),
                  key=lambda i: abs(i["now"] - i["price"]) / i["price"] if i.get("now") else 9)
    return hit + wait


_last_run: dict[str, float] = {}


def tick(users: list[str], every: float = 30.0) -> None:
    """Called by the scheduler: a quick look at every account's reminders."""
    for u in users:
        if time.time() - _last_run.get(u, 0.0) < every:
            continue
        _last_run[u] = time.time()
        try:
            if any(i["status"] == "active" for i in load(u)):
                check(u)
        except Exception:  # noqa: BLE001
            pass
