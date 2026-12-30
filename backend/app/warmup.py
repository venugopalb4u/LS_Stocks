"""Keeps the slow pages ready: the volume scan, the FII / DII deal files (saved every day they are published) and the brokerage ratings."""
import asyncio
import logging

log = logging.getLogger("warmup")


def _once() -> None:
    from . import fiideals, newopps, pulse, ratings
    for name, fn in (("scan", lambda: newopps.scan([])), ("deals", fiideals.deals), ("ratings", ratings.latest), ("flows", pulse.record_flows)):
        try:
            fn()
        except Exception:  # noqa: BLE001 - one source failing must not stop the others
            log.exception("warm-up of %s failed", name)


async def loop() -> None:
    await asyncio.sleep(20)  # let the app start first
    while True:
        await asyncio.to_thread(_once)
        await asyncio.sleep(540)  # a little under the 10 minute cache, so it never goes cold
