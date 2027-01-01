"""Each subscriber's own broker login. Their Upstox token is kept encrypted in the database and used, for their requests only,
in place of the shared admin feed; without one the shared feed (then Yahoo) serves them exactly as before."""
from __future__ import annotations

import base64
import hashlib
import secrets
import threading
import time
from datetime import datetime, timezone

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.orm import Session

from .db import BrokerConnection, engine

BROKER = "upstox"
_memo: dict[str, tuple[float, str | None]] = {}  # user -> (checked at, token or None): spares a database read on every request
_states: dict[str, tuple[str, float]] = {}  # login nonce -> (user, valid until)
_lock = threading.Lock()


def _fernet() -> Fernet:
    from .auth import _secret
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(b"broker-token:" + _secret()).digest()))


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def start_login(user: str) -> str:
    """A one-time value that travels through the broker's login page and comes back with the code, tying it to this user."""
    nonce = secrets.token_urlsafe(24)
    with _lock:
        for k in [k for k, v in _states.items() if v[1] < time.time()]:
            del _states[k]
        _states[nonce] = (user, time.time() + 600)
    return nonce


def finish_login(nonce: str | None) -> str | None:
    """The user this login was started by (once only), or None."""
    with _lock:
        hit = _states.pop(nonce or "", None)
    return hit[0] if hit and hit[1] >= time.time() else None


def save(user: str, token: str, broker_user: str, expires_at: datetime) -> None:
    exp = expires_at.astimezone(timezone.utc).replace(tzinfo=None)
    enc = _fernet().encrypt(token.encode()).decode()
    with Session(engine) as s:
        row = s.get(BrokerConnection, (user, BROKER))
        if row:
            row.token_enc, row.broker_user, row.connected_at, row.expires_at = enc, broker_user, _now(), exp
        else:
            s.add(BrokerConnection(user=user, broker=BROKER, token_enc=enc, broker_user=broker_user, connected_at=_now(), expires_at=exp))
        s.commit()
    _memo.pop(user, None)


def token_for(user: str) -> str | None:
    """The user's live token, or None (not connected, or it has expired: Upstox tokens end at 03:30 IST daily)."""
    if not user:
        return None
    hit = _memo.get(user)
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    tok = None
    with Session(engine) as s:
        row = s.get(BrokerConnection, (user, BROKER))
        if row and row.expires_at > _now():
            try:
                tok = _fernet().decrypt(row.token_enc.encode()).decode()
            except InvalidToken:
                tok = None
    _memo[user] = (time.time(), tok)
    return tok


def info(user: str) -> dict:
    with Session(engine) as s:
        row = s.get(BrokerConnection, (user, BROKER)) if user else None
        if not row:
            return {"connected": False, "expired": False, "user": "", "connected_at": None, "expires_at": None}
        live = row.expires_at > _now()
        return {"connected": live, "expired": not live, "user": row.broker_user, "connected_at": row.connected_at.isoformat() + "Z", "expires_at": row.expires_at.isoformat() + "Z"}


def disconnect(user: str) -> None:
    with Session(engine) as s:
        s.query(BrokerConnection).filter_by(user=user, broker=BROKER).delete()
        s.commit()
    _memo.pop(user, None)


def expire(user: str) -> None:
    """The broker refused the token: forget it (the user sees 'Reconnect')."""
    with Session(engine) as s:
        row = s.get(BrokerConnection, (user, BROKER))
        if row:
            row.expires_at = _now()
            s.commit()
    _memo.pop(user, None)


def all_connections() -> list[dict]:
    with Session(engine) as s:
        return [{"user": r.user, "broker": r.broker, "broker_user": r.broker_user, "connected_at": r.connected_at.isoformat() + "Z",
                 "expires_at": r.expires_at.isoformat() + "Z", "live": r.expires_at > _now()}
                for r in s.query(BrokerConnection).order_by(BrokerConnection.connected_at.desc())]
