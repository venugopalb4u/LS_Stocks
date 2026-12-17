import type { PivotType } from './api'

/** Pivot levels from one period's high/low/close (same formulas as backend/app/indicators.py). */
export function pivotLevels(type: PivotType, high: number, low: number, close: number): Record<string, number> {
  const rng = high - low
  const p = (high + low + close) / 3
  if (type === 'classic')
    return { P: p, R1: 2 * p - low, R2: p + rng, R3: high + 2 * (p - low), S1: 2 * p - high, S2: p - rng, S3: low - 2 * (high - p) }
  if (type === 'fibonacci')
    return { P: p, R1: p + 0.382 * rng, R2: p + 0.618 * rng, R3: p + rng, S1: p - 0.382 * rng, S2: p - 0.618 * rng, S3: p - rng }
  if (type === 'camarilla')
    return {
      R4: close + (rng * 1.1) / 2, R3: close + (rng * 1.1) / 4, R2: close + (rng * 1.1) / 6, R1: close + (rng * 1.1) / 12,
      S1: close - (rng * 1.1) / 12, S2: close - (rng * 1.1) / 6, S3: close - (rng * 1.1) / 4, S4: close - (rng * 1.1) / 2,
    }
  const bc = (high + low) / 2
  const tc = 2 * p - bc
  return { TC: Math.max(tc, bc), P: p, BC: Math.min(tc, bc) }
}

export interface Period { a: number; b: number; high: number; low: number; close: number }

export type PivotPeriod = 'day' | 'week' | 'month' | 'year'

/** TradingView-style "Auto": the pivot period follows the chart timeframe. */
export function autoPeriod(interval: string): PivotPeriod {
  if (interval === '1wk') return 'year'
  if (interval === '1d') return 'month'
  if (interval === '1h' || interval === '2h' || interval === '4h') return 'week'
  return 'day'
}

export const PERIOD_LABEL: Record<PivotPeriod, string> = { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }

function periodKey(t: number, unit: PivotPeriod): number {
  const sec = t + 19800 // IST
  const day = Math.floor(sec / 86400)
  if (unit === 'day') return day
  if (unit === 'week') return Math.floor((day + 3) / 7) // weeks start on Monday
  const d = new Date(sec * 1000)
  return unit === 'month' ? d.getUTCFullYear() * 12 + d.getUTCMonth() : d.getUTCFullYear()
}

/** Group bars into calendar periods (IST) and give each one's high/low/close. */
export function periods(time: number[], high: number[], low: number[], close: number[], unit: PivotPeriod): Period[] {
  const out: Period[] = []
  let key = NaN
  time.forEach((t, i) => {
    const k = periodKey(t, unit)
    if (k !== key) { out.push({ a: i, b: i, high: high[i], low: low[i], close: close[i] }); key = k }
    else {
      const p = out[out.length - 1]
      p.b = i; p.high = Math.max(p.high, high[i]); p.low = Math.min(p.low, low[i]); p.close = close[i]
    }
  })
  return out
}

const IST_OFFSET = 19800

/** The next `count` bar times after `last`: daily/weekly skip weekends, intraday stays inside 09:15-15:30 IST on trading days. */
export function futureTimes(last: number, step: number, count: number, interval: string): number[] {
  const out: number[] = []
  const isWeekend = (t: number) => { const d = new Date((t + IST_OFFSET) * 1000).getUTCDay(); return d === 0 || d === 6 }
  let t = last
  while (out.length < count) {
    t += step
    if (interval === '1d' || interval === '1wk') {
      while (isWeekend(t)) t += 86400
    } else {
      const sod = (t + IST_OFFSET) % 86400 // seconds since midnight IST
      if (sod >= 15 * 3600 + 30 * 60 || sod < 9 * 3600 + 15 * 60) {
        t += (sod >= 15 * 3600 + 30 * 60 ? 86400 : 0) - sod + 9 * 3600 + 15 * 60
      }
      while (isWeekend(t)) t += 86400
    }
    out.push(t)
  }
  return out
}

/** How many bars make about 2 trading days on each timeframe. */
export const TWO_DAYS_BARS: Record<string, number> = { '1d': 2, '1wk': 2, '1h': 14, '2h': 7, '4h': 4, '15m': 50, '5m': 150, '1m': 100 }
