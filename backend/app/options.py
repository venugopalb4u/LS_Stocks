"""Option chain and open-interest (OI) signals from Upstox.

Needs a live Upstox login: Yahoo has no data for Indian options. Only F&O stocks and indices have chains.
Signals read where option writers are positioned: big put OI below price is support, big call OI above
price is resistance, and the balance of fresh put vs call writing shows which side is gaining control.
"""
from datetime import datetime

import httpx

from . import market, upstox

IST = market.IST


class OptionsUnavailable(Exception):
    """Raised with a user-facing reason (not connected, no F&O contracts, provider error)."""


def _call(path: str, **params):
    if not upstox.connected():
        raise OptionsUnavailable("Option data needs the Upstox live feed. Log in with Upstox in Settings.")
    key = params.pop("instrument_key", None)
    try:
        return upstox.get_json(path, instrument_key=key, **params)
    except PermissionError as e:
        raise OptionsUnavailable(str(e))
    except httpx.HTTPStatusError as e:
        if e.response.status_code in (400, 404):
            raise OptionsUnavailable("No option contracts found for this stock (it may not be in the F&O segment).")
        if e.response.status_code == 429:
            raise OptionsUnavailable("Upstox rate limit reached. Try again in a minute.")
        raise OptionsUnavailable(f"Upstox error {e.response.status_code}")


def fetch_expiries(symbol: str) -> list[str]:
    key = upstox.instrument_key(symbol)
    if not key:
        raise OptionsUnavailable("This symbol is not available on Upstox.")

    def go():
        data = _call("/v2/option/contract", instrument_key=key).get("data") or []
        today = datetime.now(IST).date().isoformat()
        return sorted({c["expiry"] for c in data if c.get("expiry") and c["expiry"] >= today})

    exp = market._cached(("opt-exp", symbol, upstox.scope()), 3600, go)
    if not exp:
        raise OptionsUnavailable("No option contracts found for this stock (it may not be in the F&O segment).")
    return exp


def _side(o: dict | None) -> dict:
    md, g = (o or {}).get("market_data") or {}, (o or {}).get("option_greeks") or {}
    oi, prev = float(md.get("oi") or 0), float(md.get("prev_oi") or 0)
    ltp, close = md.get("ltp"), md.get("close_price")
    return {
        "ltp": ltp, "oi": oi, "prev_oi": prev, "oi_change": oi - prev,
        "oi_change_pct": round((oi - prev) / prev * 100, 2) if prev else None,
        "ltp_change_pct": round((ltp - close) / close * 100, 2) if ltp is not None and close else None,
        "volume": md.get("volume") or 0, "iv": g.get("iv"), "delta": g.get("delta"),
    }


def parse_chain(payload: dict) -> dict:
    rows = []
    spot = None
    for x in payload.get("data") or []:
        spot = x.get("underlying_spot_price", spot)
        rows.append({"strike": float(x["strike_price"]), "call": _side(x.get("call_options")),
                     "put": _side(x.get("put_options"))})
    rows.sort(key=lambda r: r["strike"])
    return {"spot": spot, "rows": rows}


def fetch_chain(symbol: str, expiry: str) -> dict:
    key = upstox.instrument_key(symbol)
    if not key:
        raise OptionsUnavailable("This symbol is not available on Upstox.")

    def go():
        return parse_chain(_call("/v2/option/chain", instrument_key=key, expiry_date=expiry))

    chain = market._cached(("opt-chain", symbol, expiry, upstox.scope()), 5, go)
    if not chain["rows"]:
        raise OptionsUnavailable("The option chain is empty for this expiry.")
    return chain


# ------------------------------------------------------------------ signals
def _clip(x: float, lo=-1.0, hi=1.0) -> float:
    return max(lo, min(hi, x))


def max_pain(rows: list[dict]) -> float:
    """Strike where option buyers lose the most (writers gain the most) if expiry settled there."""
    best, best_pain = rows[0]["strike"], None
    for k in (r["strike"] for r in rows):
        pain = sum(r["call"]["oi"] * max(0.0, k - r["strike"]) + r["put"]["oi"] * max(0.0, r["strike"] - k) for r in rows)
        if best_pain is None or pain < best_pain:
            best, best_pain = k, pain
    return best


def buildup_label(price_up: bool, oi_up: bool) -> str:
    return {(True, True): "Long buildup", (False, True): "Short buildup",
            (True, False): "Short covering", (False, False): "Long unwinding"}[(price_up, oi_up)]


def oi_signals(chain: dict, price_change_pct: float | None = None) -> dict:
    rows, spot = chain["rows"], chain["spot"]
    call_oi = sum(r["call"]["oi"] for r in rows)
    put_oi = sum(r["put"]["oi"] for r in rows)
    call_chg = sum(r["call"]["oi_change"] for r in rows)
    put_chg = sum(r["put"]["oi_change"] for r in rows)
    pcr = put_oi / call_oi if call_oi else None
    pain = max_pain(rows)

    below = [r for r in rows if r["strike"] <= spot] or rows
    above = [r for r in rows if r["strike"] >= spot] or rows
    support = max(below, key=lambda r: r["put"]["oi"])["strike"]
    resistance = max(above, key=lambda r: r["call"]["oi"])["strike"]

    f = {}
    # 1. PCR
    if pcr is None:
        f["pcr"] = (0.0, "No call OI")
    else:
        s = 1.0 if pcr > 1.3 else 0.5 if pcr > 1.1 else -1.0 if pcr < 0.7 else -0.5 if pcr < 0.9 else 0.0
        mood = "more puts than calls (support-heavy)" if pcr > 1.1 else "more calls than puts (resistance-heavy)" if pcr < 0.9 else "balanced"
        f["pcr"] = (s, f"PCR {pcr:.2f}: {mood}")
    # 2. fresh writing
    denom = abs(put_chg) + abs(call_chg)
    if denom > 0:
        s = _clip((put_chg - call_chg) / denom)
        f["flow"] = (s, f"OI change today: puts {put_chg:+,.0f} vs calls {call_chg:+,.0f}" +
                     (" (put side building)" if s > 0.2 else " (call side building)" if s < -0.2 else ""))
    else:
        f["flow"] = (0.0, "No OI change data yet")
    # 3. walls
    ds, dr = (spot - support) / spot, (resistance - spot) / spot
    if 0 <= ds <= 0.01:
        f["walls"] = (0.8, f"Price is sitting on the {support:g} put wall (support)")
    elif 0 <= dr <= 0.01:
        f["walls"] = (-0.8, f"Price is pressing the {resistance:g} call wall (resistance)")
    elif ds + dr > 0:
        f["walls"] = (_clip((dr - ds) / (dr + ds)) * 0.5, f"Support {support:g} ({ds * 100:.1f}% below), resistance {resistance:g} ({dr * 100:.1f}% above)")
    else:
        f["walls"] = (0.0, "Walls unclear")
    # 4. max pain
    mp = (pain - spot) / spot
    f["max_pain"] = (_clip(mp / 0.03), f"Max pain {pain:g} is {abs(mp) * 100:.1f}% {'above' if mp > 0 else 'below'} price")

    weights = {"pcr": .30, "flow": .30, "walls": .25, "max_pain": .15}
    total = sum(weights[k] * f[k][0] for k in weights)
    label = "BULLISH" if total >= 0.25 else "BEARISH" if total <= -0.25 else "NEUTRAL"

    # notable strikes by OI change
    movers = []
    for r in rows:
        for typ, side in (("CE", r["call"]), ("PE", r["put"])):
            if abs(side["oi_change"]) > 0 and side["ltp_change_pct"] is not None:
                movers.append({"type": typ, "strike": r["strike"], "oi": side["oi"], "oi_change": side["oi_change"],
                               "oi_change_pct": side["oi_change_pct"], "ltp_change_pct": side["ltp_change_pct"],
                               "buildup": buildup_label(side["ltp_change_pct"] >= 0, side["oi_change"] > 0)})
    movers.sort(key=lambda m: -abs(m["oi_change"]))

    overall = None
    if price_change_pct is not None and denom > 0:
        overall = buildup_label(price_change_pct >= 0, (put_chg + call_chg) > 0)
    return {
        "spot": spot, "pcr": round(pcr, 2) if pcr is not None else None, "max_pain": pain,
        "support": support, "resistance": resistance,
        "totals": {"call_oi": call_oi, "put_oi": put_oi, "call_oi_change": call_chg, "put_oi_change": put_chg},
        "buildup": overall,
        "signal": {"label": label, "score": round(total, 2),
                   "factors": [{"name": k, "weight": weights[k], "score": round(f[k][0], 2), "text": f[k][1]} for k in weights]},
        "key_strikes": movers[:8],
    }


def table_rows(chain: dict, width: int = 12) -> list[dict]:
    """Strikes around the money for the UI table, each with its own PCR (put OI / call OI)."""
    rows, spot = chain["rows"], chain["spot"]
    atm = min(range(len(rows)), key=lambda i: abs(rows[i]["strike"] - spot))
    sel = rows[max(0, atm - width): atm + width + 1]
    return [{**r, "pcr": round(r["put"]["oi"] / r["call"]["oi"], 2) if r["call"]["oi"] else None,
             "atm": r is rows[atm]} for r in sel]
