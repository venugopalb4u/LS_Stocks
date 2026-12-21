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
import time
from collections import defaultdict

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .config import DATA_DIR, config
from .db import User, adopt_legacy, engine, ensure_lists

TOKEN_DAYS = 30
MIN_PASSWORD = 8
# Without a token: the health check, sign-in itself, and "is sign-in needed / is there an account yet"
PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/signup", "/api/auth/status"}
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


def profile_of(u: User) -> dict:
    return {"username": u.username, "first_name": u.first_name, "last_name": u.last_name, "mobile": u.mobile,
            "email": u.email, "member_since": u.created_at.date().isoformat() if u.created_at else ""}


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
        s.add(User(username=username, password_hash=hash_password(password), **(profile or {})))
        if first:
            # everything made before accounts existed (portfolio, watchlists, alerts) becomes the first account's
            adopt_legacy(s, username)
        s.commit()
    ensure_lists(username)  # its own watchlists, unless it just took over the old ones


def set_password(username: str, password: str) -> None:
    check_new_password(password)
    with Session(engine) as s:
        u = s.query(User).filter_by(username=username).first()
        if not u:
            raise ValueError("No such user")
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


# ---------- sign-up ----------
def signup_open() -> bool:
    """Open for the very first account; after that only while a SIGNUP_CODE is set."""
    return not has_users() or bool(config.signup_code)


def signup(username: str, password: str, code: str, ip: str, first_name: str = "", last_name: str = "",
           mobile: str = "", email: str = "") -> dict:
    key = f"signup|{ip}"
    if len(_recent(key)) >= MAX_FAILS:
        raise HTTPException(429, "Too many attempts. Wait 10 minutes and try again.")
    if has_users() and not config.signup_code:
        raise HTTPException(403, "Sign-up is closed. Ask the owner to add your account.")
    if config.signup_code and not hmac.compare_digest((code or "").encode(), config.signup_code.encode()):
        _fails[key].append(time.time())
        raise HTTPException(403, "Wrong sign-up code")
    try:
        create_user(username, password, clean_profile(first_name, last_name, mobile, email))
    except ValueError as e:
        _fails[key].append(time.time())
        raise HTTPException(422, str(e))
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
