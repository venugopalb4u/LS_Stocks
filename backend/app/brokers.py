"""Broker registry: log in with Upstox, Angel One or Fyers and the app uses whichever you are connected to.

If more than one is connected, the one you picked (top-bar button) serves prices and candles, else the latest login.
Option-chain data is Upstox-only for now (see options.py).
"""
from . import angelone, fyers, upstox

PROVIDERS = {m.NAME: m for m in (upstox, angelone, fyers)}


def get(name: str):
    if name not in PROVIDERS:
        raise KeyError(name)
    return PROVIDERS[name]


def statuses() -> list[dict]:
    return [m.status() for m in PROVIDERS.values()]


def preferred() -> str:
    from .db import kv_get
    return kv_get("broker_pref", "") or ""


def prefer(name: str) -> None:
    from .db import kv_set
    kv_set("broker_pref", name)


def active():
    """The broker you picked if it is connected, else the connected one that logged in last, or None."""
    if upstox.user_active():
        return upstox  # a subscriber with their own Upstox login: their data comes from it
    live = [m for m in PROVIDERS.values() if m.connected()]
    for m in live:
        if m.NAME == preferred():
            return m
    return max(live, key=lambda m: m.saved_at()) if live else None


def label() -> str:
    a = active()
    return a.LABEL if a else ""
