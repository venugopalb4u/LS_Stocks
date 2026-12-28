"""Large deals by foreign funds (FII / FPI), from NSE's daily bulk and block deal files.

NSE does not publish daily FII buying or selling per stock. Its bulk and block deal files name the client behind each
large trade, so a foreign fund is recognised from its name. The files only hold the latest day; every day we read is
saved (last 30 days) so the Home page can show earlier days too. Large trades only: this is a guide, not total FII flow."""
import csv
import datetime as dt
import io
import json
import threading
import time

import httpx

from .db import kv_get, kv_set

URLS = {"bulk": "https://nsearchives.nseindia.com/content/equities/bulk.csv",
        "block": "https://nsearchives.nseindia.com/content/equities/block.csv"}
KEEP_DAYS = 30
KV = "fii:deals"

# a client name with one of these is taken to be foreign ...
_FOREIGN = (" FPI", "MASTER FUND", " L P", " LP", " LLC", "MAURITIUS", "SINGAPORE", " PTE", "CAYMAN", "GLOBAL", "INTERNATIONAL",
            "OFFSHORE", "EMERGING", "GOLDMAN", "MORGAN STANLEY", "SOCIETE GENERALE", "NOMURA", "CITIGROUP", "CITI ", "BNP", " UBS",
            "JPMORGAN", "J P MORGAN", "MERRILL", "HSBC", "BARCLAYS", "VANGUARD", "ISHARES", "BLACKROCK", "ABU DHABI", "GOVERNMENT OF",
            "NORGES", "SCHRODER", "FIDELITY", "AMUNDI", " PLC", "SICAV", "ASIA ", "OPPORTUNITIES FUND", "EQUITY FUND", "VALIANT", "CAPITAL MASTER",
            "INVESTMENT FUND", "PENSION", "INVESTMENT MANAGEMENT", "TRUST CO")
# ... unless it is clearly an Indian institution or broker
_INDIAN = ("MUTUAL FUND", "LIFE INSURANCE", "PRIVATE LIMITED", "PVT", "SECURITIES (INDIA)", "SECURITIES INDIA", "BANK OF INDIA", "STATE BANK",
           "HDFC", "ICICI", "AXIS", "KOTAK", "NIPPON", "UTI ", "LIFE INSURANCE CORPORATION", "SBI ", "ADITYA BIRLA", "TATA ", "QUANT ", "BAJAJ", "MOTILAL", "EDELWEISS", "IIFL")

_lock = threading.Lock()
_state = {"t": 0.0}


_DOMESTIC = ("MUTUAL FUND", "INSURANCE", "ASSET MANAGEMENT", "PROVIDENT", "LIFE INSURANCE CORPORATION", "EMPLOYEES")


def who_is(client: str) -> str | None:
    """'dii' for Indian mutual funds, insurers and provident funds; 'fii' for a foreign fund; otherwise None."""
    n = f" {client.upper()} "
    if any(k in n for k in _DOMESTIC):
        return "dii"
    return "fii" if is_foreign(client) else None


def is_foreign(client: str) -> bool:
    n = f" {client.upper()} "
    return any(k in n for k in _FOREIGN) and not any(k in n for k in _INDIAN)


def _parse(text: str, kind: str) -> list[dict]:
    out = []
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        r = {(k or "").strip(): (v or "").strip() for k, v in r.items()}
        try:
            d = dt.datetime.strptime(r["Date"], "%d-%b-%Y").date().isoformat()
            qty = int(float(r["Quantity Traded"].replace(",", "")))
            price = float(r["Trade Price / Wght. Avg. Price"].replace(",", ""))
        except (KeyError, ValueError):
            continue
        side = r.get("Buy/Sell", "").upper()
        who = who_is(r.get("Client Name", ""))
        if side not in ("BUY", "SELL") or not who:
            continue
        out.append({"date": d, "symbol": r["Symbol"], "name": r.get("Security Name", ""), "client": r["Client Name"], "side": side,
                    "qty": qty, "price": price, "kind": kind, "who": who})
    return out


def _dates(text: str) -> set[str]:
    """Every trading day named in a deal file, whether or not a recognised fund traded that day."""
    out = set()
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        try:
            out.add(dt.datetime.strptime((r.get("Date") or "").strip(), "%d-%b-%Y").date().isoformat())
        except ValueError:
            continue
    return out


def _load() -> dict[str, list[dict]]:
    try:
        saved = json.loads(kv_get(KV) or "{}")
    except Exception:  # noqa: BLE001
        saved = {}
    got = False
    for kind, url in URLS.items():
        try:
            r = httpx.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=25, follow_redirects=True)
            if r.status_code != 200:
                continue
            rows = _parse(r.text, kind)
            seen = _dates(r.text)
        except Exception:  # noqa: BLE001
            continue
        got = True
        by_day: dict[str, list[dict]] = {d: [] for d in seen}  # a day with deals but no fund we recognise still counts as a day
        for x in rows:
            by_day.setdefault(x["date"], []).append(x)
        for d, xs in by_day.items():  # replace this kind's rows for that day, keep the other kind's
            saved[d] = [y for y in saved.get(d, []) if y["kind"] != kind] + xs
    if got:
        keep = sorted(saved)[-KEEP_DAYS:]
        saved = {d: saved[d] for d in keep}
        try:
            kv_set(KV, json.dumps(saved))
        except Exception:  # noqa: BLE001
            pass
    return saved


def deals(days: int = 4, who: str = "fii") -> dict:
    """The latest `days` days that have deals by that group (fii or dii): each stock's net buying or selling (value in crore)."""
    with _lock:
        if time.time() - _state["t"] > 1800 or "v" not in _state:
            _state["v"] = _load()
            _state["t"] = time.time()
        saved = _state["v"]
    out = []
    for d in sorted(saved, reverse=True)[:days]:
        agg: dict[str, dict] = {}
        for x in saved[d]:
            if x.get("who", "fii") != who:  # days saved before DII was added hold foreign funds only
                continue
            a = agg.setdefault(x["symbol"], {"name": x["name"], "buy": 0.0, "sell": 0.0, "bq": 0, "sq": 0, "clients": []})
            k = "buy" if x["side"] == "BUY" else "sell"
            a[k] += x["qty"] * x["price"]
            a["bq" if k == "buy" else "sq"] += x["qty"]
            if x["client"] not in a["clients"]:
                a["clients"].append(x["client"])
        rows = []
        for sym, a in agg.items():
            gross, net = a["buy"] + a["sell"], a["buy"] - a["sell"]
            if gross <= 0 or abs(net) < gross * 0.1:  # buys and sells that cancel out are funds moving shares between themselves
                continue
            side = "buy" if net > 0 else "sell"
            q = a["bq"] if net > 0 else a["sq"]
            val = a["buy"] if net > 0 else a["sell"]
            rows.append({"symbol": sym + ".NS", "name": a["name"], "side": side, "qty": q, "value_cr": round(abs(net) / 1e7, 2),
                         "price": round(val / q, 2) if q else 0, "clients": a["clients"][:3], "n_clients": len(a["clients"])})
        rows.sort(key=lambda r: -r["value_cr"])
        out.append({"date": d, "rows": rows})
    return {"days": out}
