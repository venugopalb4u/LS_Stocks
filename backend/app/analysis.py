"""Builds the full analysis (both signals plus news, events, sector) for one symbol."""
from fastapi import HTTPException

from . import events as events_mod
from . import market, news as news_mod, sectors, signals


def analyze(symbol: str) -> dict:
    def go():
        profile = market.get_profile(symbol)
        daily = market.fetch_history(symbol, "1d")
        if len(daily) < 60:
            raise HTTPException(404, f"Not enough history for {symbol}")
        weekly = market.fetch_history(symbol, "1wk")
        items = news_mod.fetch_news(symbol, profile["name"])
        sent = news_mod.aggregate_sentiment(items)
        evs = events_mod.fetch_events(symbol)
        sec = sectors.stock_vs_sector(symbol)
        prev = market.previous_session_hlc(symbol)
        prev_hlc = prev[:3] if prev else None
        swing = signals.swing_signal(daily, prev_hlc, sent["score"], sent["count"], sec,
                                     events_mod.days_to_earnings(evs))
        long_ = signals.long_term_signal(daily, weekly, profile, sent["score"], sent["count"], sec)
        return {"symbol": symbol, "name": profile["name"], "swing": swing, "long_term": long_,
                "news": sent, "events": evs, "sector": sec}

    return market._cached(("analysis", symbol), 60, go)
