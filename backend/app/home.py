"""The Home page: groups of instruments (Indian indices, commodities; US stocks next) with their latest prices."""
from . import market, mcx

OUNCE_G = 31.1035  # grams in a troy ounce
USDINR = "USDINR=X"
DOLLAR_INDEX = "DX-Y.NYB"


def _commodity(under: str, usd_symbol: str, usd_unit: str, inr_per: float) -> dict:
    """An MCX contract in rupees (live, from Upstox); if Upstox is not connected, the US dollar future with a rupee estimate."""
    return {"symbol": f"MCX:{under}", "name": mcx.NAMES[under], "unit": mcx.UNITS[under], "cur": "₹", "source": "MCX",
            "fallback": {"symbol": usd_symbol, "unit": usd_unit, "inr_per": inr_per, "inr_unit": mcx.UNITS[under]}}


GROUPS = [
    {"id": "indices", "title": "Indian indices", "items": [
        {"symbol": "^NSEI", "name": "NIFTY 50", "unit": "points"},
        {"symbol": "^NSEBANK", "name": "BANK NIFTY", "unit": "points"},
        {"symbol": "NIFTY_FIN_SERVICE.NS", "name": "FIN NIFTY", "unit": "points"},
        {"symbol": "^CNXIT", "name": "NIFTY IT", "unit": "points"},
    ]},
    {"id": "currencies", "title": "Currencies", "items": [
        {"symbol": DOLLAR_INDEX, "name": "US Dollar Index", "unit": "dollar vs six major currencies"},
        {"symbol": USDINR, "name": "USD / INR", "unit": "rupees per US dollar", "cur": "₹"},
    ]},
    {"id": "commodities", "title": "Commodities", "note": "MCX futures, in rupees", "items": [
        _commodity("GOLD", "GC=F", "USD per troy ounce", 10 / OUNCE_G),
        _commodity("SILVER", "SI=F", "USD per troy ounce", 1000 / OUNCE_G),
        _commodity("CRUDEOIL", "CL=F", "USD per barrel", 1.0),
    ]},
]


def build(watched: set[str]) -> dict:
    """Every group with a quote per item. `watched` is the user's own watchlist symbols (to show 'in watchlist')."""
    items_all = [i for g in GROUPS for i in g["items"]]
    q = {x["symbol"]: x for x in market.fetch_quotes([i["symbol"] for i in items_all])}
    # the dollar futures are always fetched: they are the "view in USD" choice and the fallback when MCX has no price
    q.update({x["symbol"]: x for x in market.fetch_quotes([i["fallback"]["symbol"] for i in items_all if i.get("fallback")] + [USDINR])})
    fx = (q.get(USDINR) or {}).get("price")
    groups = []
    for g in GROUPS:
        items = []
        for i in g["items"]:
            x, fb = q.get(i["symbol"]) or {}, i.get("fallback")
            out = {k: v for k, v in i.items() if k != "fallback"}
            out.update({"inr": None, "contract": ""})
            if fb and not x.get("ok"):
                x = q.get(fb["symbol"]) or {}
                out.update({"symbol": fb["symbol"], "unit": fb["unit"], "cur": "$", "source": "Yahoo, delayed"})
                if fx and x.get("ok"):  # the dollar price in rupees: no import duty or GST, so Indian prices run higher
                    out["inr"] = {"price": round(x["price"] * fx * fb["inr_per"], 2), "change": round(x["change"] * fx * fb["inr_per"], 2), "unit": fb["inr_unit"]}
            elif fb:
                out["contract"] = mcx.label(i["symbol"])
            if fb:
                u = q.get(fb["symbol"]) or {}
                out["usd"] = {"symbol": fb["symbol"], "unit": fb["unit"], "ok": bool(u.get("ok")), "price": u.get("price"), "change": u.get("change"),
                              "change_pct": u.get("change_pct"), "in_watchlist": fb["symbol"] in watched}
            items.append({**out, "ok": bool(x.get("ok")), "price": x.get("price"), "change": x.get("change"),
                          "change_pct": x.get("change_pct"), "in_watchlist": out["symbol"] in watched})
        groups.append({**{k: v for k, v in g.items() if k != "items"}, "items": items})
    return {"groups": groups}
