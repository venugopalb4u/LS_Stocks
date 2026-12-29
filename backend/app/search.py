"""Stock name/symbol autocomplete over every NSE equity (Nifty 500 and the rest) and BSE share (Upstox's public instrument files, no login needed)."""
import gzip
import json
import threading
import time

import httpx

from .config import DATA_DIR
from .upstox import INSTR_FILE, INSTRUMENTS_URL

NSE_NAMES_URL = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"  # full company names (the instrument file cuts them at 24 letters)
NSE_NAMES_FILE = DATA_DIR / "nse_names.csv"

# Yahoo symbol -> (display name, extra search words). Indices cannot be found in the stock list.
INDEXES = {
    "^NSEI": ("NIFTY 50", "nifty nifty50 nsei"),
    "^NSEBANK": ("BANK NIFTY", "banknifty bank nifty nifty bank nsebank"),
    "NIFTY_FIN_SERVICE.NS": ("FIN NIFTY", "finnifty fin nifty nifty fin service financial services"),
    "^CNXIT": ("NIFTY IT", "nifty it cnxit information technology"),
    "^CNXPHARMA": ("NIFTY PHARMA", "nifty pharma farma pharmaceuticals cnxpharma"),
    "^CNXFMCG": ("NIFTY FMCG", "nifty fmcg consumer goods cnxfmcg"),
    "^CNXAUTO": ("NIFTY AUTO", "nifty auto automobile cnxauto"),
    "^CNXMETAL": ("NIFTY METAL", "nifty metal cnxmetal"),
    "^CNXENERGY": ("NIFTY ENERGY", "nifty energy cnxenergy"),
    "^CNXREALTY": ("NIFTY REALTY", "nifty realty real estate cnxrealty"),
    "^CNXINFRA": ("NIFTY INFRA", "nifty infra infrastructure cnxinfra"),
    "^CNXPSE": ("NIFTY PSE", "nifty pse public sector cnxpse"),
    "^NSMIDCP": ("NIFTY NEXT 50", "nifty next 50 junior nsmidcp"),
}

_lock = threading.Lock()
_stocks: list[dict] | None = None


def _nse_full_names() -> dict[str, str]:
    """SYMBOL -> full company name from NSE's own list; empty if it cannot be downloaded (the shorter names are used then)."""
    import csv
    import io
    try:
        if not NSE_NAMES_FILE.exists() or time.time() - NSE_NAMES_FILE.stat().st_mtime > 20 * 3600:
            r = httpx.get(NSE_NAMES_URL, timeout=30, headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True)
            r.raise_for_status()
            NSE_NAMES_FILE.write_bytes(r.content)
        rd = csv.DictReader(io.StringIO(NSE_NAMES_FILE.read_text(encoding="utf-8", errors="replace")))
        return {(x.get("SYMBOL") or "").strip().upper(): (x.get(" NAME OF COMPANY") or x.get("NAME OF COMPANY") or "").strip() for x in rd}
    except Exception:  # noqa: BLE001
        return {}


def _load() -> list[dict]:
    global _stocks
    with _lock:
        if _stocks is not None:
            return _stocks
        if not INSTR_FILE.exists() or time.time() - INSTR_FILE.stat().st_mtime > 20 * 3600:
            r = httpx.get(INSTRUMENTS_URL, timeout=60, follow_redirects=True)
            r.raise_for_status()
            INSTR_FILE.write_bytes(r.content)
        rows = json.loads(gzip.decompress(INSTR_FILE.read_bytes()))
        full = _nse_full_names()
        out = []
        for x in rows:
            if x.get("segment") == "NSE_EQ" and x.get("instrument_type") == "EQ":
                sym = x["trading_symbol"].upper()
                out.append({"symbol": sym, "code": sym, "name": full.get(sym) or x.get("name") or sym, "exch": "NSE"})
        try:  # BSE shares: the symbol carries .BO, which is what the rest of the app uses for BSE
            from . import upstox
            upstox.instrument_key("RELIANCE.BO")  # makes sure the BSE list is loaded
            for b in (upstox._instr or {}).get("bse_rows", []):
                out.append({"symbol": b["symbol"] + ".BO", "code": b["symbol"], "name": b["name"].title() if b["name"].isupper() else b["name"], "exch": "BSE"})
        except Exception:  # noqa: BLE001
            pass
        _stocks = out
        return _stocks


def rank(stocks: list[dict], q: str, limit: int = 10) -> list[dict]:
    """Best matches first: exact symbol, symbol prefix, name word prefix, then any substring."""
    q = q.strip().lower()
    if not q:
        return []
    scored = []
    for s in stocks:
        sym, name = (s.get("code") or s["symbol"]).lower(), s["name"].lower()
        if sym == q:
            score = 0
        elif sym.startswith(q):
            score = 1
        elif any(w.startswith(q) for w in name.replace("&", " ").split()):
            score = 2
        elif q in sym or q in name:
            score = 3
        else:
            continue
        scored.append((score, len(sym), sym, s.get("exch") == "BSE", s))
    scored.sort(key=lambda t: t[:4])  # NSE before BSE when the same code is on both
    # Matches on the symbol come first, but they must not crowd out matches on the company name: "tata" has a dozen TATA... symbols
    # and would never show TCS (Tata Consultancy Services) in ten places. Keep room for a few name matches.
    by_symbol = [t for t in scored if t[0] <= 1]
    by_name = [t for t in scored if t[0] > 1]
    room = min(len(by_name), max(4, limit - len(by_symbol)), limit // 2) if by_name else 0
    return [t[4] for t in by_symbol[:limit - room] + by_name[:room]]


def rank_indexes(q: str) -> list[dict]:
    q = q.strip().lower()
    if not q:
        return []
    out = []
    for order, (sym, (disp, words)) in enumerate(INDEXES.items()):
        d = disp.lower()
        if d == q or d.replace(" ", "") == q.replace(" ", ""):
            score = 0
        elif d.startswith(q) or any(w.startswith(q) for w in words.split()):
            score = 1
        elif q in d or q in words:
            score = 2
        else:
            continue
        out.append((score, order, {"symbol": sym, "name": "Index", "display": disp, "kind": "index"}))
    out.sort(key=lambda t: t[:2])
    return [t[2] for t in out]


_US_EXCHANGES = {"NMS", "NYQ", "NGM", "NCM", "ASE", "PCX", "BTS", "NYS", "NAS"}
_us_cache: dict[str, tuple[float, list]] = {}


def search_us(q: str, limit: int = 8) -> list[dict]:
    """US stocks and ETFs by name or ticker, from Yahoo's search."""
    q = q.strip().lower()
    if not q:
        return []
    hit = _us_cache.get(q)
    if hit and time.time() - hit[0] < 3600:
        return hit[1]
    import yfinance as yf
    rows = yf.Search(q, max_results=limit + 6, news_count=0).quotes
    out = [{"symbol": x["symbol"], "name": x.get("shortname") or x.get("longname") or x["symbol"], "kind": "stock"}
           for x in rows if x.get("quoteType") in ("EQUITY", "ETF") and x.get("exchange") in _US_EXCHANGES and "." not in x["symbol"]][:limit]
    _us_cache[q] = (time.time(), out)
    return out


def search(q: str, limit: int = 16) -> list[dict]:
    idx = rank_indexes(q)[:5]
    try:
        stocks = [{**s, "kind": "stock"} for s in rank(_load(), q, limit)]
    except Exception:  # noqa: BLE001 - stock list unavailable: indices still work
        stocks = []
    return (idx + stocks)[:limit + 2]
