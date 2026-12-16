"""Headlines from Google News RSS plus a small finance-word sentiment scorer."""
import math
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote_plus

import httpx

from .market import _cached

POS = set("""surge surges surged jump jumps jumped gain gains gained rally rallies rise rises rose soar soars soared
profit profits beat beats upgrade upgraded upgrades buy outperform bullish record strong growth boost boosts wins
win won order orders approval approved dividend bonus breakout high expands expansion upbeat optimistic recovery
rebound top tops accumulate overweight""".split())
NEG = set("""fall falls fell drop drops dropped slump slumps plunge plunges plunged crash crashes loss losses miss misses
missed downgrade downgraded sell underperform bearish weak weakens probe fraud penalty fine ban lawsuit cut cuts
decline declines declined concern concerns default resign resigns raid scam warning warns slowdown slows risk
selloff tumble tumbles tumbled slide slides slipped lowest underweight layoffs halt""".split())

_WORD = re.compile(r"[a-z']+")


def headline_score(title: str) -> float:
    words = _WORD.findall(title.lower())
    pos = sum(w in POS for w in words)
    neg = sum(w in NEG for w in words)
    if pos == neg:
        return 0.0
    return math.tanh((pos - neg) / max(1, pos + neg) * 1.2) * min(1.0, (pos + neg) / 2 + 0.4)


def _clean_name(name: str) -> str:
    return re.sub(r"\b(limited|ltd\.?|corporation|corp\.?|company|co\.?)\b", "", name, flags=re.I).strip(" ,.")


def fetch_news(symbol: str, name: str, limit: int = 25) -> list[dict]:
    def go():
        base = symbol.replace(".NS", "").replace(".BO", "").lstrip("^")
        q = f'"{_clean_name(name)}" OR {base} share when:14d'
        url = f"https://news.google.com/rss/search?q={quote_plus(q)}&hl=en-IN&gl=IN&ceid=IN:en"
        try:
            r = httpx.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=10, follow_redirects=True)
            r.raise_for_status()
            root = ET.fromstring(r.content)
        except Exception:  # noqa: BLE001 - network/parse problems just mean no news
            return []
        items, seen = [], set()
        for it in root.iterfind(".//item"):
            title = (it.findtext("title") or "").strip()
            source = it.findtext("source") or ""
            if source and title.endswith(" - " + source):
                title = title[: -len(source) - 3]
            key = title.lower()[:60]
            if not title or key in seen:
                continue
            seen.add(key)
            try:
                published = parsedate_to_datetime(it.findtext("pubDate") or "").astimezone(timezone.utc)
            except Exception:  # noqa: BLE001
                published = datetime.now(timezone.utc)
            items.append({
                "title": title, "source": source, "link": it.findtext("link") or "",
                "published": published.isoformat(), "sentiment": round(headline_score(title), 2),
            })
        items.sort(key=lambda x: x["published"], reverse=True)
        return items[:limit]

    return _cached(("news", symbol), 900, go)


def aggregate_sentiment(items: list[dict], now: datetime | None = None) -> dict:
    """Recency-weighted mean sentiment in [-1, 1] (3-day half-life)."""
    now = now or datetime.now(timezone.utc)
    num = den = 0.0
    for it in items:
        age_days = max(0.0, (now - datetime.fromisoformat(it["published"])).total_seconds() / 86400)
        w = 0.5 ** (age_days / 3)
        num += w * it["sentiment"]
        den += w
    score = num / den if den else 0.0
    label = "positive" if score > 0.15 else "negative" if score < -0.15 else "neutral"
    return {"score": round(score, 2), "label": label, "count": len(items)}
