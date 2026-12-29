"""Sign-in for LS Stocks: accounts in the database, scrypt password hashes, signed tokens.

Standard library only. Everything under /api and both WebSockets need a valid token, except the few public
routes below. Turn it off for local work with AUTH_REQUIRED=false in backend/.env.
"""
import base64
import hashlib
import hmac
import json
import re
import secrets
import math
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .config import DATA_DIR, config
from .db import User, adopt_legacy, engine, ensure_lists

TOKEN_DAYS = 30
MIN_PASSWORD = 8
# Without a token: the health check, sign-in itself, and "is sign-in needed / is there an account yet"
PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/signup", "/api/auth/status", "/api/pay/webhook", "/api/auth/plans",
          "/api/auth/forgot/hint", "/api/auth/forgot/send", "/api/auth/forgot/reset"}
# Callbacks from a broker's website (no token can be attached). They only work after a signed-in user started that login.
PUBLIC_PREFIX_SUFFIX = ("/api/brokers/", "/callback")
# <img> tags and plain links cannot send a header, so these GET paths also accept ?token=
QUERY_TOKEN_PATHS = ("/api/logo/",)
QUERY_TOKEN_SUFFIX = ("/api/brokers/", "/login")


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _secret() -> bytes:
    if config.auth_secret:
        return config.auth_secret.encode()
    f = DATA_DIR / "auth_secret.txt"
    if not f.exists():
        f.write_text(secrets.token_hex(32))
    return f.read_text().strip().encode()


# ---------- passwords ----------
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${h.hex()}"


def check_password(password: str, stored: str) -> bool:
    try:
        _, salt, h = stored.split("$")
        got = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(got.hex(), h)
    except Exception:  # noqa: BLE001
        return False


def clean_username(name: str) -> str:
    name = (name or "").strip().lower()
    if not re.fullmatch(r"[a-z0-9._@-]{3,40}", name):
        raise ValueError("Username: 3 to 40 letters, digits or . _ - @")
    return name


def check_new_password(password: str) -> None:
    if len(password or "") < MIN_PASSWORD:
        raise ValueError(f"Password must be at least {MIN_PASSWORD} characters")


def clean_profile(first_name: str, last_name: str, mobile: str, email: str) -> dict:
    """Validates the profile fields. Raises ValueError(message) naming the field."""
    first, last = " ".join((first_name or "").split()), " ".join((last_name or "").split())
    if not first:
        raise ValueError("Enter your first name")
    if not last:
        raise ValueError("Enter your last name")
    if len(first) > 60 or len(last) > 60:
        raise ValueError("Names can be up to 60 characters")
    phone = re.sub(r"[\s()-]", "", mobile or "")
    if not re.fullmatch(r"\+?\d{10,15}", phone):
        raise ValueError("Enter a mobile number of 10 to 15 digits, e.g. +919876543210")
    mail = (email or "").strip().lower()
    if len(mail) > 120 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", mail):
        raise ValueError("Enter a valid email address")
    return {"first_name": first, "last_name": last, "mobile": phone, "email": mail}


def _email_taken(s: Session, email: str, own: str = "") -> bool:
    return s.query(User).filter(User.email == email, User.username != own).first() is not None


# ---------- subscriptions ----------
PLANS = {"free": ("Free", None), "trial": ("Basic trial", 3), "1m": ("1 month", 30), "3m": ("3 months", 90), "6m": ("6 months", 180), "ended": ("Ended", 0)}


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)  # the database keeps naive UTC


def subscription_of(u: User) -> dict:
    """Plan, expiry and how much of it is left. Admins and free accounts never expire."""
    label = PLANS.get(u.plan, (u.plan, None))[0]
    if u.role == "admin" or u.plan == "free" or not u.plan_expires:
        return {"plan": u.plan, "label": label, "permanent": True, "active": u.plan != "ended" or u.role == "admin",
                "days_left": None, "total_days": None, "expires_at": None}
    left = (u.plan_expires - _now()).total_seconds()
    total = max(1, math.ceil(((u.plan_expires - (u.plan_started or u.created_at or _now())).total_seconds()) / 86400))
    return {"plan": u.plan, "label": label, "permanent": False, "active": left > 0,
            "days_left": max(0, math.ceil(left / 86400)), "total_days": total, "expires_at": u.plan_expires.date().isoformat()}


def has_access(username: str) -> bool:
    """False once the subscription has ended. Used on every request."""
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        return bool(u) and subscription_of(u)["active"]


def is_admin(username: str) -> bool:
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        return bool(u) and u.role == "admin"


PAID_PLANS = ("1m", "3m", "6m")


def is_subscriber(username: str) -> bool:
    """A paying subscriber (a 1, 3 or 6 month plan that is running), or an admin. Trial and free accounts are not."""
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        return bool(u) and (u.role == "admin" or (u.plan in PAID_PLANS and subscription_of(u)["active"]))


def apply_plan(u: User, plan: str, extend: bool = False) -> None:
    """Starts a plan now, or (extend) adds its length to a plan that is still running."""
    if plan not in PLANS:
        raise ValueError("Unknown plan")
    u.plan_requested, u.payment_ref = "", ""  # whatever was asked for is dealt with
    days = PLANS[plan][1]
    now = _now()
    if plan == "free":
        u.plan, u.plan_started, u.plan_expires = "free", None, None
    elif plan == "ended":
        u.plan, u.plan_started, u.plan_expires = "ended", u.plan_started or now, now
    elif extend and u.plan not in ("free", "ended", "trial") and u.plan_expires and u.plan_expires > now:
        u.plan, u.plan_expires = plan, u.plan_expires + timedelta(days=days)
    else:
        u.plan, u.plan_started, u.plan_expires = plan, now, now + timedelta(days=days)


def set_plan(username: str, plan: str, extend: bool = False) -> dict:
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        apply_plan(u, plan, extend)
        s.commit()
        return profile_of(u)


def set_role(username: str, role: str) -> dict:
    if role not in ROLES:
        raise ValueError("Role must be one of: " + ", ".join(ROLES))
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        if u.role == "admin" and role != "admin" and s.query(User).filter(User.role == "admin").count() <= 1:
            raise ValueError("There must be at least one admin")
        u.role = role
        s.commit()
        return profile_of(u)


SUBSCRIBABLE = ("1m", "3m", "6m")


def plan_offer() -> dict:
    """What the subscribe screen shows: the paid plans, their prices (from .env) and how to pay."""
    from .payments import enabled, price_of
    text = {"1m": config.price_1m, "3m": config.price_3m, "6m": config.price_6m}
    # a plain number in .env shows as a rupee amount; any other text (e.g. "Rs 199 / month") is shown as typed
    show = lambda k: f"₹{price_of(k):g}" if text[k].strip().replace(".", "", 1).isdigit() else text[k]  # noqa: E731
    return {"plans": [{"id": k, "label": PLANS[k][0], "days": PLANS[k][1], "price": show(k), "payable": price_of(k) >= 1} for k in SUBSCRIBABLE],
            "contact": config.subscribe_contact, "online": enabled()}


def request_plan(username: str, plan: str, payment_ref: str = "") -> dict:
    """Records that this person wants a plan (and the payment reference they give), so the admin sees it next to their name.
    Nothing is unlocked: the admin checks the payment and starts the plan."""
    if plan not in SUBSCRIBABLE:
        raise ValueError("Choose 1, 3 or 6 months")
    payment_ref = " ".join((payment_ref or "").split())
    if not payment_ref:
        raise ValueError("Enter your payment reference (UPI transaction id or similar) so the payment can be found")
    if len(payment_ref) > 80:
        raise ValueError("Keep the payment reference to 80 characters")
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        u.plan_requested, u.payment_ref = plan, payment_ref
        s.commit()
        return profile_of(u)


ROLES = {"admin": "Admin", "user": "User"}  # add a role here and it appears in the Users page filter
MODES = {"education": "Education", "full": "Full features"}
NEAR_DAYS = 7  # "near to expire": this many days or fewer left
TABS = ("requests", "near", "active", "expired", "all")


def _in_tab(p: dict, tab: str) -> bool:
    sub = p["subscription"]
    if tab == "requests":  # asked for a plan and waiting for the admin
        return bool(p["requested_plan"])
    if tab == "near":
        return not sub["permanent"] and sub["active"] and sub["days_left"] <= NEAR_DAYS
    if tab == "active":  # a plan that is running (a trial or a paid one)
        return not sub["permanent"] and sub["active"]
    if tab == "expired":
        return not sub["active"]
    return True


def request_access(username: str) -> dict:
    """Records that this person wants full access. Nothing unlocks: the admin grants it (after any offline arrangement)."""
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        if mode_of(u) == "full" and subscription_of(u)["permanent"]:
            raise ValueError("You already have full access")
        u.plan_requested = "full"
        s.commit()
        return profile_of(u)


def dismiss_request(username: str) -> dict:
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        u.plan_requested, u.payment_ref = "", ""
        s.commit()
        return profile_of(u)


def list_users(tab: str = "all", q: str = "", page: int = 1, size: int = 20, role: str = "") -> dict:
    """Accounts for the admin's Users page: filtered by tab and by a search over name, mobile, email and username,
    newest requests first, one page at a time, with the size of every tab so the tabs can show counts."""
    with Session(engine) as s:
        rows = [profile_of(u) for u in s.query(User).order_by(User.id)]
    words = [w for w in (q or "").lower().split() if w]
    digits = re.sub(r"\D", "", q or "")

    def matches(p: dict) -> bool:
        hay = " ".join((p["first_name"], p["last_name"], p["email"], p["username"], p["mobile"], p["role"])).lower()  # the role too: "admin" finds admins
        return all(w in hay for w in words) or (len(digits) >= 3 and digits in re.sub(r"\D", "", p["mobile"]))
    if role in ROLES:
        rows = [p for p in rows if p["role"] == role]
    if words:
        rows = [p for p in rows if matches(p)]
    counts = {t: sum(1 for p in rows if _in_tab(p, t)) for t in TABS}
    rows = [p for p in rows if _in_tab(p, tab if tab in TABS else "all")]
    if tab in ("near", "expired"):
        rows.sort(key=lambda p: (p["subscription"]["days_left"] or 0, p["username"]))  # most urgent first
    else:
        rows.reverse()  # newest account first
    size = max(1, min(size, 100))
    pages = max(1, -(-len(rows) // size))
    page = max(1, min(page, pages))
    return {"users": rows[(page - 1) * size: page * size], "total": len(rows), "page": page, "pages": pages, "counts": counts}


def mode_of(u: User) -> str:
    """Admins always have everything."""
    return "full" if u.role == "admin" or u.mode != "education" else "education"


def is_education(username: str) -> bool:
    if not username:  # sign-in switched off
        return False
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        return bool(u) and mode_of(u) == "education"


def set_mode(username: str, mode: str) -> dict:
    if mode not in MODES:
        raise ValueError("Mode must be education or full")
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        u.mode = mode
        if mode == "full":  # granting full access answers any request, and reopens an account whose time had run out
            u.plan_requested, u.payment_ref = "", ""
            if not subscription_of(u)["active"]:
                apply_plan(u, "free")
        s.commit()
        return profile_of(u)


def profile_of(u: User) -> dict:
    return {"username": u.username, "first_name": u.first_name, "last_name": u.last_name, "mobile": u.mobile,
            "email": u.email, "member_since": u.created_at.date().isoformat() if u.created_at else "",
            "role": u.role, "mode": mode_of(u), "requested_plan": u.plan_requested, "payment_ref": u.payment_ref, "subscription": subscription_of(u)}


def update_profile(username: str, first_name: str, last_name: str, mobile: str, email: str) -> dict:
    p = clean_profile(first_name, last_name, mobile, email)
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        if _email_taken(s, p["email"], username):
            raise ValueError("That email address is already used by another account")
        for k, v in p.items():
            setattr(u, k, v)
        s.commit()
        return profile_of(u)


def get_profile(username: str) -> dict | None:
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        return profile_of(u) if u else None


def create_user(username: str, password: str, profile: dict | None = None) -> None:
    username = clean_username(username)
    check_new_password(password)
    with Session(engine) as s:
        if s.query(User).filter_by(username=username).first():
            raise ValueError("That username already exists")
        if profile and _email_taken(s, profile["email"]):
            raise ValueError("That email address is already used by another account")
        first = s.query(User).count() == 0
        u = User(username=username, password_hash=hash_password(password), **(profile or {}))
        if first:
            u.role = "admin"  # the first account runs the place
        else:
            apply_plan(u, config.signup_plan if config.signup_plan in PLANS else "1m")
            u.mode = "full" if config.signup_mode == "full" else "education"
        s.add(u)
        if first:
            # everything made before accounts existed (portfolio, watchlists, alerts) becomes the first account's
            adopt_legacy(s, username)
        s.commit()
    ensure_lists(username)  # its own watchlists, unless it just took over the old ones


PASSWORD_MEMORY = 3  # a new password may not repeat the current one or the one before it


def set_password(username: str, password: str) -> None:
    check_new_password(password)
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
        from .db import kv_get, kv_set
        try:
            old = json.loads(kv_get(f"pwhist:{username}") or "[]")  # the two passwords before the current one
        except ValueError:
            old = []
        if any(check_password(password, h) for h in [u.password_hash, *old]):
            raise ValueError(f"Choose a password you have not used in your last {PASSWORD_MEMORY} passwords")
        kv_set(f"pwhist:{username}", json.dumps(([u.password_hash] + old)[:PASSWORD_MEMORY - 1]))
        u.password_hash = hash_password(password)
        s.commit()


def has_users() -> bool:
    with Session(engine) as s:
        return s.query(User).count() > 0


def seed_from_env() -> None:
    """First account from ADMIN_USERNAME / ADMIN_PASSWORD in .env, only while there are no accounts."""
    if config.admin_username and config.admin_password and not has_users():
        create_user(config.admin_username, config.admin_password)


# ---------- tokens ----------
def _stamp(password_hash: str) -> str:
    # changes when the password changes, which signs every old token out
    return hashlib.sha256(password_hash.encode()).hexdigest()[:10]


def issue_token(user: User) -> str:
    body = _b64(json.dumps({"u": user.username, "v": _stamp(user.password_hash), "exp": int(time.time()) + TOKEN_DAYS * 86400}).encode())
    return f"{body}.{_b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())}"


def username_from_token(token: str | None) -> str | None:
    try:
        body, sig = (token or "").split(".")
        if not hmac.compare_digest(_b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest()), sig):
            return None
        p = json.loads(_unb64(body))
        if p["exp"] < time.time():
            return None
        with Session(engine) as s:
            u = s.query(User).filter_by(username=p["u"]).first()
            return u.username if u and _stamp(u.password_hash) == p["v"] else None
    except Exception:  # noqa: BLE001
        return None


# ---------- slowing down password guessing ----------
_fails: dict[str, list[float]] = defaultdict(list)
MAX_FAILS, WINDOW = 5, 600


def _recent(key: str) -> list[float]:
    now = time.time()
    _fails[key] = [t for t in _fails[key] if now - t < WINDOW]
    return _fails[key]


def login(username: str, password: str, ip: str) -> dict:
    key = f"{ip}|{(username or '').strip().lower()}"
    if len(_recent(key)) >= MAX_FAILS:
        raise HTTPException(429, "Too many wrong attempts. Wait 10 minutes and try again.")
    with Session(engine) as s:
        u = s.query(User).filter_by(username=(username or "").strip().lower()).first()
        if u:
            ok = check_password(password or "", u.password_hash)
        else:
            hash_password("x")  # same work as a real check, so the time does not reveal which usernames exist
            ok = False
        if not (u and ok):
            _fails[key].append(time.time())
            raise HTTPException(401, "Wrong username or password")
        _fails.pop(key, None)
        return {"token": issue_token(u), "username": u.username}


# ---------- forgotten password ----------
# Passwords are stored as one-way hashes, so the old one can never be sent. Instead: the person confirms the email on the account,
# gets a 6-digit code by email (valid 15 minutes, 5 tries), and chooses a new password with it.
RESET_MINUTES, RESET_TRIES, RESET_SENDS_PER_HOUR = 15, 5, 3


def mask_email(email: str) -> str:
    """ve*****@gmail.com: the first two letters and the domain, never the whole address."""
    local, _, domain = (email or "").partition("@")
    return f"{local[:2]}{'*' * max(3, len(local) - 2)}@{domain}"


def _reset_hash(username: str, code: str) -> str:
    return hmac.new(_secret(), f"reset|{username}|{code}".encode(), hashlib.sha256).hexdigest()


def _throttle(key: str, limit: int, window: float = WINDOW) -> None:
    now = time.time()
    _fails[key] = [t for t in _fails[key] if now - t < window]
    if len(_fails[key]) >= limit:
        raise HTTPException(429, "Too many attempts. Wait a while and try again.")
    _fails[key].append(now)


def forgot_hint(username: str, ip: str) -> dict:
    """Step 1: which email is on this account (masked)."""
    _throttle(f"fhint|{ip}", 10)
    with Session(engine) as s:
        u = s.query(User).filter_by(username=(username or "").strip().lower()).first()
        if not u:
            raise HTTPException(404, "No account with that username")
        if not u.email:
            raise HTTPException(422, "This account has no email address. Ask the owner to reset your password.")
        return {"hint": mask_email(u.email)}


def forgot_send(username: str, email: str, ip: str) -> dict:
    """Step 2: the full email must match the one on the account; then the code is emailed."""
    from . import alerts  # the mail sender lives with the alerts; imported here so auth stays importable on its own
    name = (username or "").strip().lower()
    _throttle(f"fsend|{ip}", 10)
    with Session(engine) as s:
        u = s.query(User).filter_by(username=name).first()
        if not u or not u.email:
            raise HTTPException(404, "No account with that username")
        if (email or "").strip().lower() != u.email.lower():
            _throttle(f"fwrong|{name}", RESET_TRIES, 3600)
            raise HTTPException(422, "That email does not match this account")
        to = u.email
    _throttle(f"fsent|{name}", RESET_SENDS_PER_HOUR, 3600)
    code = f"{secrets.randbelow(1_000_000):06d}"
    from .db import kv_set
    kv_set(f"reset:{name}", json.dumps({"h": _reset_hash(name, code), "exp": time.time() + RESET_MINUTES * 60, "tries": 0}))
    body = (f"Your LS Stocks password reset code is {code}\n\n"
            f"Enter it on the sign-in page within {RESET_MINUTES} minutes, then choose a new password.\n"
            "If you did not ask for this, ignore this email: your password has not changed.")
    try:
        alerts.send_email(to, "LS Stocks password reset code", body)
    except RuntimeError:
        raise HTTPException(503, "Email is not set up on this server. Ask the owner.")
    except Exception:  # noqa: BLE001  (network, SMTP login...)
        raise HTTPException(502, "The email could not be sent. Try again in a minute.")
    return {"sent": True, "to": mask_email(to), "minutes": RESET_MINUTES}


def forgot_reset(username: str, code: str, new_password: str, ip: str) -> dict:
    """Step 3: the code plus a new password."""
    from .db import kv_get, kv_set
    name = (username or "").strip().lower()
    _throttle(f"freset|{ip}", 15)
    try:
        saved = json.loads(kv_get(f"reset:{name}") or "null")
    except ValueError:
        saved = None
    if not saved or time.time() > saved["exp"]:
        raise HTTPException(422, "The code has expired. Ask for a new one.")
    if saved["tries"] >= RESET_TRIES:
        raise HTTPException(429, "Too many wrong codes. Ask for a new one.")
    if not hmac.compare_digest(_reset_hash(name, (code or "").strip()), saved["h"]):
        saved["tries"] += 1
        kv_set(f"reset:{name}", json.dumps(saved))
        raise HTTPException(422, "Wrong code")
    try:
        set_password(name, new_password)
    except ValueError as e:
        raise HTTPException(422, str(e))
    kv_set(f"reset:{name}", "null")  # a code works once
    _fails.pop(f"fsent|{name}", None)
    _send_reset_confirmation(name)
    return {"ok": True}


def _site_link() -> str:
    """The public address of the website: WEB_URL, or the first https site allowed in CORS_ORIGINS."""
    url = config.web_url.rstrip("/")
    if "localhost" in url or "127.0.0.1" in url:
        for o in (config.cors_origins or "").split(","):
            if o.strip().startswith("https://"):
                return o.strip().rstrip("/")
    return url


def _send_reset_confirmation(name: str) -> None:
    """Tell the user by email that the password was changed. Never fails the reset itself."""
    from . import alerts
    try:
        with Session(engine) as s:
            u = s.query(User).filter_by(username=name).first()
            to = u.email if u else ""
        if not to:
            return
        body = ("Hello,\n\n"
                "Your LS Stocks password was reset successfully.\n"
                "Please sign in again with your new password:\n\n"
                f"{_site_link()}\n\n"
                "If you did not make this change, reply to this email or contact the owner right away.\n\n"
                "LS Stocks · Venustechnosoft")
        alerts.send_email(to, "Your LS Stocks password was reset", body)
    except Exception:  # noqa: BLE001  (the password is already changed; a mail problem must not undo that)
        pass


# ---------- sign-up ----------
def signup_open() -> bool:
    """Open for the very first account; after that only while a SIGNUP_CODE is set."""
    return not has_users() or config.signup_open


def signup(username: str, password: str, code: str, ip: str, first_name: str = "", last_name: str = "",
           mobile: str = "", email: str = "") -> dict:
    key = f"signup|{ip}"
    if len(_recent(key)) >= MAX_FAILS or len(_recent(f"signupok|{ip}")) >= MAX_FAILS:
        raise HTTPException(429, "Too many attempts. Wait 10 minutes and try again.")
    if has_users() and not config.signup_open:
        raise HTTPException(403, "Sign-up is closed. Ask the owner to add your account.")
    if config.signup_code and not hmac.compare_digest((code or "").encode(), config.signup_code.encode()):
        _fails[key].append(time.time())
        raise HTTPException(403, "Wrong sign-up code")
    try:
        create_user(username, password, clean_profile(first_name, last_name, mobile, email))
    except ValueError as e:
        _fails[key].append(time.time())
        raise HTTPException(422, str(e))
    _fails[f"signupok|{ip}"].append(time.time())
    with Session(engine) as s:
        u = s.query(User).filter_by(username=clean_username(username)).one()
        return {"token": issue_token(u), "username": u.username}


# ---------- which requests need a token ----------
def is_public(path: str, method: str) -> bool:
    if method == "OPTIONS" or not path.startswith("/api"):
        return True  # CORS preflight, and anything that is not the API (the built website, if served from here)
    if path in PUBLIC:
        return True
    a, b = PUBLIC_PREFIX_SUFFIX
    return path.startswith(a) and path.endswith(b)


def accepts_query_token(path: str, method: str) -> bool:
    if method != "GET":
        return False
    if any(path.startswith(p) for p in QUERY_TOKEN_PATHS):
        return True
    a, b = QUERY_TOKEN_SUFFIX
    return path.startswith(a) and path.endswith(b)
