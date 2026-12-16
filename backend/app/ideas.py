"""Trade ideas: the swing signal run over a universe of liquid NSE stocks, shown as Entry / Stop-loss / Target cards."""
from concurrent.futures import ThreadPoolExecutor

from . import market, search, signals

# Sector -> stocks (Nifty 50 plus a few other liquid names). Yahoo symbols are the NSE symbol + ".NS".
SECTOR_STOCKS = {
    "Banks": "HDFCBANK ICICIBANK KOTAKBANK AXISBANK SBIN INDUSINDBK BANKBARODA CANBK PNB",
    "Financials": "BAJFINANCE BAJAJFINSV SBILIFE HDFCLIFE SHRIRAMFIN PFC RECLTD IRFC",
    "IT": "TCS INFY HCLTECH WIPRO TECHM PERSISTENT COFORGE CYIENT",
    "Auto": "MARUTI M&M EICHERMOT HEROMOTOCO RKFORGE",
    "Pharma & Health": "SUNPHARMA CIPLA DRREDDY DIVISLAB APOLLOHOSP ASTERDM",
    "FMCG & Consumer": "HINDUNILVR ITC NESTLEIND BRITANNIA TATACONSUM TITAN ASIANPAINT TRENT AVANTIFEED",
    "Metals & Mining": "TATASTEEL JSWSTEEL HINDALCO COALINDIA VEDL",
    "Oil, Gas & Energy": "RELIANCE ONGC BPCL GAIL",
    "Power": "NTPC POWERGRID TATAPOWER",
    "Infra & Capital goods": "LT ADANIENT ADANIPORTS ULTRACEMCO GRASIM BEL HAL CUMMINSIND POLYCAB DIXON KEI DATAPATTNS",
    "Telecom": "BHARTIARTL",
    "Realty": "DLF",
}
SECTOR_OF = {s + ".NS": sec for sec, names in SECTOR_STOCKS.items() for s in names.split()}
UNIVERSE = list(SECTOR_OF)


def cap_class(cr: float | None) -> str:
    """Rough SEBI-style buckets by market cap in Rs crore: large >= 1,00,000, mid >= 30,000, otherwise small."""
    if cr is None:
        return "Unknown"
    return "Large cap" if cr >= 100000 else "Mid cap" if cr >= 30000 else "Small cap"


def _market_cap_cr(sym: str) -> float | None:
    try:
        mc = market.get_profile(sym).get("marketCap")
        return round(float(mc) / 1e7) if mc else None
    except Exception:  # noqa: BLE001 - profile lookups can fail; the card just has no cap
        return None


def _card(sym: str, names: dict) -> dict | None:
    try:
        df = market.fetch_history(sym, "1d")
        if len(df) < 60:
            return None
        prev = market.previous_session_hlc(sym)
        sw = signals.swing_signal(df, prev[:3] if prev else None, 0.0, 0, None, None)
    except Exception:  # noqa: BLE001 - one failing symbol must not break the page
        return None
    lv = sw.get("levels") or {}
    if not lv.get("entry") or not lv.get("target"):
        return None
    last = float(df["close"].iloc[-1])
    prev_close = float(df["close"].iloc[-2])
    entry = lv["entry"]
    short = sym.replace(".NS", "")
    cap = _market_cap_cr(sym)
    return {
        "symbol": sym, "name": names.get(short, short), "sector": SECTOR_OF.get(sym, "Other"), "market_cap_cr": cap, "cap_class": cap_class(cap), "price": round(last, 2),
        "change": round(last - prev_close, 2), "change_pct": round((last - prev_close) / prev_close * 100, 2),
        "action": sw["action"], "score": sw["score"], "confidence": sw["confidence"],
        "entry": entry, "stop": lv["stop"], "target": lv["target"], "rr": lv.get("rr"),
        "potential_pct": round(abs(lv["target"] - entry) / entry * 100, 2),
        "risk_pct": round(abs(entry - lv["stop"]) / entry * 100, 2),
        "as_of": df.index[-1].date().isoformat(), "reasons": [f["text"] for f in sw["factors"] if abs(f["score"]) >= 0.5][:3],
    }


def scan() -> list[dict]:
    def go():
        try:
            names = {s["symbol"]: s["name"] for s in search._load()}
        except Exception:  # noqa: BLE001
            names = {}
        with ThreadPoolExecutor(6) as pool:
            cards = [c for c in pool.map(lambda s: _card(s, names), UNIVERSE) if c]
        cards.sort(key=lambda c: -abs(c["score"]))
        return cards

    return market._cached(("ideas",), 600, go)
