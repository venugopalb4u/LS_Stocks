"""Sector strength using Nifty sector indices as proxies."""
import csv
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

from . import market

BENCH = "^NSEI"
SECTORS = {
    "^NSEBANK": "Bank",
    "^CNXIT": "IT",
    "^CNXAUTO": "Auto",
    "^CNXPHARMA": "Pharma",
    "^CNXFMCG": "FMCG",
    "^CNXMETAL": "Metal",
    "^CNXENERGY": "Energy",
    "^CNXREALTY": "Realty",
    "^CNXINFRA": "Infra",
    "^CNXPSE": "PSU",
}

# Overrides where Yahoo's sector/industry text maps poorly.
_OVERRIDE = {"BAJFINANCE.NS": "^NSEBANK", "BAJAJFINSV.NS": "^NSEBANK", "HDFCLIFE.NS": "^NSEBANK",
             "SBILIFE.NS": "^NSEBANK", "LT.NS": "^CNXINFRA", "ADANIPORTS.NS": "^CNXINFRA",
             "ONGC.NS": "^CNXENERGY", "COALINDIA.NS": "^CNXPSE", "NTPC.NS": "^CNXPSE", "POWERGRID.NS": "^CNXPSE"}


def sector_index_for(symbol: str) -> str:
    if symbol in _OVERRIDE:
        return _OVERRIDE[symbol]
    p = market.get_profile(symbol)
    sector, industry = (p.get("sector") or ""), (p.get("industry") or "")
    if "Bank" in industry or sector == "Financial Services":
        return "^NSEBANK"
    if sector == "Technology" or "Software" in industry or "Information Technology" in industry:
        return "^CNXIT"
    if "Auto" in industry:
        return "^CNXAUTO"
    return {
        "Healthcare": "^CNXPHARMA", "Consumer Defensive": "^CNXFMCG", "Basic Materials": "^CNXMETAL",
        "Energy": "^CNXENERGY", "Real Estate": "^CNXREALTY", "Industrials": "^CNXINFRA",
        "Utilities": "^CNXPSE",
    }.get(sector, BENCH)


def returns(symbol: str) -> dict:
    df = market.fetch_history(symbol, "1d")
    c = df["close"]
    out = {}
    for label, n in (("1d", 1), ("1w", 5), ("1m", 21), ("3m", 63)):
        out[label] = round(float(c.iloc[-1] / c.iloc[-1 - n] - 1) * 100, 2) if len(c) > n else None
    return out


def overview() -> dict:
    bench = returns(BENCH)
    with ThreadPoolExecutor(8) as pool:
        rets = list(pool.map(returns, SECTORS))
    rows = []
    for (idx, name), r in zip(SECTORS.items(), rets):
        rel = {k: (None if r[k] is None or bench[k] is None else round(r[k] - bench[k], 2)) for k in r}
        rows.append({"index": idx, "name": name, "returns": r, "vs_nifty": rel})
    rows.sort(key=lambda x: x["returns"]["1w"] if x["returns"]["1w"] is not None else -99, reverse=True)
    return {"benchmark": {"index": BENCH, "name": "Nifty 50", "returns": bench}, "sectors": rows}


def stock_vs_sector(symbol: str) -> dict | None:
    if market.is_us_symbol(symbol):  # the sector indices and benchmark here are Indian; a US stock is not compared with them
        return None
    idx = sector_index_for(symbol)
    s, sec, bench = returns(symbol), returns(idx), returns(BENCH)

    def diff(a, b):
        return None if a is None or b is None else round(a - b, 2)

    return {
        "sector_index": idx,
        "sector": SECTORS.get(idx, "Broad market"),
        "stock": s, "sector_returns": sec, "nifty": bench,
        "stock_vs_sector_1m": diff(s["1m"], sec["1m"]),
        "stock_vs_sector_1w": diff(s["1w"], sec["1w"]),
        "sector_vs_nifty_1w": diff(sec["1w"], bench["1w"]),
    }


# ---------------------------------------------------------------- the stocks inside each sector index
# NSE publishes each index's constituents as a small CSV. They are fetched once a day; the last good copy is kept on disk in case NSE is unreachable.
_LIST = {"^NSEBANK": "bank", "^CNXIT": "it", "^CNXAUTO": "auto", "^CNXPHARMA": "pharma", "^CNXFMCG": "fmcg", "^CNXMETAL": "metal",
         "^CNXENERGY": "energy", "^CNXREALTY": "realty", "^CNXINFRA": "infra", "^CNXPSE": "pse"}
_URL = "https://nsearchives.nseindia.com/content/indices/ind_nifty{}list.csv"
_FILE = Path(__file__).resolve().parent.parent / "data" / "sector_members.json"


def _saved() -> dict:
    try:
        return json.loads(_FILE.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return {}


def members(index: str) -> list[dict]:
    """[{symbol, name}] of the stocks in a sector index (symbols as Yahoo uses them, e.g. TCS.NS)."""
    if index not in _LIST:
        return []

    def go():
        try:
            r = httpx.get(_URL.format(_LIST[index]), headers={"User-Agent": "Mozilla/5.0"}, timeout=25, follow_redirects=True)
            r.raise_for_status()
            rows = [{"symbol": x["Symbol"].strip() + ".NS", "name": x["Company Name"].strip()} for x in csv.DictReader(io.StringIO(r.text)) if x.get("Symbol")]
            if rows:
                saved = _saved()
                saved[index] = rows
                _FILE.parent.mkdir(parents=True, exist_ok=True)
                _FILE.write_text(json.dumps(saved), encoding="utf-8")
                return rows
        except Exception:  # noqa: BLE001
            pass
        return _saved().get(index, [])

    return market._cached(("sectormembers", index), 86400, go)


def sector_stocks(index: str) -> dict:
    """The stocks of one sector with today's price and change, best first. Real-time from a connected broker, else Yahoo (delayed)."""
    from . import newopps  # the swing levels, volume, RSI and MACD the page's filters use (kept 10 minutes per stock)
    mem = members(index)
    quotes = {q["symbol"]: q for q in market.fetch_quotes([m["symbol"] for m in mem])} if mem else {}
    with ThreadPoolExecutor(8) as pool:
        swings = list(pool.map(lambda m: newopps.swing_view(m["symbol"]), mem))
    rows = []
    for m, sw in zip(mem, swings):
        q = quotes.get(m["symbol"]) or {}
        ok = q.get("ok", False) and q.get("change_pct") is not None
        rows.append({"symbol": m["symbol"], "name": m["name"], "price": q.get("price") if ok else None,
                     "change": q.get("change") if ok else None, "change_pct": q.get("change_pct") if ok else None, "swing": sw})
    rows.sort(key=lambda r: (r["change_pct"] is None, -(r["change_pct"] or 0)))  # highest gain first, stocks without a quote last
    return {"index": index, "name": SECTORS.get(index, index), "stocks": rows}
