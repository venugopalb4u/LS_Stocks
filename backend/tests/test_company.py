from app import company


def test_cagr():
    assert company.cagr(100, 133.1, 3) == 10.0
    assert company.cagr(-5, 10, 3) is None and company.cagr(100, 50, 0) is None


def test_rating_strong_and_weak():
    strong = company.rate({"revenue_cagr": 20, "profit_cagr": 25, "net_margin": 18, "roe": 25, "debt_to_equity": 10, "ocf_to_profit": 1.1})
    weak = company.rate({"revenue_cagr": -5, "profit_cagr": -30, "net_margin": 1, "roe": 2, "debt_to_equity": 200, "ocf_to_profit": 0.1})
    assert strong["verdict"] == "good" and strong["score"] >= 75
    assert weak["verdict"] == "bad" and weak["score"] < 30


def test_rating_skips_missing_measures():
    r = company.rate({"roe": 20})
    assert r["covered"] == 15 and r["verdict"] == "good"
    assert company.rate({})["verdict"] == "unknown"


def test_outlook_notes_profit_lagging_sales():
    m = {"revenue_cagr": 20, "profit_cagr": 5}
    text = " ".join(company.outlook("X", m, company.rate(m), []))
    assert "profit only 5" in text
