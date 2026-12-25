"""Forgotten password: masked email hint, full email must match, 6-digit code by email, new password. The old password is never sent."""
import re
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import alerts, auth
from app.config import config
from app.db import User, engine, init_db
from app.main import app

PW = "correct horse 1"
PROFILE = {"first_name": "Ann", "last_name": "Lee", "mobile": "+919876543210", "email": "venugopal.b@gmail.com"}


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    init_db()
    monkeypatch.setattr(config, "auth_required", True)
    with Session(engine) as s:
        s.query(User).delete()
        s.commit()
    auth._fails.clear()
    auth.create_user("ann", PW, PROFILE)
    yield
    auth._fails.clear()


@pytest.fixture
def mails(monkeypatch):
    sent = []
    monkeypatch.setattr(alerts, "send_email", lambda to, subject, body: sent.append((to, subject, body)))
    return sent


@pytest.fixture
def client():
    return TestClient(app)


def test_hint_masks_the_email(client):
    r = client.post("/api/auth/forgot/hint", json={"username": "ann"})
    assert r.status_code == 200
    assert r.json()["hint"] == "ve*********@gmail.com"
    assert "venugopal" not in r.text


def test_unknown_user_and_no_email(client):
    assert client.post("/api/auth/forgot/hint", json={"username": "nobody"}).status_code == 404
    with Session(engine) as s:
        s.query(User).filter_by(username="ann").one().email = ""
        s.commit()
    assert client.post("/api/auth/forgot/hint", json={"username": "ann"}).status_code == 422


def test_wrong_email_sends_nothing(client, mails):
    r = client.post("/api/auth/forgot/send", json={"username": "ann", "email": "someone.else@gmail.com"})
    assert r.status_code == 422 and not mails


def test_full_flow_changes_password_and_never_mails_it(client, mails):
    r = client.post("/api/auth/forgot/send", json={"username": "ann", "email": " Venugopal.B@Gmail.com "})
    assert r.status_code == 200 and r.json()["to"] == "ve*********@gmail.com"
    to, _, body = mails[0]
    assert to == "venugopal.b@gmail.com"
    assert PW not in body
    code = re.search(r"code is (\d{6})", body).group(1)
    assert client.post("/api/auth/forgot/reset", json={"username": "ann", "code": "000000" if code != "000000" else "111111", "new_password": "brand new pw 2"}).status_code == 422
    ok = client.post("/api/auth/forgot/reset", json={"username": "ann", "code": code, "new_password": "brand new pw 2"})
    assert ok.status_code == 200
    to2, subj2, body2 = mails[-1]  # confirmation mail with the site link, never the password
    assert to2 == "venugopal.b@gmail.com" and "reset" in subj2 and "http" in body2 and "brand new pw 2" not in body2
    assert client.post("/api/auth/login", json={"username": "ann", "password": PW}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "ann", "password": "brand new pw 2"}).status_code == 200
    # a code works once
    again = client.post("/api/auth/forgot/reset", json={"username": "ann", "code": code, "new_password": "another pw 3 here"})
    assert again.status_code == 422


def test_code_expires_and_locks_after_wrong_tries(client, mails, monkeypatch):
    client.post("/api/auth/forgot/send", json={"username": "ann", "email": PROFILE["email"]})
    code = re.search(r"code is (\d{6})", mails[0][2]).group(1)
    wrong = "123456" if code != "123456" else "654321"
    for _ in range(auth.RESET_TRIES):
        assert client.post("/api/auth/forgot/reset", json={"username": "ann", "code": wrong, "new_password": "brand new pw 2"}).status_code == 422
    locked = client.post("/api/auth/forgot/reset", json={"username": "ann", "code": code, "new_password": "brand new pw 2"})
    assert locked.status_code == 429  # even the right code is refused after too many wrong ones
    client.post("/api/auth/forgot/send", json={"username": "ann", "email": PROFILE["email"]})
    code2 = re.search(r"code is (\d{6})", mails[1][2]).group(1)
    monkeypatch.setattr(time, "time", lambda real=time.time: real() + 16 * 60)
    assert client.post("/api/auth/forgot/reset", json={"username": "ann", "code": code2, "new_password": "brand new pw 2"}).status_code == 422


def test_short_new_password_is_refused_and_code_kept(client, mails):
    client.post("/api/auth/forgot/send", json={"username": "ann", "email": PROFILE["email"]})
    code = re.search(r"code is (\d{6})", mails[0][2]).group(1)
    assert client.post("/api/auth/forgot/reset", json={"username": "ann", "code": code, "new_password": "short"}).status_code == 422
    assert client.post("/api/auth/forgot/reset", json={"username": "ann", "code": code, "new_password": "long enough pw 9"}).status_code == 200


def test_sends_are_limited_per_hour(client, mails):
    for _ in range(auth.RESET_SENDS_PER_HOUR):
        assert client.post("/api/auth/forgot/send", json={"username": "ann", "email": PROFILE["email"]}).status_code == 200
    assert client.post("/api/auth/forgot/send", json={"username": "ann", "email": PROFILE["email"]}).status_code == 429


def test_email_not_configured(client, monkeypatch):
    monkeypatch.setattr(config, "smtp_host", "")
    r = client.post("/api/auth/forgot/send", json={"username": "ann", "email": PROFILE["email"]})
    assert r.status_code == 503


def test_new_password_cannot_repeat_the_last_three(client, mails):
    def reset(pw):
        client.post("/api/auth/forgot/send", json={"username": "ann", "email": PROFILE["email"]})
        code = re.search(r"code is (\d{6})", [m for m in mails if "code" in m[1]][-1][2]).group(1)
        return client.post("/api/auth/forgot/reset", json={"username": "ann", "code": code, "new_password": pw})
    assert reset(PW).status_code == 422                        # the current one
    assert reset("second pass 22").status_code == 200
    assert reset(PW).status_code == 422                        # 2 changes ago: still among the last 3
    assert reset("third pass 333").status_code == 200
    assert reset(PW).status_code == 422                        # the first one is still the 3rd latest
    assert reset("fourth pass 4444").status_code == 200        # PW is now 4 back, so it may be used again
    assert reset(PW).status_code == 200
