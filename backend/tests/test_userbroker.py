from datetime import datetime, timedelta, timezone

from app import brokerportfolio, upstox, userbroker
from app.db import init_db


def test_token_is_stored_encrypted_and_scoped_per_user():
    init_db()
    exp = datetime.now(timezone.utc) + timedelta(hours=5)
    userbroker.save("alice", "tok-alice", "AL123", exp)
    userbroker.save("bob", "tok-bob", "BO456", exp)
    assert userbroker.token_for("alice") == "tok-alice" and userbroker.token_for("bob") == "tok-bob"
    assert userbroker.token_for("carol") is None
    from sqlalchemy.orm import Session
    from app.db import BrokerConnection, engine
    with Session(engine) as s:
        assert "tok-alice" not in s.get(BrokerConnection, ("alice", "upstox")).token_enc
    userbroker.disconnect("alice")
    assert userbroker.token_for("alice") is None and userbroker.token_for("bob") == "tok-bob"
    userbroker.disconnect("bob")


def test_expired_token_is_not_used():
    init_db()
    userbroker.save("dave", "old", "D", datetime.now(timezone.utc) - timedelta(minutes=1))
    assert userbroker.token_for("dave") is None and userbroker.info("dave")["expired"]
    userbroker.disconnect("dave")


def test_login_state_is_single_use_and_tied_to_the_user():
    n = userbroker.start_login("erin")
    assert userbroker.finish_login(n) == "erin"
    assert userbroker.finish_login(n) is None and userbroker.finish_login("forged") is None


def test_user_token_wins_only_inside_their_request():
    assert upstox.scope() == ""
    got = upstox.call_as("nobody", upstox.scope)  # no connection: the shared feed
    assert got == ""
    t = upstox.use_user("frank", "tok-frank")
    try:
        assert upstox._token() == "tok-frank" and upstox.scope() == "u:frank" and upstox.connected()
    finally:
        upstox._user_ctx.reset(t)
    assert upstox.scope() == ""


def test_parse_broker_holdings():
    rows = brokerportfolio.parse_holdings({"data": [
        {"trading_symbol": "INFY", "company_name": "INFOSYS", "quantity": 10, "average_price": 1500, "last_price": 1650, "pnl": 1500, "exchange": "NSE", "day_change": 5, "day_change_percentage": 0.3},
        {"trading_symbol": "", "quantity": 3}, {"trading_symbol": "ABC", "quantity": 0}]})
    assert len(rows) == 1 and rows[0]["symbol"] == "INFY.NS" and rows[0]["pnl_pct"] == 10.0 and rows[0]["value"] == 16500
