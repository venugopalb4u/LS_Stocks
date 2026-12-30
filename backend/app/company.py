"""Company profile for the "Company" popup: who the company is, who owns it, three years of results, a performance rating and a growth read.

Everything comes from Yahoo's annual statements (usually 4 years, so 3 years of growth). The rating and the growth read are rule based: the same numbers always
give the same words. It is a reading of reported figures, not advice.
"""
from __future__ import annotations

import re

import yfinance as yf

from . import market


def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if f != f else f  # NaN -> None


def _row(df, *names):
    """{year: value} for the first row name that exists in a Yahoo statement."""
    if df is None or getattr(df, "empty", True):
        return {}
    for n in names:
        if n in df.index:
            return {c.year: _num(df.loc[n, c]) for c in df.columns}
    return {}


def cagr(first, last, years):
    if first is None or last is None or years <= 0 or first <= 0 or last <= 0:
        return None
    return round(((last / first) ** (1 / years) - 1) * 100, 1)


def rate(m: dict) -> dict:
    """A 0-100 score from growth, profitability, debt and cash, with a plain reason for every line."""
    factors: list[dict] = []

    def add(name, weight, score, text):
        if score is not None:
            factors.append({"name": name, "weight": weight, "score": round(score, 2), "text": text})

    g = m.get("revenue_cagr")
    add("Sales growth", 20, None if g is None else max(0, min(1, (g + 2) / 20)),
        None if g is None else f"Sales grew {g}% a year over the period" + (" (strong)" if g >= 15 else " (steady)" if g >= 8 else " (slow)" if g >= 0 else " (shrinking)"))
    p = m.get("profit_cagr")
    add("Profit growth", 20, None if p is None else max(0, min(1, (p + 2) / 25)),
        None if p is None else f"Net profit grew {p}% a year" + (" (strong)" if p >= 18 else " (steady)" if p >= 8 else " (slow)" if p >= 0 else " (falling)"))
    nm = m.get("net_margin")
    add("Profit margin", 15, None if nm is None else max(0, min(1, nm / 15)),
        None if nm is None else f"The company keeps {nm}% of its sales as profit" + (" (healthy)" if nm >= 10 else " (thin)" if nm >= 4 else " (very thin)"))
    roe = m.get("roe")
    add("Return on equity", 15, None if roe is None else max(0, min(1, roe / 20)),
        None if roe is None else f"It earns {roe}% a year on shareholders' money" + (" (good)" if roe >= 15 else " (fair)" if roe >= 8 else " (low)"))
    de = m.get("debt_to_equity")
    add("Debt", 15, None if de is None else max(0, min(1, 1 - de / 150)),
        None if de is None else f"Debt is {de}% of shareholders' equity" + (" (low)" if de <= 40 else " (moderate)" if de <= 100 else " (high)"))
    ocf = m.get("ocf_to_profit")
    add("Cash from business", 15, None if ocf is None else max(0, min(1, ocf / 1.0)),
        None if ocf is None else f"Operating cash flow is {ocf}× the profit" + (" (profits turn into cash)" if ocf >= 0.8 else " (cash lags profit)"))
    tw = sum(f["weight"] for f in factors)
    score = round(sum(f["weight"] * f["score"] for f in factors) / tw * 100) if tw else None
    if score is None:
        label, verdict = "Not enough data", "unknown"
    elif score >= 75:
        label, verdict = "Strong", "good"
    elif score >= 60:
        label, verdict = "Good", "good"
    elif score >= 45:
        label, verdict = "Average", "average"
    elif score >= 30:
        label, verdict = "Weak", "bad"
    else:
        label, verdict = "Poor", "bad"
    return {"score": score, "label": label, "verdict": verdict, "factors": factors, "covered": tw}


def outlook(name: str, m: dict, rating: dict, years: list[dict]) -> list[str]:
    """A short growth-path read written from the numbers."""
    out: list[str] = []
    g, p = m.get("revenue_cagr"), m.get("profit_cagr")
    if g is not None and p is not None:
        if g >= 12 and p >= g:
            out.append(f"Growth path: sales are compounding at {g}% a year and profit at {p}%, faster than sales. That is operating leverage: each extra rupee of sales is adding more profit than before.")
        elif g >= 12 and p < g:
            out.append(f"Growth path: sales are growing {g}% a year but profit only {p}%. Costs are rising as fast as sales, so the extra business is not yet reaching shareholders.")
        elif g >= 0:
            out.append(f"Growth path: a mature, slower path. Sales {g}% and profit {p}% a year. Gains are more likely to come from margins and dividends than from fast expansion.")
        else:
            out.append(f"Growth path: sales are shrinking ({g}% a year). Look for the reason before expecting a turnaround.")
    if len(years) >= 2 and years[-1].get("net_income") is not None and years[-2].get("net_income"):
        a, b = years[-2]["net_income"], years[-1]["net_income"]
        if a > 0:
            ch = round((b / a - 1) * 100, 1)
            out.append(f"Latest year: net profit {'rose' if ch >= 0 else 'fell'} {abs(ch)}% against the year before.")
    de, roe = m.get("debt_to_equity"), m.get("roe")
    if de is not None:
        out.append("Balance sheet: " + ("debt is low, which leaves room to borrow for expansion." if de <= 40 else ("debt is moderate and manageable while profits keep growing." if (p or 0) > 0 else "debt is moderate, but profit is falling, so keep watching the interest burden.") if de <= 100 else "debt is high against equity, so a slowdown would hurt more than for a low-debt rival."))
    if roe is not None and roe >= 15:
        out.append(f"Quality: a return on equity of {roe}% shows the business uses capital well.")
    pe = m.get("pe")
    if pe:
        out.append(f"Price: the shares trade at {pe:.0f} times last year's earnings" + (", which already expects growth to continue." if pe > 35 else "." ))
    if rating["verdict"] == "good":
        out.append("Overall: the reported numbers describe a well-performing company. Check the price you pay and the sector's cycle before buying.")
    elif rating["verdict"] == "bad":
        out.append("Overall: the reported numbers describe a weak performer. Past results are poor, so treat any rally with care.")
    elif rating["verdict"] == "average":
        out.append("Overall: an average performer. Some measures are good and some are weak: read the table of factors.")
    if m.get("financial"):
        out.append("Note: this is a bank or lender. Its debt, sales and margin are not comparable with other companies, so they are left out of the rating; look at its loan book quality and net interest margin too.")
    return out


def _qlabel(d, inr: bool) -> str:
    """'Jul-Sep 2026 · Q2 of FY 2026-27' for an Indian company (financial year April to March), 'Sep 2026 quarter' otherwise."""
    if not inr:
        return d.strftime("%b %Y quarter")
    fy = d.year + 1 if d.month > 3 else d.year
    q = {6: 1, 9: 2, 12: 3, 3: 4}.get(d.month)
    start = (d.replace(day=1) - __import__("pandas").DateOffset(months=2)).strftime("%b")
    return f"{start}-{d.strftime('%b %Y')} · Q{q} of FY {fy - 1}-{str(fy)[2:]}" if q else d.strftime("%b %Y quarter")


def _qparts(d, inr: bool):
    """(quarter number in the financial year or None, 'Apr-Jun 2026')."""
    import pandas as pd
    start = (d.replace(day=1) - pd.DateOffset(months=2)).strftime("%b")
    return ({6: 1, 9: 2, 12: 3, 3: 4}.get(d.month) if inr else None), f"{start}-{d.strftime('%b %Y')}"


def quarters(qinc, div: float, inr: bool) -> dict | None:
    """Recent quarters with growth against the same quarter last year (YoY) and the quarter before (QoQ), plus the financial year so far."""
    import pandas as pd

    rev = _row_dates(qinc, "Total Revenue", "Operating Revenue")
    ni = _row_dates(qinc, "Net Income", "Net Income Common Stockholders")
    opi = _row_dates(qinc, "Operating Income", "EBIT")
    dates = sorted(d for d, v in rev.items() if v is not None)
    if len(dates) < 2:
        return None
    near = lambda d, months, tbl: next((tbl[x] for x in tbl if abs((x - (d - pd.DateOffset(months=months))).days) <= 20 and tbl[x] is not None), None)  # noqa: E731
    grid, d = [], dates[0]
    while d <= dates[-1]:  # every quarter in between, so a quarter Yahoo does not list shows as a gap instead of being skipped
        grid.append(d)
        d = d + pd.DateOffset(months=3) + pd.offsets.MonthEnd(0)
    rows = []
    for d in grid:
        have = rev.get(d) is not None
        short = d.strftime("%b %Y")
        if not have:
            rows.append({"label": _qlabel(d, inr), "end": d.strftime("%Y-%m-%d"), "short": short, "qn": _qparts(d, inr)[0], "span": _qparts(d, inr)[1], "upcoming": False, "missing": True, "revenue": None, "net_income": None, "op_margin": None, "net_margin": None,
                         "rev_yoy": None, "profit_yoy": None, "rev_qoq": None, "profit_qoq": None})
            continue
        r, p, o = rev[d], ni.get(d), opi.get(d)
        ry, py, rq, pq = near(d, 12, rev), near(d, 12, ni), near(d, 3, rev), near(d, 3, ni)
        g = lambda a, b: None if a is None or b is None or b <= 0 else round((a / b - 1) * 100, 1)  # noqa: E731
        rows.append({"label": _qlabel(d, inr), "end": d.strftime("%Y-%m-%d"), "short": short, "qn": _qparts(d, inr)[0], "span": _qparts(d, inr)[1], "upcoming": False, "missing": False, "revenue": round(r / div, 1), "net_income": None if p is None else round(p / div, 1),
                     "op_margin": None if o is None else round(o / r * 100, 1), "net_margin": None if p is None else round(p / r * 100, 1),
                     "rev_yoy": g(r, ry), "profit_yoy": g(p, py), "rev_qoq": g(r, rq), "profit_qoq": g(p, pq)})
    rows = rows[-5:]
    # the financial year so far (April to March for India, the calendar year otherwise)
    def fy_of(d):
        return (d.year + 1 if d.month > 3 else d.year) if inr else d.year
    cur = fy_of(dates[-1])
    mine = [d for d in dates if fy_of(d) == cur]
    prev = [near(d, 12, {x: x for x in dates}) for d in mine]
    ytd = None
    if mine and inr:  # other countries' financial years differ from company to company, so only the Indian April-March year is summed
        s_r, s_p = sum(rev[d] for d in mine), sum(ni.get(d) or 0 for d in mine)
        ytd = {"fy": f"FY {cur - 1}-{str(cur)[2:]}" if inr else str(cur), "quarters": len(mine), "of": 4, "revenue": round(s_r / div, 1), "net_income": round(s_p / div, 1)}
        if all(prev) and all(rev.get(x) for x in prev):
            pr, pp = sum(rev[x] for x in prev), sum(ni.get(x) or 0 for x in prev)
            ytd["rev_yoy"] = round((s_r / pr - 1) * 100, 1) if pr > 0 else None
            ytd["profit_yoy"] = round((s_p / pp - 1) * 100, 1) if pp > 0 else None
    notes = []
    last = next(r for r in reversed(rows) if not r["missing"])
    if last.get("rev_yoy") is not None:
        notes.append(f"Latest quarter ({last['label'].split(' · ')[0]}): sales {'up' if last['rev_yoy'] >= 0 else 'down'} {abs(last['rev_yoy'])}% on the same quarter last year"
                     + (f" and profit {'up' if last['profit_yoy'] >= 0 else 'down'} {abs(last['profit_yoy'])}%." if last.get("profit_yoy") is not None else "."))
    if last.get("rev_qoq") is not None:
        notes.append(f"Against the quarter before, sales moved {last['rev_qoq']:+}%" + (f" and profit {last['profit_qoq']:+}%." if last.get("profit_qoq") is not None else "."))
    ms = [r["op_margin"] for r in rows if r["op_margin"] is not None]
    if len(ms) >= 3:
        notes.append("Operating margin is " + ("improving" if ms[-1] > ms[0] + 0.5 else "slipping" if ms[-1] < ms[0] - 0.5 else "steady") + f" ({ms[0]}% to {ms[-1]}% over these quarters).")
    pyoy = [r["profit_yoy"] for r in rows if r.get("profit_yoy") is not None]
    if len(pyoy) >= 2:
        notes.append("Profit growth year on year has been " + ("accelerating." if pyoy[-1] > pyoy[0] + 3 else "slowing." if pyoy[-1] < pyoy[0] - 3 else "about the same."))
    if ytd and ytd.get("rev_yoy") is not None:
        notes.append(f"{ytd['fy']} so far ({ytd['quarters']} of 4 quarters): sales {ytd['rev_yoy']:+}% and profit {ytd.get('profit_yoy') if ytd.get('profit_yoy') is not None else 'n/a'}{'%' if ytd.get('profit_yoy') is not None else ''} against the same quarters last year.")
    return {"rows": rows, "ytd": ytd, "notes": notes}


def _upcoming(t, info: dict, last_end, div: float, inr: bool, sym_cur: str) -> dict | None:
    """The quarter that has ended (or is running) but is not reported yet: tentative result date, what analysts expect, and the dividend picture."""
    import pandas as pd
    from datetime import date, datetime

    from .market import IST

    today = datetime.now(IST).date()
    end = (last_end + pd.DateOffset(months=3) + pd.offsets.MonthEnd(0)).date()
    when, source = None, None
    try:
        cal = t.calendar or {}
    except Exception:  # noqa: BLE001
        cal = {}
    for d in (cal.get("Earnings Date") or []):
        d = d if isinstance(d, date) else None
        if d and d >= today - pd.Timedelta(days=1).to_pytimedelta() and d > end:
            when, source = d, "calendar"
            break
    if when is None and inr:
        when, source = end + pd.Timedelta(days=45).to_pytimedelta(), "rule"  # Indian listed companies must report within 45 days of the quarter end
    n = lambda v: None if v is None or v != v else float(v)  # noqa: E731
    eps = {"avg": n(cal.get("Earnings Average")), "low": n(cal.get("Earnings Low")), "high": n(cal.get("Earnings High"))}
    rev = {"avg": n(cal.get("Revenue Average")), "low": n(cal.get("Revenue Low")), "high": n(cal.get("Revenue High"))}
    extra = {}
    try:
        ee = t.earnings_estimate
        if ee is not None and "0q" in ee.index:
            r = ee.loc["0q"]
            extra.update(eps_year_ago=n(r.get("yearAgoEps")), eps_growth=n(r.get("growth")), analysts=int(r.get("numberOfAnalysts")) if n(r.get("numberOfAnalysts")) is not None else None)
            for k in ("avg", "low", "high"):
                eps[k] = eps[k] if eps[k] is not None else n(r.get(k))
        re_ = t.revenue_estimate
        if re_ is not None and "0q" in re_.index:
            r = re_.loc["0q"]
            extra.update(rev_year_ago=n(r.get("yearAgoRevenue")), rev_growth=n(r.get("growth")))
            for k in ("avg", "low", "high"):
                rev[k] = rev[k] if rev[k] is not None else n(r.get(k))
    except Exception:  # noqa: BLE001
        pass
    shares = n(info.get("sharesOutstanding"))
    profit_est = round(eps["avg"] * shares / div, 1) if eps["avg"] is not None and shares else None
    # dividends
    dv = {"annual_rate": n(info.get("dividendRate")), "yield_pct": n(info.get("dividendYield")),
          "payout_pct": None if n(info.get("payoutRatio")) is None else round(info["payoutRatio"] * 100, 1), "history": [], "next_ex_date": None, "next_pay_date": None}
    try:
        for ts, amt in t.dividends.tail(3).items():
            dv["history"].append({"date": ts.date().isoformat(), "amount": round(float(amt), 2)})
    except Exception:  # noqa: BLE001
        pass
    for key, field in (("Ex-Dividend Date", "next_ex_date"), ("Dividend Date", "next_pay_date")):
        v = cal.get(key)
        if isinstance(v, date) and v >= today:
            dv[field] = v.isoformat()
    qn, span = _qparts(pd.Timestamp(end), inr)
    row = {"label": _qlabel(pd.Timestamp(end), inr), "end": end.isoformat(), "short": pd.Timestamp(end).strftime("%b %Y"), "qn": qn, "span": span, "upcoming": True, "missing": False,
           "revenue": None if rev["avg"] is None else round(rev["avg"] / div, 1), "net_income": profit_est, "op_margin": None, "net_margin": None,
           "rev_yoy": None if extra.get("rev_growth") is None else round(extra["rev_growth"] * 100, 1), "profit_yoy": None, "rev_qoq": None, "profit_qoq": None}
    detail = {"date": when.isoformat() if when else None, "days": (when - today).days if when else None, "source": source, "quarter_end": end.isoformat(),
              "eps": eps, "revenue": {k: None if v is None else round(v / div, 1) for k, v in rev.items()}, "profit_estimate": profit_est,
              "currency": sym_cur, "dividend": dv, **{k: (round(v / div, 1) if k == "rev_year_ago" and v is not None else v) for k, v in extra.items()}}
    if rev["avg"] is None and eps["avg"] is None and when is None:
        return None
    return {"row": row, "detail": detail}


def _row_dates(df, *names):
    if df is None or getattr(df, "empty", True):
        return {}
    for n in names:
        if n in df.index:
            return {c: _num(df.loc[n, c]) for c in df.columns}
    return {}


def _with_upcoming(q, t, info, qinc, div, cur):
    if not q:
        return q
    try:
        last_end = max(d for d, v in _row_dates(qinc, "Total Revenue", "Operating Revenue").items() if v is not None)
        up = _upcoming(t, info, last_end, div, cur == "INR", "₹" if cur == "INR" else "$")
    except Exception:  # noqa: BLE001
        up = None
    q["upcoming"] = up["detail"] if up else None
    if up:
        q["rows"].append(up["row"])
    return q


def _build(symbol: str) -> dict:
    t = yf.Ticker(symbol)
    try:
        info = t.get_info() or {}
    except Exception:  # noqa: BLE001
        info = {}
    try:
        inc, bal, cf = t.income_stmt, t.balance_sheet, t.cashflow
    except Exception:  # noqa: BLE001
        inc = bal = cf = None
    try:
        qinc = t.quarterly_income_stmt
    except Exception:  # noqa: BLE001
        qinc = None
    cur = info.get("financialCurrency") or info.get("currency") or "INR"
    div, unit = (1e7, "₹ crore") if cur == "INR" else (1e6, f"{cur} million")
    rev = _row(inc, "Total Revenue", "Operating Revenue")
    ni = _row(inc, "Net Income", "Net Income Common Stockholders")
    opi = _row(inc, "Operating Income", "EBIT")
    ebitda = _row(inc, "EBITDA", "Normalized EBITDA")
    cost = _row(inc, "Cost Of Revenue", "Reconciled Cost Of Revenue")
    intr = _row(inc, "Interest Expense", "Interest Expense Non Operating")
    tax = _row(inc, "Tax Provision")
    debt = _row(bal, "Total Debt")
    eq = _row(bal, "Stockholders Equity", "Common Stock Equity")
    ocf = _row(cf, "Operating Cash Flow", "Cash Flow From Continuing Operating Activities")
    fcf = _row(cf, "Free Cash Flow")
    yrs = sorted(set(rev) | set(ni))[-4:]

    def sc(d, y):
        v = d.get(y)
        return None if v is None else round(v / div, 1)

    years = [{"year": y, "revenue": sc(rev, y), "net_income": sc(ni, y), "operating_income": sc(opi, y), "ebitda": sc(ebitda, y), "debt": sc(debt, y),
              "equity": sc(eq, y), "ocf": sc(ocf, y), "fcf": sc(fcf, y)} for y in yrs]
    for y in years:
        y["net_margin"] = round(y["net_income"] / y["revenue"] * 100, 1) if y["net_income"] is not None and y["revenue"] else None

    n = len(years) - 1
    first, last = (years[0], years[-1]) if years else ({}, {})
    ly = yrs[-1] if yrs else None
    m = {
        "revenue_cagr": cagr(first.get("revenue"), last.get("revenue"), n) if years else None,
        "profit_cagr": cagr(first.get("net_income"), last.get("net_income"), n) if years else None,
        "ebitda_cagr": cagr(first.get("ebitda"), last.get("ebitda"), n) if years else None,
        "span_years": n,
        "net_margin": last.get("net_margin"),
        "roe": round(info["returnOnEquity"] * 100, 1) if _num(info.get("returnOnEquity")) is not None else None,
        "debt_to_equity": round(last["debt"] / last["equity"] * 100, 1) if years and last.get("debt") is not None and last.get("equity") else (round(info["debtToEquity"], 1) if _num(info.get("debtToEquity")) is not None else None),
        "ocf_to_profit": round(last["ocf"] / last["net_income"], 2) if years and last.get("ocf") is not None and last.get("net_income") and last["net_income"] > 0 else None,
        "pe": _num(info.get("trailingPE")),
        "market_cap": _num(info.get("marketCap")) and round(info["marketCap"] / div, 0),
        "dividend_yield": _num(info.get("dividendYield")),
    }
    fin = (info.get("sector") or "") == "Financial Services"
    if fin:  # a bank's deposits and loans are its raw material: debt, margin on sales and cash flow say nothing useful
        m["debt_to_equity"] = m["ocf_to_profit"] = m["net_margin"] = None
    m["financial"] = fin
    rating = rate(m)

    # where each 100 of sales went in the latest year (a pie)
    split = None
    if ly and rev.get(ly):
        r = rev[ly]
        parts = [("Cost of goods", cost.get(ly)), ("Interest", abs(intr[ly]) if intr.get(ly) is not None else None), ("Tax", tax.get(ly)), ("Net profit", ni.get(ly))]
        got = [(k, v) for k, v in parts if v is not None and v > 0]
        other = r - sum(v for _, v in got)
        if got and other > 0:
            split = [{"name": k, "value": round(v / r * 100, 1)} for k, v in got] + [{"name": "Other costs", "value": round(other / r * 100, 1)}]

    ins = _num(info.get("heldPercentInsiders"))
    inst = _num(info.get("heldPercentInstitutions"))
    holders = None
    if ins is not None or inst is not None:
        a, b = round((ins or 0) * 100, 1), round((inst or 0) * 100, 1)
        holders = [{"name": "Promoters / insiders", "value": a}, {"name": "Institutions", "value": b}, {"name": "Public and others", "value": max(0, round(100 - a - b, 1))}]

    summary = info.get("longBusinessSummary") or ""
    founded = re.search(r"(?:incorporated|founded|established)\s+(?:in\s+)?(\d{4})", summary)
    name = info.get("longName") or info.get("shortName") or symbol
    return {
        "symbol": symbol, "name": name, "currency_unit": unit,
        "profile": {
            "summary": summary, "city": info.get("city"), "state": info.get("state"), "country": info.get("country"),
            "sector": info.get("sector"), "industry": info.get("industry"), "employees": info.get("fullTimeEmployees"),
            "website": info.get("website"), "founded": int(founded.group(1)) if founded else None,
            "officers": [{"name": (o.get("name") or "").replace("  ", " ").strip(), "title": o.get("title")} for o in (info.get("companyOfficers") or [])[:6]],
        },
        "quarterly": _with_upcoming(quarters(qinc, div, cur == "INR"), t, info, qinc, div, cur),
        "holders": holders, "years": years, "metrics": m, "sales_split": split, "rating": rating,
        "capital": ([{"name": "Debt", "value": last["debt"]}, {"name": "Shareholders' equity", "value": last["equity"]}] if years and last.get("debt") is not None and last.get("equity") else None),
        "outlook": outlook(name, m, rating, years),
    }


def get_company(symbol: str) -> dict:
    return market._cached(("company", symbol), 86400, lambda: _build(symbol))
