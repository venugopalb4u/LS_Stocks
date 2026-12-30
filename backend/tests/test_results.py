from datetime import date

from app import results


def test_quarter_follows_the_indian_year():
    assert results.quarter_for(date(2027, 1, 9))["label"] == "Q3 FY 2026-27"
    assert results.quarter_for(date(2026, 7, 20))["label"] == "Q1 FY 2026-27"
    assert results.quarter_for(date(2026, 11, 5))["label"] == "Q2 FY 2026-27"
    q = results.quarter_for(date(2026, 5, 15))
    assert q["label"] == "Q4 FY 2025-26" and q["span"] == "Jan–Mar 2026"


def test_month_range():
    assert results.month_range("2026-12") == (date(2026, 12, 1), date(2026, 12, 31))
    assert results.month_range("2027-02")[1] == date(2027, 2, 28)
