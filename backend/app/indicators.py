"""Technical indicators on a pandas OHLCV frame (columns: open, high, low, close, volume)."""
import numpy as np
import pandas as pd


def sma(s: pd.Series, n: int) -> pd.Series:
    return s.rolling(n).mean()


def ema(s: pd.Series, n: int) -> pd.Series:
    return s.ewm(span=n, adjust=False).mean()


def rsi(close: pd.Series, n: int = 14) -> pd.Series:
    """Wilder's RSI."""
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / n, min_periods=n, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / n, min_periods=n, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    out = 100 - 100 / (1 + rs)
    # No losses at all in the window means RSI is 100.
    return out.where(~((avg_loss == 0) & (avg_gain > 0)), 100.0)


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9):
    line = ema(close, fast) - ema(close, slow)
    sig = ema(line, signal)
    return line, sig, line - sig


def bollinger(close: pd.Series, n: int = 20, k: float = 2.0):
    mid = sma(close, n)
    sd = close.rolling(n).std(ddof=0)
    return mid + k * sd, mid, mid - k * sd


def atr(df: pd.DataFrame, n: int = 14) -> pd.Series:
    prev_close = df["close"].shift()
    tr = pd.concat(
        [df["high"] - df["low"], (df["high"] - prev_close).abs(), (df["low"] - prev_close).abs()],
        axis=1,
    ).max(axis=1)
    return tr.ewm(alpha=1 / n, min_periods=n, adjust=False).mean()


def pivot_levels(high: float, low: float, close: float) -> dict:
    """Classic, Fibonacci, Camarilla and CPR levels from the previous period's H/L/C."""
    rng = high - low
    p = (high + low + close) / 3

    classic = {
        "P": p,
        "R1": 2 * p - low, "R2": p + rng, "R3": high + 2 * (p - low),
        "S1": 2 * p - high, "S2": p - rng, "S3": low - 2 * (high - p),
    }
    fib = {
        "P": p,
        "R1": p + 0.382 * rng, "R2": p + 0.618 * rng, "R3": p + rng,
        "S1": p - 0.382 * rng, "S2": p - 0.618 * rng, "S3": p - rng,
    }
    cam = {
        "R4": close + rng * 1.1 / 2, "R3": close + rng * 1.1 / 4,
        "R2": close + rng * 1.1 / 6, "R1": close + rng * 1.1 / 12,
        "S1": close - rng * 1.1 / 12, "S2": close - rng * 1.1 / 6,
        "S3": close - rng * 1.1 / 4, "S4": close - rng * 1.1 / 2,
    }
    bc = (high + low) / 2
    tc = 2 * p - bc
    cpr = {"TC": max(tc, bc), "P": p, "BC": min(tc, bc)}
    return {
        k: {n: round(float(v), 2) for n, v in d.items()}
        for k, d in {"classic": classic, "fibonacci": fib, "camarilla": cam, "cpr": cpr}.items()
    }


def _clean(s: pd.Series) -> list:
    return [None if pd.isna(v) else round(float(v), 4) for v in s]


def compute_all(df: pd.DataFrame) -> dict:
    """All indicator series aligned to df's rows (None where not yet defined)."""
    c = df["close"]
    macd_line, macd_sig, macd_hist = macd(c)
    bb_up, bb_mid, bb_lo = bollinger(c)
    return {
        "sma20": _clean(sma(c, 20)),
        "sma50": _clean(sma(c, 50)),
        "sma100": _clean(sma(c, 100)),
        "sma200": _clean(sma(c, 200)),
        "ema20": _clean(ema(c, 20)),
        "ema50": _clean(ema(c, 50)),
        "ema100": _clean(ema(c, 100)),
        "ema200": _clean(ema(c, 200)),
        "rsi": _clean(rsi(c)),
        "macd": _clean(macd_line),
        "macd_signal": _clean(macd_sig),
        "macd_hist": _clean(macd_hist),
        "bb_upper": _clean(bb_up),
        "bb_mid": _clean(bb_mid),
        "bb_lower": _clean(bb_lo),
        "atr": _clean(atr(df)),
    }
