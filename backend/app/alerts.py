"""Alert engine: detects new opportunities, delivers them (in-app, email, WhatsApp), and runs the scheduler.

An alert fires when a profile's signal *changes* to BUY or SELL (not every scan), when results are
close, and as a morning digest. In-app alerts are always stored; email and WhatsApp are optional and
held back during quiet hours, then sent together.
"""
import asyncio
import json
import logging
import re
import smtplib
import time
from datetime import datetime
from email.message import EmailMessage

import httpx
from sqlalchemy.orm import Session

from . import events as events_mod
from . import market
from .analysis import analyze
from .config import config
from .config import config as _config
from .db import Alert, engine, kv_get, kv_set, list_owners, ukey, user_symbols

log = logging.getLogger("alerts")
IST = market.IST

DEFAULTS = {
    "channels": {"email": False, "whatsapp": False},
    "email_to": "",
    "whatsapp_to": "",
    "profiles": {"swing": True, "long_term": True},
    "min_confidence": 40,
    "earnings_days": 3,
    "quiet": {"enabled": True, "start": "21:00", "end": "07:30"},
    "digest": {"enabled": True, "time": "08:00"},
    "scan_minutes": 15,
}
_HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ------------------------------------------------------------------ settings
def _merge(base: dict, over: dict) -> dict:
    out = dict(base)
    for k, v in over.items():
        out[k] = _merge(base[k], v) if isinstance(base.get(k), dict) and isinstance(v, dict) else v
    return out


def load_settings(user: str = "") -> dict:
    """One account's alert settings ('' = sign-in switched off)."""
    raw = kv_get(ukey(user, "settings"))
    return _merge(DEFAULTS, json.loads(raw)) if raw else json.loads(json.dumps(DEFAULTS))


def validate_settings(data: dict) -> tuple[dict, dict]:
    """Returns (clean settings, {field: message}). Field names match the form inputs."""
    s = _merge(DEFAULTS, data)
    err: dict[str, str] = {}
    s["email_to"] = str(s["email_to"]).strip()
    s["whatsapp_to"] = re.sub(r"[\s+\-()]", "", str(s["whatsapp_to"]))
    if s["email_to"] and not _EMAIL.match(s["email_to"]):
        err["email_to"] = "Enter a valid email address"
    if s["channels"]["email"] and not s["email_to"]:
        err["email_to"] = "Enter the email address to send alerts to"
    if s["whatsapp_to"] and not re.fullmatch(r"\d{10,15}", s["whatsapp_to"]):
        err["whatsapp_to"] = "Use the full number with country code, digits only, e.g. 919876543210"
    if s["channels"]["whatsapp"] and not s["whatsapp_to"]:
        err["whatsapp_to"] = "Enter the WhatsApp number to send alerts to"
    for k in ("min_confidence", "earnings_days", "scan_minutes"):
        try:
            s[k] = int(s[k])
        except (TypeError, ValueError):
            err[k] = "Enter a whole number"
    if "min_confidence" not in err and not 0 <= s["min_confidence"] <= 100:
        err["min_confidence"] = "Must be between 0 and 100"
    if "earnings_days" not in err and not 0 <= s["earnings_days"] <= 14:
        err["earnings_days"] = "Must be between 0 and 14"
    if "scan_minutes" not in err and not 5 <= s["scan_minutes"] <= 240:
        err["scan_minutes"] = "Must be between 5 and 240 minutes"
    for field, val in (("quiet_start", s["quiet"]["start"]), ("quiet_end", s["quiet"]["end"]),
                       ("digest_time", s["digest"]["time"])):
        if not _HHMM.match(str(val)):
            err[field] = "Use 24-hour time, e.g. 07:30"
    return s, err


def save_settings(s: dict, user: str = "") -> None:
    kv_set(ukey(user, "settings"), json.dumps(s))


def in_quiet_hours(s: dict, now: datetime | None = None) -> bool:
    q = s["quiet"]
    if not q["enabled"]:
        return False
    t = (now or datetime.now(IST)).astimezone(IST).strftime("%H:%M")
    a, b = q["start"], q["end"]
    return (a <= t < b) if a <= b else (t >= a or t < b)


# ------------------------------------------------------------------ channels
def send_email(to: str, subject: str, body: str) -> None:
    if not (config.smtp_host and config.smtp_user and config.smtp_password):
        raise RuntimeError("Email is not set up: add SMTP_HOST, SMTP_USER and SMTP_PASSWORD to backend/.env")
    msg = EmailMessage()
    msg["Subject"], msg["To"] = subject, to
    msg["From"] = config.smtp_from or config.smtp_user
    msg.set_content(body)
    if config.smtp_port == 465:
        with smtplib.SMTP_SSL(config.smtp_host, 465, timeout=20) as srv:
            srv.login(config.smtp_user, config.smtp_password)
            srv.send_message(msg)
    else:
        with smtplib.SMTP(config.smtp_host, config.smtp_port, timeout=20) as srv:
            srv.starttls()
            srv.login(config.smtp_user, config.smtp_password)
            srv.send_message(msg)


def send_whatsapp(to: str, text: str) -> None:
    if not (config.whatsapp_token and config.whatsapp_phone_id):
        raise RuntimeError("WhatsApp is not set up: add WHATSAPP_TOKEN and WHATSAPP_PHONE_ID to backend/.env")
    flat = re.sub(r"\s*\n+\s*", " | ", text.strip())[:1000]  # template parameters cannot contain newlines
    if config.whatsapp_template:
        payload = {"messaging_product": "whatsapp", "to": to, "type": "template", "template": {
            "name": config.whatsapp_template, "language": {"code": config.whatsapp_template_lang},
            "components": [{"type": "body", "parameters": [{"type": "text", "text": flat}]}]}}
    else:  # free text only reaches numbers that messaged you in the last 24 hours
        payload = {"messaging_product": "whatsapp", "to": to, "type": "text", "text": {"body": text[:4000]}}
    r = httpx.post(f"https://graph.facebook.com/v21.0/{config.whatsapp_phone_id}/messages", json=payload,
                   headers={"Authorization": f"Bearer {config.whatsapp_token}"}, timeout=20)
    if r.status_code >= 300:
        try:
            detail = r.json()["error"]["message"]
        except Exception:  # noqa: BLE001
            detail = r.text[:200]
        raise RuntimeError(f"WhatsApp rejected the message: {detail}")


def _deliver_external(channel: str, s: dict, title: str, body: str) -> None:
    if channel == "email":
        send_email(s["email_to"], title, body)
    else:
        send_whatsapp(s["whatsapp_to"], f"{title}\n{body}")


# ------------------------------------------------------------------ live push to the browser
_listeners: dict[asyncio.Queue, str] = {}  # queue -> the account it belongs to
_loop: asyncio.AbstractEventLoop | None = None


def _push(alert_dict: dict, user: str = "") -> None:
    if _loop is None:
        return
    for q, owner in list(_listeners.items()):
        if owner == user:  # an alert reaches only the account it is for
            _loop.call_soon_threadsafe(q.put_nowait, alert_dict)


def to_dict(a: Alert) -> dict:
    return {"id": a.id, "created_at": a.created_at.isoformat() + "Z", "symbol": a.symbol, "kind": a.kind,
            "profile": a.profile, "action": a.action, "title": a.title, "body": a.body,
            "delivery": json.loads(a.delivery or "{}"), "is_read": a.is_read}


SIGNAL_KINDS = ("signal", "digest")  # alerts that say what to buy or sell: never for education accounts


def _education(user: str) -> bool:
    from .auth import is_education
    return is_education(user)


# ------------------------------------------------------------------ creating alerts
def create_alert(kind: str, title: str, body: str, *, symbol="", profile="", action="", dedupe="",
                 settings: dict | None = None, force_channels: tuple = (), user: str = "") -> dict | None:
    """Stores the alert for one account, then delivers it. Returns None when that account already has an identical one."""
    if kind in SIGNAL_KINDS and _education(user):
        return None
    s = settings or load_settings(user)
    with Session(engine) as db:
        if dedupe and db.query(Alert).filter(Alert.dedupe_key == dedupe, Alert.user == user).first():
            return None
        a = Alert(kind=kind, title=title, body=body, symbol=symbol, profile=profile, action=action,
                  dedupe_key=dedupe, user=user)
        db.add(a)
        db.commit()
        db.refresh(a)
        delivery = {}
        quiet = in_quiet_hours(s)
        for ch in ("email", "whatsapp"):
            if not (s["channels"][ch] or ch in force_channels):
                continue
            if quiet and ch not in force_channels:
                delivery[ch] = "queued"
                continue
            try:
                _deliver_external(ch, s, title, body)
                delivery[ch] = "sent"
            except Exception as e:  # noqa: BLE001 - record the reason, never lose the in-app alert
                delivery[ch] = f"error: {e}"[:200]
                log.warning("alert delivery via %s failed: %s", ch, e)
        a.delivery = json.dumps(delivery)
        db.commit()
        d = to_dict(a)
    _push(d, user)
    return d


def flush_queued(s: dict, user: str = "") -> int:
    """Sends everything held back during quiet hours as one message per channel."""
    if in_quiet_hours(s):
        return 0
    n = 0
    with Session(engine) as db:
        pending = [a for a in db.query(Alert).filter(Alert.user == user).order_by(Alert.id).all() if '"queued"' in (a.delivery or "")]
        if _education(user):
            pending = [a for a in pending if a.kind not in SIGNAL_KINDS]
        for ch in ("email", "whatsapp"):
            mine = [a for a in pending if json.loads(a.delivery).get(ch) == "queued"]
            if not mine:
                continue
            title = f"LS Stocks: {len(mine)} alert(s) from overnight" if len(mine) > 1 else mine[0].title
            body = "\n\n".join(f"{a.title}\n{a.body}" for a in mine) if len(mine) > 1 else mine[0].body
            try:
                _deliver_external(ch, s, title, body)
                result = "sent"
            except Exception as e:  # noqa: BLE001
                result = f"error: {e}"[:200]
            for a in mine:
                d = json.loads(a.delivery)
                d[ch] = result
                a.delivery = json.dumps(d)
            n += len(mine)
        db.commit()
    return n


# ------------------------------------------------------------------ message building
def _short(sym: str) -> str:
    return sym.replace(".NS", "").replace(".BO", "")


def _reasons(sig: dict, n: int = 3) -> list[str]:
    sign = 1 if sig["action"] == "BUY" else -1
    good = [f for f in sig["factors"] if f["score"] * sign >= 0.3]
    good.sort(key=lambda f: -f["weight"] * abs(f["score"]))
    return [f["text"] for f in good[:n]]


def signal_message(a: dict, profile: str) -> tuple[str, str]:
    sig = a[profile]
    name = _short(a["symbol"])
    lv = sig["levels"] or {}
    if profile == "swing":
        title = f"{name}: swing {sig['action']} ({sig['score']:+.2f}, {sig['confidence']}% agree)"
        lines = [f"Entry {lv.get('entry')}, stop {lv.get('stop')}, target {lv.get('target')} (R:R {lv.get('rr')})."]
    else:
        title = f"{name}: long-term {sig.get('label', sig['action'])} ({sig['score']:+.2f})"
        zone = lv.get("accumulate_zone")
        lines = [f"Price {lv.get('entry')}; accumulate zone {zone[0]} to {zone[1]}; invalidation {lv.get('invalidation')}."
                 if zone else ""]
    lines += ["Why: " + "; ".join(_reasons(sig))] if _reasons(sig) else []
    lines += [f"Warning: {w}" for w in sig["warnings"]]
    lines.append("Decision support only, not financial advice.")
    return title, "\n".join(x for x in lines if x)


# ------------------------------------------------------------------ scan
def scan_symbol(symbol: str, s: dict, user: str = "") -> list[dict]:
    created = []
    a = analyze(symbol)
    today = datetime.now(IST).date().isoformat()
    for profile in ("swing", "long_term"):
        if not s["profiles"].get(profile):
            continue
        sig = a[profile]
        state_key = ukey(user, f"state:{symbol}:{profile}")
        prev = kv_get(state_key)
        kv_set(state_key, sig["action"])
        if sig["action"] in ("BUY", "SELL") and sig["action"] != prev and sig["confidence"] >= s["min_confidence"]:
            title, body = signal_message(a, profile)
            r = create_alert("signal", title, body, symbol=symbol, profile=profile, action=sig["action"],
                             dedupe=f"signal:{symbol}:{profile}:{sig['action']}:{today}", settings=s, user=user)
            if r:
                created.append(r)
    days = events_mod.days_to_earnings(a["events"])
    if days is not None and 0 <= days <= s["earnings_days"]:
        ev = next(e for e in a["events"] if e["type"] == "earnings" and e["days_until"] == days)
        when = "today" if days == 0 else f"in {days} day(s)"
        r = create_alert("earnings", f"{_short(symbol)}: results {when}",
                         f"{ev['title']} on {ev['date']}. Expect a gap either way; swing signals are held at WATCH close to results.",
                         symbol=symbol, dedupe=f"earnings:{symbol}:{ev['date']}", settings=s, user=user)
        if r:
            created.append(r)
    return created


def scan_user(user: str) -> list[dict]:
    """Looks at one account's watchlist stocks, with that account's settings, and alerts only that account."""
    s = load_settings(user)
    with Session(engine) as db:
        symbols = user_symbols(db, user)
    out = []
    for sym in symbols:
        try:
            out += scan_symbol(sym, s, user)
        except Exception as e:  # noqa: BLE001 - one bad symbol must not stop the scan
            log.warning("scan failed for %s: %s", sym, e)
    kv_set("last_scan", datetime.now(IST).isoformat())
    return out


def active_users() -> list[str]:
    """Accounts that have watchlists. The shared '' lists count only while sign-in is switched off."""
    with Session(engine) as db:
        return [u for u in list_owners(db) if u or not _config.auth_required]


def scan_all(user: str | None = None) -> list[dict]:
    """One account's scan, or every account's when no account is given."""
    out = []
    for u in ([user] if user is not None else active_users()):
        out += scan_user(u)
    return out


def build_digest(user: str = "") -> tuple[str, str]:
    with Session(engine) as db:
        symbols = user_symbols(db, user)
    rows = []
    for sym in symbols:
        try:
            rows.append(analyze(sym))
        except Exception:  # noqa: BLE001
            continue
    rows.sort(key=lambda a: -abs(a["swing"]["score"]))
    lines = []
    picks = [a for a in rows if a["swing"]["action"] in ("BUY", "SELL")]
    lines.append("Swing opportunities:" if picks else "No swing BUY/SELL signals today.")
    for a in picks:
        lv = a["swing"]["levels"]
        lines.append(f"- {_short(a['symbol'])}: {a['swing']['action']} ({a['swing']['score']:+.2f}), entry {lv['entry']}, "
                     f"stop {lv['stop']}, target {lv['target']}")
    acc = [a for a in rows if a["long_term"]["action"] == "BUY"]
    if acc:
        lines.append("Long-term accumulate: " + ", ".join(_short(a["symbol"]) for a in acc))
    lines.append("Watching: " + ", ".join(f"{_short(a['symbol'])} {a['swing']['score']:+.2f}"
                                          for a in rows if a not in picks))
    ev = [(e["days_until"], _short(a["symbol"]), e["title"]) for a in rows for e in a["events"]
          if 0 <= e["days_until"] <= 7]
    if ev:
        lines.append("Events this week: " + "; ".join(f"{n} {t} (in {d}d)" for d, n, t in sorted(ev)))
    lines.append("Decision support only, not financial advice.")
    return f"LS Stocks morning digest, {datetime.now(IST):%d %b}", "\n".join(lines)


def send_digest(user: str = "") -> dict | None:
    title, body = build_digest(user)
    return create_alert("digest", title, body, dedupe=f"digest:{datetime.now(IST).date().isoformat()}", user=user)


# ------------------------------------------------------------------ scheduler
async def scheduler() -> None:
    loop = asyncio.get_running_loop()
    await asyncio.sleep(15)
    last_scan: dict[str, float] = {}  # per account, so each keeps its own scan interval
    while True:
        try:
            now = datetime.now(IST)
            weekday = now.weekday() < 5
            users = await loop.run_in_executor(None, active_users)
            from . import pricealerts
            await loop.run_in_executor(None, pricealerts.tick, users, 55.0)  # price reminders, any hour
            for user in users:
                try:
                    s = await loop.run_in_executor(None, load_settings, user)
                    if (weekday and "09:00" <= now.strftime("%H:%M") <= "16:00"
                            and time.time() - last_scan.get(user, 0.0) >= s["scan_minutes"] * 60):
                        last_scan[user] = time.time()
                        await loop.run_in_executor(None, scan_user, user)
                    digest_key = ukey(user, "last_digest")
                    if (s["digest"]["enabled"] and weekday and now.strftime("%H:%M") >= s["digest"]["time"]
                            and kv_get(digest_key) != now.date().isoformat()):
                        kv_set(digest_key, now.date().isoformat())
                        await loop.run_in_executor(None, send_digest, user)
                    await loop.run_in_executor(None, flush_queued, s, user)
                except Exception:  # noqa: BLE001 - one account's problem must not stop the others
                    log.exception("scheduler tick failed for %r", user)
        except Exception:  # noqa: BLE001
            log.exception("scheduler tick failed")
        await asyncio.sleep(60)


def attach_loop(loop: asyncio.AbstractEventLoop) -> None:
    global _loop
    _loop = loop


def listen(user: str = "") -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue()
    _listeners[q] = user
    return q


def unlisten(q: asyncio.Queue) -> None:
    _listeners.pop(q, None)
