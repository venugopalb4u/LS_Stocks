"""Sector strength using Nifty sector indices as proxies."""
from concurrent.futures import ThreadPoolExecutor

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


def stock_vs_sector(symbol: str) -> dict:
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
