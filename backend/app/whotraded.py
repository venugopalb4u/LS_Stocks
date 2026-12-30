"""Who traded on a volume-spike day.

NSE does not publish who bought a day's volume, so the answer is built from what it does publish:
- bulk and block deals (a client named when one trade, or the day's trades by it, reach 0.5% of the company's shares, or a block window trade),
- the day's delivery % (how much of the volume was taken home rather than squared off the same day),
- company announcements around the day, and the latest promoter holding.
Most spikes are NOT explained by a named buyer, and the answer says so."""
from __future__ import annotations

import csv
import io
import re
from datetime import date, datetime, timedelta

import httpx

from . import fiideals, ipos, market

BHAV = "https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{:%d%m%Y}.csv"
# a client with one of these in its name is a trading firm (a market maker or algo shop), not an investor
_TRADERS = ("TRADING", "QUANT", "ALGO", "RESEARCH", "MICROCURVES", "JUMP ", "GRAVITON", "TOWER ", "OPTIVER", "IMC ", "HRT ", "CITADEL", "DE SHAW",
            "SECURITIES LLP", "QE SECURITIES", "ALPHAGREP", "NK SECURITIES", "FINANCIAL INDIA", "MARKETS LLP", "VIRTU", "FLOW TRADERS")
_NOISE = ("newspaper publication", "trading window", "compliance certificate", "certificate under", "loss of share certificate", "analysts/institutional")  # routine filings
CHURN = 0.10  # a client whose net is under 10% of what it bought plus sold is round-tripping: buying and selling the same shares


def _d(s: str) -> str:
    return datetime.strptime(s, "%Y-%m-%d").strftime("%d-%m-%Y")


def _trader(name: str) -> bool:
    n = f" {name.upper()} "
    return any(k in n for k in _TRADERS)


def _deals(code: str, day: date) -> list[dict]:
    """Every bulk and block deal in the stock on that day, as NSE lists them."""
    out = []
    for kind, opt in (("bulk", "bulk_deals"), ("block", "block_deals")):
        try:
            data = ipos._nse(f"historicalOR/bulk-block-short-deals?optionType={opt}&symbol={code}&from={_d(day.isoformat())}&to={_d(day.isoformat())}")
        except RuntimeError:
            continue
        for r in (data or {}).get("data") or []:
            try:
                out.append({"kind": kind, "client": str(r["BD_CLIENT_NAME"]).strip(), "side": str(r["BD_BUY_SELL"]).upper(),
                            "qty": int(float(r["BD_QTY_TRD"])), "price": float(r["BD_TP_WATP"])})
            except (KeyError, TypeError, ValueError):
                continue
    return out


def _clients(deals: list[dict]) -> list[dict]:
    """One row per client: what it bought and sold, its net, and whether that is a round trip."""
    by: dict[str, dict] = {}
    for x in deals:
        a = by.setdefault(x["client"], {"client": x["client"], "buy_qty": 0, "sell_qty": 0, "buy_val": 0.0, "sell_val": 0.0, "kinds": set()})
        k = "buy" if x["side"] == "BUY" else "sell"
        a[f"{k}_qty"] += x["qty"]
        a[f"{k}_val"] += x["qty"] * x["price"]
        a["kinds"].add(x["kind"])
    rows = []
    for a in by.values():
        gross = a["buy_qty"] + a["sell_qty"]
        net = a["buy_qty"] - a["sell_qty"]
        churn = gross > 0 and abs(net) < gross * CHURN
        who = fiideals.who_is(a["client"])  # 'fii' / 'dii' / None
        kind = who or ("trading" if churn or _trader(a["client"]) else "other")
        rows.append({"client": a["client"], "kind": kind, "churn": churn, "deal": "/".join(sorted(a["kinds"])),
                     "buy_qty": a["buy_qty"], "sell_qty": a["sell_qty"], "net_qty": net,
                     "buy_avg": round(a["buy_val"] / a["buy_qty"], 2) if a["buy_qty"] else None,
                     "sell_avg": round(a["sell_val"] / a["sell_qty"], 2) if a["sell_qty"] else None,
                     "net_cr": round((a["buy_val"] - a["sell_val"]) / 1e7, 2), "gross_cr": round((a["buy_val"] + a["sell_val"]) / 1e7, 2)})
    rows.sort(key=lambda r: -r["gross_cr"])
    return rows


def _bhav(day: date) -> dict[str, dict] | None:
    """The day's NSE bhavcopy with delivery: {symbol: {...}}; None when the file is not published (today before evening, a holiday)."""
    def go():
        try:
            r = httpx.get(BHAV.format(day), headers={"User-Agent": "Mozilla/5.0"}, timeout=40, follow_redirects=True)
        except httpx.HTTPError:
            return None
        if r.status_code != 200:
            return None
        out = {}
        for row in csv.DictReader(io.StringIO(r.text), skipinitialspace=True):
            row = {(k or "").strip(): (v or "").strip() for k, v in row.items()}
            if row.get("SERIES") != "EQ":
                continue
            try:
                out[row["SYMBOL"]] = {"volume": int(float(row["TTL_TRD_QNTY"])), "trades": int(float(row["NO_OF_TRADES"])),
                                      "deliv_pct": float(row["DELIV_PER"]), "prev": float(row["PREV_CLOSE"]), "close": float(row["CLOSE_PRICE"]),
                                      "high": float(row["HIGH_PRICE"]), "low": float(row["LOW_PRICE"])}
            except (KeyError, ValueError):
                continue
        return out or None
    ttl = 86400 if day < date.today() - timedelta(days=1) else 900
    return market._cached(("bhav", day.isoformat()), ttl, go)


def _announcements(code: str, day: date) -> list[dict]:
    try:
        data = ipos._nse(f"corporate-announcements?index=equities&symbol={code}&from_date={_d((day - timedelta(days=4)).isoformat())}&to_date={_d((day + timedelta(days=1)).isoformat())}")
    except RuntimeError:
        return []
    out = []
    for r in data if isinstance(data, list) else []:
        if any(k in str(r.get("desc") or "").lower() for k in _NOISE):
            continue
        out.append({"date": str(r.get("an_dt") or "")[:11], "title": str(r.get("desc") or "").strip(), "text": re.sub(r"\s+", " ", str(r.get("attchmntText") or "")).strip()[:220]})
    return out[:6]


def _promoter(code: str) -> dict | None:
    """Promoter and public holding in the last two quarters (the only split NSE's public data gives; fund holdings are in the AMCs' own disclosures)."""
    try:
        d = (ipos._nse(f"top-corp-info?symbol={code}&market=equities") or {}).get("shareholdings_patterns", {}).get("data") or {}
    except RuntimeError:
        return None
    rows = []
    for q, items in d.items():
        vals = {}
        for it in items:
            for k, v in it.items():
                try:
                    vals[k] = float(str(v).strip())
                except ValueError:
                    pass
        if "Promoter & Promoter Group" in vals:
            rows.append((datetime.strptime(q, "%d-%b-%Y").date(), vals))
    rows.sort()
    if not rows:
        return None
    last, prev = rows[-1], (rows[-2] if len(rows) > 1 else None)
    return {"quarter": last[0].isoformat(), "promoter": last[1]["Promoter & Promoter Group"], "public": last[1].get("Public"),
            "promoter_change": round(last[1]["Promoter & Promoter Group"] - prev[1]["Promoter & Promoter Group"], 2) if prev else None}


def _day_facts(symbol: str, day: date) -> dict:
    """Volume, how many times the usual, and the price move of that day (NSE's own file first, Yahoo's history otherwise)."""
    code = symbol.removesuffix(".NS")
    facts: dict = {"volume": None, "ratio": None, "change_pct": None, "close": None, "deliv_pct": None, "trades": None}
    b = (_bhav(day) or {}).get(code)
    if b:
        facts.update(volume=b["volume"], trades=b["trades"], deliv_pct=b["deliv_pct"], close=b["close"],
                     change_pct=round((b["close"] / b["prev"] - 1) * 100, 2) if b["prev"] else None)
    try:
        h = market.fetch_history(symbol, "1d")
        idx = [i for i, t in enumerate(h.index) if t.date() == day]
        if idx:
            i = idx[0]
            vols = h["volume"].iloc[max(0, i - 20):i]
            avg = float(vols.mean()) if len(vols) >= 5 else 0.0
            v = facts["volume"] or float(h["volume"].iloc[i])
            facts["volume"] = int(v)
            facts["avg_volume"] = int(avg) if avg else None
            facts["ratio"] = round(v / avg, 1) if avg else None
            if facts["change_pct"] is None and i > 0:
                facts["change_pct"] = round((float(h["close"].iloc[i]) / float(h["close"].iloc[i - 1]) - 1) * 100, 2)
                facts["close"] = round(float(h["close"].iloc[i]), 2)
    except Exception:  # noqa: BLE001 - history is a bonus here
        pass
    return facts


def _cr(v: float) -> str:
    return f"₹{abs(v):,.1f} Cr" if abs(v) >= 0.1 else f"₹{abs(v) * 100:,.0f} lakh"


def _read(code: str, day: date, clients: list[dict], facts: dict, news: list[dict]) -> tuple[str, list[str]]:
    """A one-line lean and the sentences behind it, in plain words."""
    notes: list[str] = []
    vol = facts.get("volume") or 0
    if not clients:
        lean = "none"
        notes.append(f"NSE reported no bulk or block deal in {code} on {day:%d %b}. NSE does not name buyers below those limits, so the volume came from many small participants nobody can list.")
    else:
        trading = [c for c in clients if c["kind"] == "trading"]
        others = [c for c in clients if c["kind"] != "trading"]
        t_gross = sum(c["gross_cr"] for c in trading)
        t_net = sum(c["net_cr"] for c in trading)
        o_net = sum(c["net_cr"] for c in others)
        o_gross = sum(c["gross_cr"] for c in others)
        if trading:
            names = ", ".join(c["client"].title() for c in trading[:3]) + (f" and {len(trading) - 3} more" if len(trading) > 3 else "")
            notes.append(f"Trading firms ({names}) bought and sold {_cr(t_gross / 2)} each way and ended almost flat (net {'+' if t_net >= 0 else '-'}{_cr(t_net)}). That is round-trip trading, not new holders.")
        if others:
            buyers = sorted((c for c in others if c["net_cr"] > 0), key=lambda c: -c["net_cr"])
            sellers = sorted((c for c in others if c["net_cr"] < 0), key=lambda c: c["net_cr"])
            if buyers:
                notes.append("Net bought: " + "; ".join(f"{c['client'].title()} {_cr(c['net_cr'])}" for c in buyers[:3]) + ".")
            if sellers:
                notes.append("Net sold: " + "; ".join(f"{c['client'].title()} {_cr(c['net_cr'])}" for c in sellers[:3]) + ".")
        bought = sum(c["buy_qty"] for c in clients)
        if vol and bought:
            notes.append(f"Named clients bought {bought / vol * 100:.1f}% of the day's {vol / 1e5:,.1f} lakh shares and sold {sum(c['sell_qty'] for c in clients) / vol * 100:.1f}%. The rest was traded by buyers and sellers NSE does not name.")
        if trading and t_gross >= 0.7 * (t_gross + o_gross) and abs(o_net) < 0.3 * max(t_gross, 1):
            lean = "churn"
        elif others and any(c["net_cr"] > 0 for c in others) and any(c["net_cr"] < 0 for c in others) and abs(o_net) < 0.1 * o_gross:
            lean = "transfer"
            notes.append("Their buys and sells match almost exactly, so this looks like one holder moving shares between its own accounts, not new money coming in.")
        elif o_net > 0.5 and o_net >= 0.25 * o_gross:  # over Rs 50 lakh net, and a real part of what they traded
            lean = "buying"
        elif o_net < -0.5 and -o_net >= 0.25 * o_gross:
            lean = "selling"
        else:
            lean = "mixed"
    d = facts.get("deliv_pct")
    if d is not None:
        what = "so almost all of the volume was squared off the same day: day traders and trading firms, not investors taking shares home" if d < 25 else \
            "so most of the volume was squared off the same day, with some investor buying" if d < 40 else \
            "so a fair share was taken home by investors" if d < 55 else "so most of the volume was taken home, which points to investors, not day traders"
        notes.append(f"Delivery was {d:.1f}%, {what}.")
    if news:
        notes.append("Company news near the day: " + "; ".join(f"{n['title']} ({n['date']})" for n in news[:3]) + ".")
    elif clients or d is not None:
        notes.append("NSE listed no company announcement in the days around it, so the move was not tied to a filing.")
    return lean, notes


LEAN_TEXT = {"none": "No named deal", "churn": "Mostly trading-firm churn", "transfer": "Shares moved between accounts", "buying": "Net buying by named investors",
             "selling": "Net selling by named investors", "mixed": "Mixed named deals"}


def who_traded(symbol: str, day: date) -> dict:
    code = symbol.removesuffix(".NS")
    ttl = 600 if day >= date.today() - timedelta(days=1) else 21600

    def go():
        clients = _clients(_deals(code, day))
        facts = _day_facts(symbol, day)
        news = _announcements(code, day)
        lean, notes = _read(code, day, clients, facts, news)
        return {"symbol": symbol, "code": code, "date": day.isoformat(), "lean": lean, "lean_text": LEAN_TEXT[lean], "notes": notes,
                "clients": clients, "facts": facts, "news": news, "holding": _promoter(code)}
    return market._cached(("who", symbol, day.isoformat()), ttl, go)
