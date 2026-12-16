/** The period buttons under the chart: each picks a candle size that suits it and how far back to show. */
export interface Range { label: string; interval: string; sessions?: number; days?: number; title: string }

export const RANGES: Range[] = [
  { label: '1D', interval: '5m', sessions: 1, title: 'Latest trading day, 5 minute candles' },
  { label: '5D', interval: '15m', sessions: 5, title: 'Last 5 trading days, 15 minute candles' },
  { label: '1M', interval: '1h', days: 31, title: 'Last month, hourly candles' },
  { label: '3M', interval: '1d', days: 92, title: 'Last 3 months, daily candles' },
  { label: '6M', interval: '1d', days: 183, title: 'Last 6 months, daily candles' },
  { label: '1Y', interval: '1d', days: 365, title: 'Last year, daily candles' },
  { label: '5Y', interval: '1wk', days: 1826, title: 'Last 5 years, weekly candles' },
]

/** Index of the first bar inside the range. Bar times are seconds in IST wall-clock. */
export function rangeStart(time: number[], r: Range): number {
  const n = time.length
  if (!n) return 0
  if (r.sessions) {
    let i = n - 1, seen = 1
    while (i > 0) {
      if (Math.floor(time[i - 1] / 86400) !== Math.floor(time[i] / 86400) && ++seen > r.sessions) break
      i--
    }
    return i
  }
  const i = time.findIndex((t) => t >= time[n - 1] - (r.days ?? 0) * 86400)
  return Math.max(i, 0)
}
