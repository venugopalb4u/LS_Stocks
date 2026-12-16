/** RSI / MACD computed in the browser so the period and levels can be changed live. Same maths as backend/app/indicators.py. */

export interface IndSettings {
  showRsi: boolean
  rsiPeriod: number
  rsiHigh: number // overbought line
  rsiLow: number // oversold line
  showMacd: boolean
  macdFast: number
  macdSlow: number
  macdSignal: number
}

export const DEFAULT_IND: IndSettings = {
  showRsi: true, rsiPeriod: 14, rsiHigh: 70, rsiLow: 30,
  showMacd: true, macdFast: 12, macdSlow: 26, macdSignal: 9,
}

const KEY = 'ls-indicator-settings'

export function loadInd(): IndSettings {
  try { return { ...DEFAULT_IND, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULT_IND }
}
export function saveInd(s: IndSettings) { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode */ } }

/** Wilder's RSI (pandas ewm alpha=1/n, adjust=False, min_periods=n). */
export function rsiSeries(close: number[], n: number): (number | null)[] {
  const out: (number | null)[] = close.map(() => null)
  if (close.length <= n) return out
  const a = 1 / n
  let ag = 0, al = 0
  for (let i = 1; i < close.length; i++) {
    const d = close[i] - close[i - 1]
    const g = Math.max(d, 0), l = Math.max(-d, 0)
    if (i === 1) { ag = g; al = l } else { ag = (1 - a) * ag + a * g; al = (1 - a) * al + a * l }
    if (i >= n) out[i] = al === 0 ? (ag > 0 ? 100 : null) : 100 - 100 / (1 + ag / al)
  }
  return out
}

function ema(x: number[], n: number): number[] {
  const a = 2 / (n + 1)
  const out: number[] = []
  x.forEach((v, i) => out.push(i === 0 ? v : (1 - a) * out[i - 1] + a * v))
  return out
}

export function macdSeries(close: number[], fast: number, slow: number, signal: number) {
  const ef = ema(close, fast), es = ema(close, slow)
  const line = close.map((_, i) => ef[i] - es[i])
  const sig = ema(line, signal)
  return { line, signal: sig, hist: line.map((v, i) => v - sig[i]) }
}

/** Returns an error message per field, or an empty object when the values are usable. */
export function validateRsi(v: { rsiPeriod: unknown; rsiHigh: unknown; rsiLow: unknown }): Record<string, string> {
  const e: Record<string, string> = {}
  const p = Number(v.rsiPeriod), hi = Number(v.rsiHigh), lo = Number(v.rsiLow)
  if (!Number.isInteger(p) || p < 2 || p > 100) e.rsiPeriod = 'Whole number from 2 to 100'
  if (!Number.isFinite(hi) || hi < 2 || hi > 99) e.rsiHigh = 'Number from 2 to 99'
  if (!Number.isFinite(lo) || lo < 1 || lo > 98) e.rsiLow = 'Number from 1 to 98'
  if (!e.rsiHigh && !e.rsiLow && lo >= hi) e.rsiLow = 'Must be below the overbought level'
  return e
}

export function validateMacd(v: { macdFast: unknown; macdSlow: unknown; macdSignal: unknown }): Record<string, string> {
  const e: Record<string, string> = {}
  const f = Number(v.macdFast), s = Number(v.macdSlow), g = Number(v.macdSignal)
  if (!Number.isInteger(f) || f < 2 || f > 100) e.macdFast = 'Whole number from 2 to 100'
  if (!Number.isInteger(s) || s < 3 || s > 200) e.macdSlow = 'Whole number from 3 to 200'
  if (!Number.isInteger(g) || g < 2 || g > 100) e.macdSignal = 'Whole number from 2 to 100'
  if (!e.macdFast && !e.macdSlow && f >= s) e.macdFast = 'Must be below the slow period'
  return e
}

/** Plain-language reading of the latest RSI value. */
export function rsiReading(v: number | null, hi: number, lo: number): { tone: 'up' | 'down' | ''; text: string } {
  if (v === null) return { tone: '', text: 'Not enough bars yet to calculate RSI.' }
  const r = v.toFixed(1)
  if (v >= hi) return { tone: 'down', text: `RSI ${r} is above ${hi} (overbought): price has run up fast. Avoid chasing; consider booking profit or waiting for a dip, mainly if price is at resistance.` }
  if (v <= lo) return { tone: 'up', text: `RSI ${r} is below ${lo} (oversold): price has fallen fast. A bounce is possible; wait for a turn up (green candle, RSI rising) before buying.` }
  if (v >= hi - 8) return { tone: '', text: `RSI ${r} is strong but ${(hi - v).toFixed(1)} points below ${hi}. The uptrend is intact; new buying here carries more risk of a pullback.` }
  if (v <= lo + 8) return { tone: '', text: `RSI ${r} is weak and ${(v - lo).toFixed(1)} points above ${lo}. Selling pressure is high; a bounce may be near.` }
  return { tone: '', text: `RSI ${r} is in the neutral zone (${lo} to ${hi}): momentum gives no strong signal, so lean on trend and support/resistance.` }
}

/** Plain-language reading of the latest MACD values. */
export function macdReading(m: number | undefined, s: number | undefined, h: number[]): { tone: 'up' | 'down' | ''; text: string } {
  if (m === undefined || s === undefined) return { tone: '', text: 'Not enough bars yet to calculate MACD.' }
  const last = h[h.length - 1], prev = h[h.length - 2]
  const above = m > s
  const zero = m > 0 ? 'above zero' : 'below zero'
  const crossed = prev !== undefined && prev * last < 0
  const shrinking = prev !== undefined && Math.abs(last) < Math.abs(prev)
  if (crossed) {
    return above
      ? { tone: 'up', text: `MACD just crossed above its signal line (${zero}): a bullish crossover, an early buy signal if the trend agrees.` }
      : { tone: 'down', text: `MACD just crossed below its signal line (${zero}): a bearish crossover, a warning to sell or avoid new buys.` }
  }
  if (above) return { tone: 'up', text: `MACD ${m.toFixed(2)} is above its signal ${s.toFixed(2)} and ${zero}: bullish momentum${shrinking ? ', but the histogram is shrinking, so the push is fading' : ' and still building'}.` }
  return { tone: 'down', text: `MACD ${m.toFixed(2)} is below its signal ${s.toFixed(2)} and ${zero}: bearish momentum${shrinking ? ', but the histogram is shrinking, so selling may be easing' : ' and still building'}.` }
}
