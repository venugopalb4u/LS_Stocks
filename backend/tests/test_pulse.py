from datetime import date

from app import pulse


def test_next_session_skips_weekend_and_holiday(monkeypatch):
    monkeypatch.setattr(pulse, "_holidays", lambda: {"2027-01-26": "Republic Day"})
    fri = pulse.next_session(date(2027, 1, 22))  # tomorrow is Saturday
    assert not fri["open"] and fri["reason"] == "Weekend" and fri["next_open"] == "2027-01-25"
    mon = pulse.next_session(date(2027, 1, 25))  # tomorrow is the holiday
    assert not mon["open"] and mon["reason"] == "Republic Day" and mon["next_open"] == "2027-01-27"
    assert pulse.next_session(date(2027, 1, 20))["open"]
