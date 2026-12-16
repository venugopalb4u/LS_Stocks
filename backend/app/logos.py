"""Company logos: the icon from the company's own website, fetched once and cached in data/logos.

No logo service is used, so no outside party is told which stocks you follow. To use your own picture,
put it in data/logos/<SYMBOL>.png (for example data/logos/KEI.png)."""
import re
import threading
import time
from urllib.parse import urljoin, urlparse

import httpx
import yfinance as yf
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from .config import DATA_DIR

router = APIRouter(prefix="/api/logo")
FOLDER = DATA_DIR / "logos"
TYPES = {"png": "image/png", "jpg": "image/jpeg", "ico": "image/x-icon", "webp": "image/webp", "gif": "image/gif"}
RETRY_AFTER = 7 * 86400  # look again for a missing logo after a week
_locks: dict[str, threading.Lock] = {}


def image_kind(b: bytes) -> str | None:
    """Recognise the picture by its first bytes (SVG and HTML error pages are refused)."""
    if b.startswith(b"\x89PNG"):
        return "png"
    if b.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if b.startswith(b"\x00\x00\x01\x00"):
        return "ico"
    if b.startswith(b"GIF8"):
        return "gif"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    return None


def _cached(name: str):
    for ext in TYPES:
        p = FOLDER / f"{name}.{ext}"
        if p.exists():
            return p
    return None


def _website(symbol: str) -> str | None:
    try:
        url = yf.Ticker(symbol).get_info().get("website") or ""
    except Exception:  # noqa: BLE001
        return None
    host = urlparse(url if "//" in url else "https://" + url).hostname
    return f"https://{host}/" if host and "." in host else None


def _download(site: str) -> bytes | None:
    """Try the usual icon addresses, then whatever the home page names."""
    head = {"User-Agent": "Mozilla/5.0"}
    with httpx.Client(timeout=8, follow_redirects=True, headers=head) as c:
        def get(url: str) -> bytes | None:
            try:
                r = c.get(url)
                return r.content if r.status_code == 200 and 100 < len(r.content) < 400_000 and image_kind(r.content) else None
            except httpx.HTTPError:
                return None

        found = get(urljoin(site, "apple-touch-icon.png"))
        if found:
            return found
        try:
            html = c.get(site).text[:200_000]
        except httpx.HTTPError:
            html = ""
        links = re.findall(r"<link[^>]+rel=[\"'][^\"']*icon[^\"']*[\"'][^>]*>", html, re.I)
        links.sort(key=lambda t: "apple" not in t.lower())  # the large touch icon first
        for tag in links[:5]:
            m = re.search(r"href=[\"']([^\"']+)[\"']", tag, re.I)
            url = urljoin(site, m.group(1)) if m else ""
            if url.startswith("http") and (found := get(url)):
                return found
        return get(urljoin(site, "favicon.ico"))


def fetch(symbol: str):
    """Path of the logo for a Yahoo symbol, or None."""
    name = symbol.split(".")[0]
    FOLDER.mkdir(parents=True, exist_ok=True)
    with _locks.setdefault(name, threading.Lock()):
        hit = _cached(name)
        if hit:
            return hit
        none = FOLDER / f"{name}.none"
        if none.exists() and time.time() - none.stat().st_mtime < RETRY_AFTER:
            return None
        site = _website(symbol)
        data = _download(site) if site else None
        if not data:
            none.write_text("no logo found")
            return None
        path = FOLDER / f"{name}.{image_kind(data)}"
        path.write_bytes(data)
        return path


@router.get("/{symbol}")
def logo(symbol: str):
    symbol = symbol.upper()
    if not re.fullmatch(r"[A-Z0-9&-]{1,25}\.(NS|BO)", symbol):
        raise HTTPException(404, "No logo")
    path = fetch(symbol)
    if not path:
        raise HTTPException(404, "No logo")
    return FileResponse(path, media_type=TYPES[path.suffix[1:]], headers={"Cache-Control": "max-age=86400"})
