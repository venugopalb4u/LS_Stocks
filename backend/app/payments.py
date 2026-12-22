"""Razorpay payments for subscriptions.

Flow: the browser asks /api/pay/order for a plan -> we create a Razorpay order for the price in .env (the amount never comes
from the browser) -> the browser opens Razorpay Checkout -> on success it sends the three values Razorpay returns to
/api/pay/verify, where the signature is checked with the key secret and the plan is started. Razorpay's webhook
(/api/pay/webhook) does the same when the browser was closed after paying; whichever arrives first activates, the second changes nothing.
"""
import hashlib
import hmac
import json
import logging
import re
import time
from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import DateTime, Integer, String
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import auth
from .config import config
from .db import Base, User, engine

log = logging.getLogger("payments")
router = APIRouter()
API = "https://api.razorpay.com/v1"


class Payment(Base):
    """One attempt to buy a plan. 'paid' means the signature was verified and the plan was started."""
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user: Mapped[str] = mapped_column(String(40), index=True)
    plan: Mapped[str] = mapped_column(String(10))
    amount: Mapped[int] = mapped_column(Integer)  # paise
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    order_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    payment_id: Mapped[str] = mapped_column(String(40), default="")
    status: Mapped[str] = mapped_column(String(10), default="created")  # created | paid
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


def enabled() -> bool:
    return bool(config.razorpay_key_id and config.razorpay_key_secret)


def rupees(text: str) -> float:
    """'199', 'Rs 199' or '₹1,499.50' -> 199.0 / 1499.5. Empty or no digits -> 0."""
    try:
        return float(re.sub(r"[^\d.]", "", text or "") or 0)
    except ValueError:
        return 0.0


def price_of(plan: str) -> float:
    return rupees({"1m": config.price_1m, "3m": config.price_3m, "6m": config.price_6m}.get(plan, ""))


def _rz(method: str, path: str, **kw) -> dict:
    """A call to Razorpay with the account's key. Raises HTTPException(502) with a plain message when it fails."""
    try:
        r = httpx.request(method, API + path, auth=(config.razorpay_key_id, config.razorpay_key_secret), timeout=20, **kw)
    except httpx.HTTPError as e:
        log.warning("razorpay %s %s failed: %s", method, path, e)
        raise HTTPException(502, "Could not reach the payment service. Try again in a moment.")
    if r.status_code >= 300:
        try:
            msg = r.json()["error"]["description"]
        except Exception:  # noqa: BLE001
            msg = r.text[:150]
        log.warning("razorpay %s %s -> %s %s", method, path, r.status_code, msg)
        raise HTTPException(502, f"The payment service refused the request: {msg}")
    return r.json()


def signature_ok(order_id: str, payment_id: str, signature: str) -> bool:
    good = hmac.new(config.razorpay_key_secret.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(good, signature or "")


def activate(order_id: str, payment_id: str) -> dict | None:
    """Marks the order paid and starts the plan, once. Returns the account's profile, or None for an unknown order."""
    with Session(engine) as s:
        p = s.query(Payment).filter_by(order_id=order_id).first()
        if not p:
            return None
        u = s.query(User).filter_by(username=p.user).first()
        if p.status != "paid" and u:
            auth.apply_plan(u, p.plan, extend=True)  # renewing early adds to the time left; after the end it starts now
            p.status, p.payment_id, p.paid_at = "paid", payment_id, datetime.now(timezone.utc).replace(tzinfo=None)
            s.commit()
        return auth.profile_of(u) if u else None


def _capture_if_needed(payment_id: str, amount: int) -> None:
    """Orders are captured automatically when the dashboard says so; if not, capture here so the money is not refunded after ~5 days."""
    pay = _rz("GET", f"/payments/{payment_id}")
    if pay.get("status") == "authorized":
        _rz("POST", f"/payments/{payment_id}/capture", data={"amount": amount, "currency": "INR"})


class OrderBody(BaseModel):
    plan: str


class VerifyBody(BaseModel):
    razorpay_order_id: str = ""
    razorpay_payment_id: str = ""
    razorpay_signature: str = ""


@router.post("/api/pay/order")
def create_order(body: OrderBody, request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(409, "Sign-in is switched off")
    if not enabled():
        raise HTTPException(503, "Online payment is not set up yet. Use the payment reference form instead.")
    if body.plan not in auth.SUBSCRIBABLE:
        raise HTTPException(422, "Choose 1, 3 or 6 months")
    amount = round(price_of(body.plan) * 100)
    if amount < 100:
        raise HTTPException(503, "This plan has no price set yet")
    with Session(engine) as s:
        u = s.query(User).filter_by(username=user).first()
        if not u:
            raise HTTPException(401, "Sign in again")
        sub = auth.subscription_of(u)
        if sub["permanent"] and u.plan != "ended":
            raise HTTPException(409, "Your access does not expire, so there is nothing to buy")
        prof = auth.profile_of(u)
    order = _rz("POST", "/orders", json={"amount": amount, "currency": "INR", "receipt": f"ls-{int(time.time())}-{user}"[:40],
                                         "notes": {"user": user, "plan": body.plan}})
    with Session(engine) as s:
        s.add(Payment(user=user, plan=body.plan, amount=amount, order_id=order["id"]))
        s.commit()
    return {"key": config.razorpay_key_id, "order_id": order["id"], "amount": amount, "currency": "INR",
            "name": "LS Stocks", "description": dict((k, v[0]) for k, v in auth.PLANS.items())[body.plan] + " plan",
            "prefill": {"name": f"{prof['first_name']} {prof['last_name']}".strip(), "email": prof["email"], "contact": prof["mobile"]}}


@router.post("/api/pay/verify")
def verify(body: VerifyBody, request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(409, "Sign-in is switched off")
    if not enabled() or not signature_ok(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature):
        raise HTTPException(400, "The payment could not be verified")
    with Session(engine) as s:
        p = s.query(Payment).filter_by(order_id=body.razorpay_order_id).first()
        if not p or p.user != user:  # somebody else's order is as good as no order
            raise HTTPException(404, "No such order")
        amount = p.amount
    try:
        _capture_if_needed(body.razorpay_payment_id, amount)
    except HTTPException as e:  # the signature is already proof of payment: keep going, the dashboard can capture it
        log.warning("capture check failed: %s", e.detail)
    prof = activate(body.razorpay_order_id, body.razorpay_payment_id)
    return prof


@router.post("/api/pay/webhook")
async def webhook(request: Request):
    """Razorpay calls this after a payment (set the URL and secret in the Razorpay dashboard). Public, but only the signature opens it."""
    raw = await request.body()
    secret = config.razorpay_webhook_secret
    sig = request.headers.get("x-razorpay-signature", "")
    if not secret or not hmac.compare_digest(hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest(), sig):
        raise HTTPException(400, "Bad signature")
    try:
        event = json.loads(raw)
        if event.get("event") in ("payment.captured", "order.paid"):
            pay = event["payload"]["payment"]["entity"]
            activate(pay["order_id"], pay["id"])
    except (KeyError, ValueError, TypeError):
        pass  # an event we do not use: acknowledge it so Razorpay stops retrying
    return {"ok": True}


def list_payments(limit: int = 100) -> list[dict]:
    with Session(engine) as s:
        rows = s.query(Payment).order_by(Payment.id.desc()).limit(limit).all()
        return [{"id": p.id, "user": p.user, "plan": p.plan, "amount": p.amount / 100, "currency": p.currency, "status": p.status,
                 "order_id": p.order_id, "payment_id": p.payment_id, "created_at": p.created_at.isoformat() + "Z",
                 "paid_at": p.paid_at.isoformat() + "Z" if p.paid_at else ""} for p in rows]
