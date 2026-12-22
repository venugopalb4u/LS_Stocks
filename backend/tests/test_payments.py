"""Razorpay: the order amount comes from the server, only a correctly signed payment starts a plan, and it starts once."""
import hashlib
import hmac
import json

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import auth, payments
from app.config import config
from app.db import User, engine, init_db
from app.main import app

PW = "correct horse 1"
SECRET = "test-secret"


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    monkeypatch.setattr(config, "signup_plan", "trial")
    monkeypatch.setattr(config, "razorpay_key_id", "rzp_test_abc")
    monkeypatch.setattr(config, "razorpay_key_secret", SECRET)
    monkeypatch.setattr(config, "razorpay_webhook_secret", "hook-secret")
    monkeypatch.setattr(config, "price_1m", "199")
    monkeypatch.setattr(config, "price_3m", "Rs 499")
    monkeypatch.setattr(config, "price_6m", "")
    with Session(engine) as s:
        s.query(User).delete()
        s.query(payments.Payment).delete()
        s.commit()
    auth._fails.clear()
    calls = []

    def fake(method, path, **kw):
        calls.append((method, path, kw))
        if path == "/orders":
            return {"id": f"order_{len(calls)}"}
        if method == "GET":
            return {"status": "authorized"}
        return {}
    monkeypatch.setattr(payments, "_rz", fake)
    yield calls
    auth._fails.clear()


@pytest.fixture
def client():
    return TestClient(app)


def sign(order, pay, secret=SECRET):
    return hmac.new(secret.encode(), f"{order}|{pay}".encode(), hashlib.sha256).hexdigest()


def setup_users(client):
    auth.create_user("boss", PW)
    auth.create_user("asha", PW, {"first_name": "Asha", "last_name": "Rao", "mobile": "9876543210", "email": "a@x.com"})
    tok = lambda n: {"Authorization": "Bearer " + client.post("/api/auth/login", json={"username": n, "password": PW}).json()["token"]}  # noqa: E731
    return tok("asha"), tok("boss")


def test_plans_say_whether_online_payment_is_on_and_what_things_cost(client):
    asha, _ = setup_users(client)
    o = client.get("/api/auth/plans", headers=asha).json()
    assert o["online"] is True
    assert [(p["id"], p["price"], p["payable"]) for p in o["plans"]] == [("1m", "₹199", True), ("3m", "Rs 499", True), ("6m", "", False)]


def test_the_order_amount_is_the_server_price_and_the_client_cannot_change_it(client, fresh):
    asha, _ = setup_users(client)
    r = client.post("/api/pay/order", headers=asha, json={"plan": "3m", "amount": 1})
    assert r.status_code == 200
    d = r.json()
    assert d["amount"] == 49900 and d["currency"] == "INR" and d["key"] == "rzp_test_abc" and d["prefill"]["email"] == "a@x.com"
    assert "secret" not in json.dumps(d).lower() or SECRET not in json.dumps(d)
    sent = fresh[0][2]["json"]
    assert sent["amount"] == 49900 and sent["notes"] == {"user": "asha", "plan": "3m"}
    assert client.post("/api/pay/order", headers=asha, json={"plan": "6m"}).status_code == 503  # no price set
    assert client.post("/api/pay/order", headers=asha, json={"plan": "free"}).status_code == 422


def test_order_needs_razorpay_to_be_set_up_and_not_for_permanent_accounts(client, monkeypatch):
    asha, boss = setup_users(client)
    assert client.post("/api/pay/order", headers=boss, json={"plan": "1m"}).status_code == 409  # the admin never expires
    monkeypatch.setattr(config, "razorpay_key_id", "")
    assert client.post("/api/pay/order", headers=asha, json={"plan": "1m"}).status_code == 503
    assert client.get("/api/auth/plans", headers=asha).json()["online"] is False


def test_a_signed_payment_starts_the_plan_once(client, fresh):
    asha, _ = setup_users(client)
    oid = client.post("/api/pay/order", headers=asha, json={"plan": "1m"}).json()["order_id"]
    body = {"razorpay_order_id": oid, "razorpay_payment_id": "pay_1", "razorpay_signature": sign(oid, "pay_1")}
    r = client.post("/api/pay/verify", headers=asha, json=body)
    assert r.status_code == 200 and r.json()["subscription"]["plan"] == "1m" and r.json()["subscription"]["days_left"] == 30
    assert ("POST", "/payments/pay_1/capture") in [(m, p) for m, p, _ in fresh]  # it was only authorized, so it is captured
    again = client.post("/api/pay/verify", headers=asha, json=body)  # the same payment again changes nothing
    assert again.json()["subscription"]["days_left"] == 30
    with Session(engine) as s:
        p = s.query(payments.Payment).one()
        assert p.status == "paid" and p.payment_id == "pay_1"


def test_a_forged_or_foreign_payment_is_refused(client):
    asha, boss = setup_users(client)
    oid = client.post("/api/pay/order", headers=asha, json={"plan": "1m"}).json()["order_id"]
    bad = {"razorpay_order_id": oid, "razorpay_payment_id": "pay_1", "razorpay_signature": sign(oid, "pay_1", "wrong-secret")}
    assert client.post("/api/pay/verify", headers=asha, json=bad).status_code == 400
    assert client.post("/api/pay/verify", headers=asha, json={}).status_code == 400
    # a correct signature for somebody else's order does not start anything for the caller
    good = {"razorpay_order_id": oid, "razorpay_payment_id": "pay_1", "razorpay_signature": sign(oid, "pay_1")}
    assert client.post("/api/pay/verify", headers=boss, json=good).status_code == 404
    assert auth.get_profile("asha")["subscription"]["plan"] == "trial"


def test_a_renewal_before_the_end_adds_to_the_time_left(client):
    asha, _ = setup_users(client)
    auth.set_plan("asha", "1m")
    oid = client.post("/api/pay/order", headers=asha, json={"plan": "1m"}).json()["order_id"]
    r = client.post("/api/pay/verify", headers=asha, json={"razorpay_order_id": oid, "razorpay_payment_id": "pay_2", "razorpay_signature": sign(oid, "pay_2")})
    assert r.json()["subscription"]["days_left"] == 60


def test_the_locked_out_can_pay_and_get_straight_back_in(client):
    asha, _ = setup_users(client)
    auth.set_plan("asha", "ended")
    assert client.get("/api/watchlist", headers=asha).status_code == 402
    oid = client.post("/api/pay/order", headers=asha, json={"plan": "1m"}).json()["order_id"]
    client.post("/api/pay/verify", headers=asha, json={"razorpay_order_id": oid, "razorpay_payment_id": "pay_3", "razorpay_signature": sign(oid, "pay_3")})
    assert client.get("/api/watchlist", headers=asha).status_code == 200


def hook(client, event, oid, pid, secret="hook-secret"):
    raw = json.dumps({"event": event, "payload": {"payment": {"entity": {"id": pid, "order_id": oid}}}}).encode()
    sig = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return client.post("/api/pay/webhook", content=raw, headers={"x-razorpay-signature": sig, "content-type": "application/json"})


def test_the_webhook_starts_the_plan_when_the_browser_was_closed(client):
    asha, boss = setup_users(client)
    oid = client.post("/api/pay/order", headers=asha, json={"plan": "3m"}).json()["order_id"]
    assert hook(client, "payment.failed", oid, "pay_9").status_code == 200  # ignored
    assert auth.get_profile("asha")["subscription"]["plan"] == "trial"
    assert hook(client, "payment.captured", oid, "pay_9", secret="not-it").status_code == 400
    assert hook(client, "payment.captured", oid, "pay_9").status_code == 200  # no sign-in needed, the signature is the key
    assert auth.get_profile("asha")["subscription"]["days_left"] == 90
    hook(client, "order.paid", oid, "pay_9")  # a repeat changes nothing
    assert auth.get_profile("asha")["subscription"]["days_left"] == 90
    pays = client.get("/api/admin/payments", headers=boss).json()
    assert pays[0]["user"] == "asha" and pays[0]["amount"] == 499 and pays[0]["status"] == "paid"
    assert client.get("/api/admin/payments", headers=asha).status_code == 403


def test_the_webhook_is_closed_without_a_secret(client, monkeypatch):
    monkeypatch.setattr(config, "razorpay_webhook_secret", "")
    assert client.post("/api/pay/webhook", content=b"{}", headers={"x-razorpay-signature": ""}).status_code == 400
