import pandas as pd

from app import indicators as ind


def test_rsi_all_gains_is_100():
    s = pd.Series(range(1, 40), dtype=float)
    assert ind.rsi(s).iloc[-1] == 100


def test_rsi_all_losses_is_0():
    s = pd.Series(range(40, 1, -1), dtype=float)
    assert ind.rsi(s).iloc[-1] < 1


def test_rsi_in_range_on_noise():
    s = pd.Series([10, 11, 10.5, 12, 11.5, 11, 12.5, 13, 12, 12.8, 13.5, 13, 14, 13.2, 14.5, 15, 14])
    v = ind.rsi(s).dropna()
    assert ((v >= 0) & (v <= 100)).all()


def test_macd_hist_is_line_minus_signal():
    s = pd.Series(range(1, 80), dtype=float)
    line, sig, hist = ind.macd(s)
    assert abs(hist.iloc[-1] - (line.iloc[-1] - sig.iloc[-1])) < 1e-9


def test_classic_pivots_known_values():
    lv = ind.pivot_levels(110, 90, 100)["classic"]
    assert lv["P"] == 100
    assert lv["R1"] == 110 and lv["S1"] == 90
    assert lv["R2"] == 120 and lv["S2"] == 80


def test_cpr_ordering():
    cpr = ind.pivot_levels(110, 90, 105)["cpr"]
    assert cpr["TC"] >= cpr["BC"]


def test_bollinger_contains_mid():
    s = pd.Series([float(i % 7) for i in range(60)])
    up, mid, lo = ind.bollinger(s)
    assert (up.dropna() >= mid.dropna()).all() and (mid.dropna() >= lo.dropna()).all()
