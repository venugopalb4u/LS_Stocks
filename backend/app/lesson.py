"""Education mode: says what each indicator is and what it reads now. Deliberately no verdict, no price levels to act on,
and nothing about where the price may go: every sentence describes what has already happened."""
from . import indicators as ind


def _last(s) -> float | None:
    v = s.dropna()
    return float(v.iloc[-1]) if len(v) else None


def lessons(df) -> list[dict]:
    """df: daily OHLCV. Each entry: name, what (the idea), value (now), reading (what that value describes)."""
    c = df["close"]
    last = float(c.iloc[-1])
    out: list[dict] = []

    def add(key, name, what, value, reading):
        out.append({"key": key, "name": name, "what": what, "value": value, "reading": reading})

    for n in (20, 50, 200):
        a = _last(ind.sma(c, n))
        if a:
            gap = (last / a - 1) * 100
            add(f"sma{n}", f"Moving average ({n} days)",
                f"The average closing price of the last {n} days. It smooths daily noise so the direction of the past {n} days is easier to see.",
                f"{a:,.2f}", f"The last close, {last:,.2f}, is {abs(gap):.1f}% {'above' if gap >= 0 else 'below'} this average.")
    r = _last(ind.rsi(c))
    if r is not None:
        zone = ("above 70, the area chart readers call overbought: recent rises have been much larger than recent falls" if r > 70 else
                "below 30, the area chart readers call oversold: recent falls have been much larger than recent rises" if r < 30 else
                "between 30 and 70: neither rises nor falls have strongly dominated lately")
        add("rsi", "RSI (14)", "Relative Strength Index compares the size of recent gains with recent losses on a 0 to 100 scale.",
            f"{r:.1f}", f"It is {zone}.")
    line, sig, hist = ind.macd(c)
    m, s = _last(line), _last(sig)
    if m is not None and s is not None:
        add("macd", "MACD (12, 26, 9)", "The gap between a faster and a slower average, compared with its own 9-day average (the signal line).",
            f"{m:.2f} vs signal {s:.2f}",
            f"The MACD line is {'above' if m >= s else 'below'} its signal line and {'above' if m >= 0 else 'below'} zero, "
            f"so the shorter average has been {'higher' if m >= 0 else 'lower'} than the longer one.")
    up, mid, lo = ind.bollinger(c)
    u, low = _last(up), _last(lo)
    if u and low and u > low:
        pos = (last - low) / (u - low) * 100
        where = "above the upper band" if pos > 100 else "below the lower band" if pos < 0 else f"{pos:.0f}% of the way from the lower band to the upper"
        add("bb", "Bollinger bands (20, 2)", "A 20-day average with a band two standard deviations either side. The band widens when prices swing more.",
            f"{low:,.2f} to {u:,.2f}", f"The last close is {where}.")
    atr = _last(ind.atr(df))
    if atr:
        add("atr", "Average true range (14)", "How far the price has typically moved in a day lately. A measure of how jumpy the stock is, not of direction.",
            f"{atr:,.2f}", f"A typical day's range has been about {atr / last * 100:.1f}% of the price.")
    vol = df["volume"]
    if len(vol) > 20 and vol.iloc[-21:-1].mean() > 0:
        x = float(vol.iloc[-1] / vol.iloc[-21:-1].mean())
        add("volume", "Volume", "How many shares changed hands, compared here with the average of the previous 20 days.",
            f"{int(vol.iloc[-1]):,}", f"The latest day traded {x:.1f} times the 20-day average.")
    return out
