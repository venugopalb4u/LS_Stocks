from app import fiideals, ratings


def test_parse_target_and_rating():
    p = ratings.parse("Buy Carlsberg India; target of Rs 580: Anand Rathi", "CARLINDIA.NS")
    assert p["broker"] == "Anand Rathi" and p["rating"] == "Buy" and p["target"] == 580.0


def test_parse_upside_and_upgrade():
    p = ratings.parse("JM Financial upgrades Archean Chemical to Buy; sees 25% upside", "ACI.NS")
    assert p["rating"] == "Buy" and p["action"] == "Upgrade" and p["upside"] == 25.0


def test_parse_ignores_non_brokerage_and_us_stocks():
    assert ratings.parse("Reliance shares rally 3% on strong results", "RELIANCE.NS") is None
    assert ratings.parse("Jefferies reiterates Buy and $165 target on Anthropic", None) is None


def test_merge_folds_same_firm_same_stock():
    rows = [{"broker": "Motilal Oswal", "symbol": "X.NS", "published": f"2026-12-2{d}T10:00:00+00:00", "target": t, "upside": None, "action": None, "rating": "Buy", "title": "t"}
            for d, t in ((4, None), (3, 100.0))]
    out = ratings._merge(rows)
    assert len(out) == 1 and out[0]["also"] == 1 and out[0]["target"] == 100.0


def test_fund_names_are_classified():
    assert fiideals.who_is("VALIANT CAPITAL MASTER FUND L P") == "fii"
    assert fiideals.who_is("SBI MUTUAL FUND") == "dii"
    assert fiideals.who_is("KAMLADEVI N GANNA") is None
