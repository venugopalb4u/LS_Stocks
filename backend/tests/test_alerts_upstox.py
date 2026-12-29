from datetime import datetime

import pandas as pd
import pytest

from app import alerts, upstox
from app.db import init_db
from app.market import IST


@pytest.fixture(autouse=True)
def _db():
    init_db()


# ---- settings validation
def test_validate_defaults_ok():
    _, err = alerts.validate_settings({})
    assert err == {}


def test_validate_requires_recipient_when_channel_on():
    _, err = alerts.validate_settings({"channels": {"email": True, "whatsapp": True}})
    assert "email_to" in err and "whatsapp_to" in err


def test_validate_rejects_bad_values():
    _, err = alerts.validate_settings({"email_to": "nope", "whatsapp_to": "12345", "min_confidence": 150,
                                       "quiet": {"start": "25:00"}, "scan_minutes": "x"})
    assert set(err) == {"email_to", "whatsapp_to", "min_confidence", "quiet_start", "scan_minutes"}


def test_whatsapp_number_is_normalised():
    s, err = alerts.validate_settings({"whatsapp_to": "+91 98765-43210"})
    assert err == {} and s["whatsapp_to"] == "919876543210"


# ---- quiet hours
def test_quiet_hours_cross_midnight():
    s = alerts.load_settings()
    at = lambda h, m: datetime(2026, 12, 15, h, m, tzinfo=IST)  # noqa: E731
    assert alerts.in_quiet_hours(s, at(23, 0)) and alerts.in_quiet_hours(s, at(6, 0))
    assert not alerts.in_quiet_hours(s, at(12, 0)) and not alerts.in_quiet_hours(s, at(7, 30))
    s["quiet"]["enabled"] = False
    assert not alerts.in_quiet_hours(s, at(23, 0))


# ---- alert creation and dedupe
def test_dedupe_blocks_duplicate_and_records_delivery():
    s = alerts.load_settings()
    s["channels"]["email"] = True
    s["email_to"] = "a@b.co"
    s["quiet"]["enabled"] = False
    first = alerts.create_alert("signal", "T", "B", symbol="X.NS", dedupe="k1", settings=s)
    assert first and first["delivery"]["email"].startswith("error")  # SMTP not configured in tests
    assert alerts.create_alert("signal", "T", "B", symbol="X.NS", dedupe="k1", settings=s) is None


def test_quiet_hours_queue_external_channels():
    s = alerts.load_settings()
    s["channels"]["email"] = True
    s["email_to"] = "a@b.co"
    s["quiet"] = {"enabled": True, "start": "00:00", "end": "23:59"}
    a = alerts.create_alert("signal", "T", "B", dedupe="k-quiet", settings=s)
    assert a["delivery"]["email"] == "queued"


def test_signal_message_mentions_levels_and_reasons():
    sig = {"action": "BUY", "score": 0.5, "confidence": 70, "warnings": ["w"],
           "levels": {"entry": 100, "stop": 95, "target": 112, "rr": 2.4},
           "factors": [{"name": "trend", "weight": .2, "score": 1, "text": "Uptrend"},
                       {"name": "rsi", "weight": .15, "score": -0.5, "text": "RSI high"}]}
    title, body = alerts.signal_message({"symbol": "TCS.NS", "swing": sig}, "swing")
    assert "TCS" in title and "BUY" in title
    assert "stop 95" in body and "Uptrend" in body and "RSI high" not in body and "Warning: w" in body


# ---- upstox
def test_next_expiry_rolls_over_at_0330():
    assert upstox.next_expiry(datetime(2026, 12, 15, 2, 0, tzinfo=IST)).day == 15
    e = upstox.next_expiry(datetime(2026, 12, 15, 20, 0, tzinfo=IST))
    assert (e.day, e.hour, e.minute) == (16, 3, 30)


def test_login_url_has_required_params(monkeypatch):
    monkeypatch.setattr(upstox.config, "upstox_api_key", "KEY")
    url = upstox.login_url()
    assert "response_type=code" in url and "client_id=KEY" in url and "redirect_uri=" in url


def test_parse_quotes_uses_net_change_for_previous_close():
    payload = {"data": {"NSE_EQ:TCS": {
        "instrument_token": "NSE_EQ|INE467B01029", "last_price": 2630.0, "net_change": 20.0,
        "ohlc": {"open": 2610, "high": 2640, "low": 2600, "close": 2610}}}}
    q = upstox.parse_quotes(payload, {"NSE_EQ|INE467B01029": "TCS.NS"})[0]
    assert q["symbol"] == "TCS.NS" and q["prev_close"] == 2610.0 and q["change"] == 20.0
    assert q["change_pct"] == pytest.approx(0.77, abs=0.01) and q["source"] == "upstox"


def test_parse_quotes_ignores_unknown_instruments():
    assert upstox.parse_quotes({"data": {"x": {"instrument_token": "?", "last_price": 1}}}, {}) == []


def test_parse_candles_sorts_oldest_first_in_ist():
    payload = {"data": {"candles": [
        ["2026-12-15T10:00:00+05:30", 2, 3, 1, 2.5, 100, 0],
        ["2026-12-15T09:15:00+05:30", 1, 2, 1, 1.5, 200, 0]]}}
    df = upstox.parse_candles(payload)
    assert list(df["open"]) == [1.0, 2.0] and df.index[0].hour == 9
    assert isinstance(df.index, pd.DatetimeIndex)


def test_not_connected_without_token(monkeypatch, tmp_path):
    monkeypatch.setattr(upstox, "TOKEN_FILE", tmp_path / "none.json")
    monkeypatch.setattr(upstox.config, "upstox_analytics_token", "")
    assert upstox.connected() is False
    assert upstox.intraday_candles("TCS.NS", "5m") is None


# ---- Fyers / Angel One / registry ----
def test_fyers_symbols_and_quotes():
    from app import fyers
    assert fyers.fyers_symbol("RELIANCE.NS") == "NSE:RELIANCE-EQ"
    assert fyers.fyers_symbol("^NSEBANK") == "NSE:NIFTYBANK-INDEX"
    payload = {"d": [{"n": "NSE:TCS-EQ", "s": "ok", "v": {"lp": 105, "prev_close_price": 100, "high_price": 106, "low_price": 99}},
                     {"n": "NSE:BAD-EQ", "s": "error", "v": {}}]}
    q = fyers.parse_quotes(payload, {"NSE:TCS-EQ": "TCS.NS", "NSE:BAD-EQ": "BAD.NS"})
    assert len(q) == 1 and q[0]["change_pct"] == 5.0 and q[0]["source"] == "fyers"


def test_angel_quotes_and_candles():
    from app import angelone
    payload = {"data": {"fetched": [{"symbolToken": "11536", "ltp": 95, "close": 100, "high": 101, "low": 94}]}}
    q = angelone.parse_quotes(payload, {"11536": "TCS.NS"})[0]
    assert q["change"] == -5.0 and q["source"] == "angelone"
    df = angelone.parse_candles({"data": [["2026-12-15T09:15:00+05:30", 1, 2, 0.5, 1.5, 100]]})
    assert df.iloc[0]["close"] == 1.5 and df.index[0].hour == 9


def test_redirect_uris_and_active_broker(monkeypatch):
    from app import brokers
    assert upstox.config.redirect_uri("fyers").endswith("/api/brokers/fyers/callback")
    monkeypatch.setattr(upstox, "connected", lambda: False)
    monkeypatch.setattr(brokers.fyers, "connected", lambda: False)
    monkeypatch.setattr(brokers.angelone, "connected", lambda: False)
    assert brokers.active() is None
    monkeypatch.setattr(brokers.fyers, "connected", lambda: True)
    assert brokers.active() is brokers.fyers


def test_preferred_broker_wins_over_latest_login(monkeypatch):
    from app import brokers
    for m in (upstox, brokers.fyers, brokers.angelone):
        monkeypatch.setattr(m, "connected", lambda: True)
    monkeypatch.setattr(upstox, "saved_at", lambda: 1.0)
    monkeypatch.setattr(brokers.fyers, "saved_at", lambda: 9.0)
    monkeypatch.setattr(brokers.angelone, "saved_at", lambda: 5.0)
    brokers.prefer("")
    assert brokers.active() is brokers.fyers
    brokers.prefer("upstox")
    assert brokers.active() is upstox


def test_analytics_token_is_used_when_no_login(monkeypatch, tmp_path):
    monkeypatch.setattr(upstox, "TOKEN_FILE", tmp_path / "none.json")
    monkeypatch.setattr(upstox.config, "upstox_analytics_token", "AN-TOKEN")
    assert upstox.connected() and upstox._token() == "AN-TOKEN"
    st = upstox.status()
    assert st["connected"] and "Analytics" in st["user"]
    monkeypatch.setattr(upstox.config, "upstox_analytics_token", "")
    assert not upstox.connected()


def test_search_ranking():
    from app import search
    stocks = [{"symbol": "TATAMOTORS", "name": "TATA MOTORS LIMITED"}, {"symbol": "TATASTEEL", "name": "TATA STEEL LIMITED"},
              {"symbol": "RKFORGE", "name": "RAMKRISHNA FORGINGS LTD"}, {"symbol": "TCS", "name": "TATA CONSULTANCY SERVICES"},
              {"symbol": "RELIANCE", "name": "RELIANCE INDUSTRIES LTD"}]
    assert [s["symbol"] for s in search.rank(stocks, "tcs")][0] == "TCS"
    assert {s["symbol"] for s in search.rank(stocks, "tata")} == {"TATAMOTORS", "TATASTEEL", "TCS"}
    assert search.rank(stocks, "ramkrishna")[0]["symbol"] == "RKFORGE"
    assert search.rank(stocks, "zzz") == []


def test_search_name_matches_are_not_crowded_out_by_symbol_matches():
    from app import search
    stocks = [{"symbol": f"TATA{n}", "name": f"TATA {n} LIMITED", "exch": "NSE"} for n in ("MOTORS", "STEEL", "POWER", "CHEM", "ELXSI", "COMM", "CONSUM", "INVEST", "TECH", "HOUSING", "METALIK", "CAPITAL")]
    stocks += [{"symbol": "TCS", "name": "Tata Consultancy Services Limited", "exch": "NSE"}, {"symbol": "TTML", "name": "Tata Teleservices (Maharashtra) Limited", "exch": "NSE"}]
    got = [s["symbol"] for s in search.rank(stocks, "tata")]  # 12 symbols start with TATA; the default is ten places
    assert len(got) == 10 and "TCS" in got and "TTML" in got
    assert got[0].startswith("TATA")  # a symbol match still comes first
    assert [s["symbol"] for s in search.rank(stocks, "tata", limit=20)].count("TCS") == 1  # and nothing is listed twice


def test_search_lists_nse_before_bse_with_the_exchange():
    from app import search
    stocks = [{"symbol": "KEI.BO", "code": "KEI", "name": "Kei Industries Ltd.", "exch": "BSE"},
              {"symbol": "KEI", "code": "KEI", "name": "KEI Industries Limited", "exch": "NSE"},
              {"symbol": "KEIL.BO", "code": "KEIL", "name": "Kanoria Energy", "exch": "BSE"}]
    got = search.rank(stocks, "kei")
    assert [(s["symbol"], s["exch"]) for s in got] == [("KEI", "NSE"), ("KEI.BO", "BSE"), ("KEIL.BO", "BSE")]
    assert search.rank(stocks, "kanoria")[0]["symbol"] == "KEIL.BO"
