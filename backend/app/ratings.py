"""Brokerage ratings (Buy / Hold / Sell, target price, upside) read from recent news headlines.

There is no free feed of analyst ratings, so this reads the headlines news sites run ("Motilal on Azad Engineering: 'Buy' with
29% upside", "JM Financial upgrades Archean to Buy, target Rs 700") from Google News, picks out the brokerage, the rating, the
target price and the upside, and matches the company to its NSE symbol by name. It is only as good as the headlines: a guide, not a data feed."""
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote_plus
from xml.etree import ElementTree as ET

import httpx

from . import market, news as news_mod, search

# (name shown, words that identify it in a headline)
BROKERS: list[tuple[str, tuple[str, ...]]] = [
    ("Motilal Oswal", ("motilal oswal", "motilal", "mofsl")),
    ("JM Financial", ("jm financial",)),
    ("ICICI Securities", ("icici securities", "icici sec")),
    ("HDFC Securities", ("hdfc securities", "hdfc sec")),
    ("Kotak Securities", ("kotak securities", "kotak institutional", "kotak")),
    ("Nuvama", ("nuvama",)),
    ("Jefferies", ("jefferies",)),
    ("Goldman Sachs", ("goldman sachs", "goldman")),
    ("Morgan Stanley", ("morgan stanley",)),
    ("Citi", ("citigroup", "citi ")),
    ("CLSA", ("clsa",)),
    ("Nomura", ("nomura",)),
    ("Axis Securities", ("axis securities", "axis sec")),
    ("Sharekhan", ("sharekhan",)),
    ("Elara", ("elara",)),
    ("Emkay", ("emkay",)),
    ("Antique", ("antique stock",)),
    ("Prabhudas Lilladher", ("prabhudas lilladher", "prabhudas")),
    ("Anand Rathi", ("anand rathi",)),
    ("Bernstein", ("bernstein",)),
    ("Macquarie", ("macquarie",)),
    ("UBS", (" ubs ",)),
    ("BofA Securities", ("bofa", "bank of america")),
    ("Nirmal Bang", ("nirmal bang",)),
    ("Religare", ("religare",)),
    ("Choice Broking", ("choice broking", "choice equity")),
    ("Geojit", ("geojit",)),
    ("Systematix", ("systematix",)),
    ("PL Capital", ("pl capital",)),
    ("Ventura", ("ventura securities",)),
]
SEARCH_BROKERS = [b for b, _ in BROKERS][:20]  # each one is a news search: the most followed ones

# rating words, strongest first
_RATING = [
    ("Buy", r"\b(buy|bullish|outperform|overweight|accumulate|add)\b"),
    ("Sell", r"\b(sell|reduce|underperform|underweight|bearish)\b"),
    ("Hold", r"\b(hold|neutral|equal[- ]weight|market perform)\b"),
]
_ACTION = [("Upgrade", r"\bupgrade[sd]?\b"), ("Downgrade", r"\bdowngrade[sd]?\b"), ("Initiates", r"\binitiat\w+|\bcoverage\b"),
           ("Reiterates", r"\b(reiterat\w+|retains?|maintains?)\b")]
_TARGET = [re.compile(r"target(?: price)?(?: of| at| to| is)?\s*(?:set at\s*)?(?:rs\.?|₹|inr)\s*([\d,]+(?:\.\d+)?)", re.I),
           re.compile(r"(?:rs\.?|₹)\s*([\d,]+(?:\.\d+)?)\s*(?:target|tp)\b", re.I), re.compile(r"\btp\s*(?:of\s*)?(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)", re.I)]
_UPSIDE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:%|per ?cent)\s*(?:to\s*\d+\s*%\s*)?(upside|downside)", re.I)
_RANGE = re.compile(r"(\d+(?:\.\d+)?)\s*%?\s*(?:to|-)\s*(\d+(?:\.\d+)?)\s*%\s*(upside|downside)", re.I)

_GENERIC = {"limited", "ltd", "inc", "corporation", "corp", "company", "co", "industries", "india", "enterprises", "the", "of", "and", "&", "services", "technologies", "holdings", "laboratories", "laboratory"}
_index: dict | None = None
_ilock = threading.Lock()


def _norm(s: str) -> str:
    return " " + re.sub(r"\s+", " ", re.sub(r"[^a-z0-9& ]+", " ", s.lower())).strip() + " "


def _names() -> dict[str, str]:
    """{alias: NSE symbol} for company names that point to exactly one stock."""
    global _index
    with _ilock:
        if _index is not None:
            return _index
        seen: dict[str, set[str]] = {}
        for st in search._load():
            if st.get("exch") != "NSE":
                continue
            full = _norm(st["name"]).strip()
            words = [w for w in full.split() if w not in ("limited", "ltd", "inc")]
            short = [w for w in words if w not in _GENERIC]
            aliases = {" ".join(words)}
            if len(short) >= 2 or (short and len(short[0]) >= 7):
                aliases.add(" ".join(short))
            for a in aliases:
                if len(a) >= 6 and (" " in a or len(a) >= 7):
                    seen.setdefault(a, set()).add(st["symbol"] + ".NS")
        _index = {a: next(iter(s)) for a, s in seen.items() if len(s) == 1}
        return _index


_symname: dict[str, str] = {}


def _name_of(sym: str | None) -> str | None:
    if not sym:
        return None
    if not _symname:
        _symname.update({x["symbol"] + ".NS": x["name"] for x in search._load() if x.get("exch") == "NSE"})
    return _symname.get(sym)


def _stock_in(title: str) -> str | None:
    t = _norm(title)
    best = None
    for alias, sym in _names().items():
        if f" {alias.strip()} " in t and (best is None or len(alias) > len(best[0])):
            best = (alias, sym)
    return best[1] if best else None


def parse(title: str, symbol: str | None = None) -> dict | None:
    """The brokerage, rating, action, target and upside in one headline; None if it is not a brokerage call."""
    low = f" {title.lower()} "
    broker = next((name for name, keys in BROKERS if any(k in low for k in keys)), None)
    if not broker:
        return None
    rating = next((r for r, rx in _RATING if re.search(rx, low)), None)
    if not rating:
        return None
    action = next((a for a, rx in _ACTION if re.search(rx, low)), None)
    target = None
    for rx in _TARGET:
        m = rx.search(title)
        if m:
            target = float(m.group(1).replace(",", ""))
            break
    up = _UPSIDE.search(title)
    upside = None
    rg = _RANGE.search(title)
    if up:
        upside = float(up.group(1)) * (1 if up.group(2).lower() == "upside" else -1)
    elif rg:
        upside = float(rg.group(1)) * (1 if rg.group(3).lower() == "upside" else -1)
    if action == "Downgrade" and rating == "Buy":
        rating = "Hold"
    roundup = bool(re.search(r"\b(top|picks?|recommendations|calls today|stocks to buy|stocks?,)\b|\d+ (stocks|shares|‘buy|'buy)", low))  # several stocks in one headline
    foreign = "$" in title and "rs" not in low and "₹" not in title  # a US stock
    if foreign:
        return None
    sym = None if roundup else (symbol or _stock_in(title))
    return {"broker": broker, "rating": rating, "action": action, "target": target, "upside": upside, "symbol": sym, "name": _name_of(sym), "roundup": roundup}


def _rss(q: str) -> list[dict]:
    try:
        r = httpx.get(f"https://news.google.com/rss/search?q={quote_plus(q)}&hl=en-IN&gl=IN&ceid=IN:en", headers={"User-Agent": "Mozilla/5.0"}, timeout=12, follow_redirects=True)
        r.raise_for_status()
        root = ET.fromstring(r.content)
    except Exception:  # noqa: BLE001
        return []
    out = []
    for it in root.iterfind(".//item"):
        title = (it.findtext("title") or "").strip()
        source = it.findtext("source") or ""
        if source and title.endswith(" - " + source):
            title = title[: -len(source) - 3]
        try:
            pub = parsedate_to_datetime(it.findtext("pubDate") or "").astimezone(timezone.utc)
        except Exception:  # noqa: BLE001
            pub = datetime.now(timezone.utc)
        out.append({"title": title, "source": source, "link": it.findtext("link") or "", "published": pub.isoformat()})
    return out


def _merge(rows: list[dict]) -> list[dict]:
    """One row per brokerage call: the same firm's stories on the same stock within 3 days are folded into the most informative one."""
    best: dict[tuple, dict] = {}
    out = []
    for r in sorted(rows, key=lambda x: x["published"], reverse=True):  # newest first
        if not r["symbol"]:
            out.append(r)
            continue
        k = (r["broker"], r["symbol"])
        prev = best.get(k)
        if prev and abs((datetime.fromisoformat(prev["published"]) - datetime.fromisoformat(r["published"])).total_seconds()) < 3 * 86400:
            prev["also"] = prev.get("also", 0) + 1
            for f in ("target", "upside", "action"):  # keep any detail the newest story lacked
                if prev[f] is None and r[f] is not None:
                    prev[f] = r[f]
            continue
        best[k] = r
        out.append(r)
    return out


def latest() -> list[dict]:
    """Recent brokerage calls from the news, newest first (cached 30 minutes)."""
    def go():
        queries = [f'"{b}" (buy OR sell OR target OR upgrade OR initiates) stock when:14d' for b in SEARCH_BROKERS] + ["brokerage buy target price upside when:7d", "brokerages top stocks to buy target price when:7d"]
        with ThreadPoolExecutor(8) as pool:
            batches = list(pool.map(_rss, queries))
        seen, rows = set(), []
        for it in (x for b in batches for x in b):
            key = it["title"].lower()[:70]
            if key in seen:
                continue
            seen.add(key)
            p = parse(it["title"])
            if p and (p["target"] or p["upside"] is not None or p["action"]):
                rows.append({**p, **it})
        return _merge(rows)[:200]

    return market._cached(("ratings",), 1800, go)


def for_symbol(symbol: str, name: str) -> dict:
    """Brokerage calls on one stock, from its own recent headlines plus the market-wide ones, with a short summary."""
    rows = [r for r in latest() if r["symbol"] == symbol]
    have = {r["title"].lower()[:70] for r in rows}
    extra = _rss(f'"{news_mod._clean_name(name)}" (target price OR upgrade OR initiates OR "buy rating" OR brokerage) when:60d')  # a call on this stock, even if it is old news
    for it in [*news_mod.fetch_news(symbol, name), *extra]:
        if it["title"].lower()[:70] in have:
            continue
        p = parse(it["title"], symbol)
        if p:
            rows.append({**p, "title": it["title"], "source": it["source"], "link": it["link"], "published": it["published"]})
    rows = _merge(rows)
    counts = {k: sum(1 for r in rows if r["rating"] == k) for k in ("Buy", "Hold", "Sell")}
    targets = [r["target"] for r in rows if r["target"]]
    ups = [r["upside"] for r in rows if r["upside"] is not None]
    return {"items": rows[:15], "counts": counts, "avg_target": round(sum(targets) / len(targets), 1) if targets else None,
            "avg_upside": round(sum(ups) / len(ups), 1) if ups else None}
