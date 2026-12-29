import type { Analysis, Candles } from './api'
import { zigzag, zigzagDev } from './zigzag'

/** The same reading of the chart that you do by eye: the 6-month daily channel and the HH / HL / LH / LL swings the chart draws. */
export interface Leg { label: string; price: number; date: string; high: boolean; forming: boolean }
export type StructCall = 'BUY_PULLBACK' | 'BOUNCE' | 'HOLD' | 'WAIT' | 'AVOID' | 'SELL'
export const CALL_SHORT: Record<StructCall, string> = { BUY_PULLBACK: 'BUY DIP', BOUNCE: 'BOUNCE', HOLD: 'HOLD', WAIT: 'WAIT', AVOID: 'AVOID', SELL: 'SELL' }
export const STRUCT_CHIPS: [StructCall, string][] = [['BUY_PULLBACK', 'Buy dip'], ['BOUNCE', 'Bounce'], ['HOLD', 'Hold'], ['WAIT', 'Wait'], ['AVOID', 'Avoid'], ['SELL', 'Sell']]
export const callClass = (c: StructCall) => (c === 'BUY_PULLBACK' || c === 'HOLD' ? 'buy' : c === 'AVOID' || c === 'SELL' ? 'sell' : 'watch')

export interface Structure {
  price: number; from: string; bars: number
  swings: Leg[] // the last few, oldest first
  trend: 'up' | 'down' | 'range'
  lastHigh?: Leg; lastLow?: Leg
  channel: { slopeMonthPct: number; upper: number; lower: number; pos: number }
  pullbackPct: number | null // price against the last swing high
  aboveLowPct: number | null // price against the last swing low
  retrace: number | null // share of the last up-leg given back
  sma20: number | null; sma50: number | null; sma100: number | null
  call: StructCall
  headline: string
  points: string[]
  plan: { entryLow: number; entryHigh: number; stop: number; target: number; riskPct: number; rewardPct: number; rr: number; confirm: number | null } | null
}

const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' })
const f2 = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const last = <T,>(a: (T | null)[]): T | null => { for (let i = a.length - 1; i >= 0; i--) if (a[i] !== null && a[i] !== undefined) return a[i] as T; return null }

/** Reads the daily chart: `c` is the daily candles (the 6-month window is cut from the end). */
export function readStructure(c: Candles, mult = 2.5): Structure | null {
  const N = Math.min(c.time.length, 126)
  if (N < 30) return null
  const a = c.time.length - N
  const high = c.high.slice(a), low = c.low.slice(a), close = c.close.slice(a), time = c.time.slice(a)
  const price = close[N - 1]
  const sw = zigzag(high, low, zigzagDev(high, low, close, mult))
  const legs: Leg[] = sw.map((s, k) => ({ label: s.label || (s.high ? 'High' : 'Low'), price: s.price, date: day(time[s.i]), high: s.high, forming: k === sw.length - 1 }))
  // a low (or high) within a fraction of an average day's range of the one before is a retest, not a new higher or lower one:
  // a 2-rupee "lower low" must not turn an uptrend into a downtrend
  const atr0 = last(c.indicators.atr)
  const tol = Math.max(0.005, 0.3 * ((atr0 ?? 0) / price))
  let ph: number | null = null, pl: number | null = null
  for (const l of legs) {
    if (l.high) { if (ph !== null) l.label = l.price > ph * (1 + tol) ? 'HH' : l.price < ph * (1 - tol) ? 'LH' : 'EH'; ph = l.price }
    else { if (pl !== null) l.label = l.price > pl * (1 + tol) ? 'HL' : l.price < pl * (1 - tol) ? 'LL' : 'EL'; pl = l.price }
  }
  const highs = legs.filter((l) => l.high), lows = legs.filter((l) => !l.high)
  const lastHigh = highs[highs.length - 1], lastLow = lows[lows.length - 1]

  // the channel is the chart's trend channel: a straight line through the closes, with edges two standard deviations either side
  let sx = 0, sy = 0, sxy = 0, sxx = 0
  for (let k = 0; k < N; k++) { sx += k; sy += close[k]; sxy += k * close[k]; sxx += k * k }
  const slope = (N * sxy - sx * sy) / (N * sxx - sx * sx), icpt = (sy - slope * sx) / N
  let ss = 0
  for (let k = 0; k < N; k++) ss += (close[k] - (icpt + slope * k)) ** 2
  const band = 2 * Math.sqrt(ss / N), mid = icpt + slope * (N - 1)
  const upper = mid + band, lower = mid - band
  const pos = upper > lower ? (price - lower) / (upper - lower) : 0.5
  const channel = { slopeMonthPct: (slope * 21 / mid) * 100, upper, lower, pos }

  const hl = highs[highs.length - 1]?.label, ll = lows[lows.length - 1]?.label
  const trend: Structure['trend'] = (hl === 'HH' || hl === 'EH') && (ll === 'HL' || (ll === 'EL' && hl === 'HH')) ? 'up' : hl === 'LH' && ll === 'LL' ? 'down' : 'range'
  const pullbackPct = lastHigh ? (price / lastHigh.price - 1) * 100 : null
  const aboveLowPct = lastLow ? (price / lastLow.price - 1) * 100 : null
  // the up-leg is from the low before the last high to that high
  const prevLow = lastHigh ? legs.slice(0, legs.indexOf(lastHigh)).reverse().find((l) => !l.high) : undefined
  const retrace = lastHigh && prevLow && lastHigh.price > prevLow.price ? (lastHigh.price - price) / (lastHigh.price - prevLow.price) : null
  const ind = c.indicators
  const sma20 = last(ind.sma20), sma50 = last(ind.sma50), sma100 = last(ind.sma100), atr = last(ind.atr)

  // the newest low is only the lowest point so far: it is a support only once the price has bounced from it, so while it is still
  // forming, the support is the last confirmed higher low before it
  const confirmed = [...lows].reverse().find((l) => !l.forming)
  const support = lastLow?.forming && lastLow.label === 'HL' && confirmed ? confirmed : lastLow
  const aboveSupport = support ? (price / support.price - 1) * 100 : null
  const broken = !!support && price < support.price * 0.995
  const nearSupport = aboveSupport !== null && aboveSupport <= 6 && aboveSupport >= -0.5
  // not an uptrend, but the price is back on a support it has held before (the low is level with an earlier swing low, or a higher
  // low), at the lower edge of a rising 6-month channel: a bounce entry is possible, only with a tight stop
  const twin = lastLow ? lows.slice(0, -1).find((l) => Math.abs(lastLow.price / l.price - 1) <= tol) : undefined
  const retest = trend !== 'up' && channel.slopeMonthPct > 0 && pos <= 0.3 && !!lastLow && aboveLowPct !== null && aboveLowPct >= -0.5 && aboveLowPct <= 5
    && (!!twin || ll === 'HL' || ll === 'EL') && !broken
  let call: StructCall, headline: string
  if (trend === 'up') {
    if (broken) { call = 'AVOID'; headline = `Structure broken: the price is below the last higher low (${f2(support!.price)})` }
    else if (nearSupport && pullbackPct !== null && pullbackPct <= -8) { call = 'BUY_PULLBACK'; headline = 'Uptrend correcting into support: a pull-back entry zone' }
    else if (pullbackPct !== null && pullbackPct <= -8) { call = 'WAIT'; headline = 'Uptrend pulling back, but still well above its support: wait for it to reach the higher low or to turn' }
    else if (pos >= 0.8) { call = 'WAIT'; headline = 'Uptrend, but the price is at the top of its channel: wait for a pull-back' }
    else { call = 'HOLD'; headline = 'Uptrend intact: hold, and add on dips toward the higher low' }
  } else if (retest) {
    call = 'BOUNCE'
    headline = `Lower highs, but the price is back on a support it held before${twin ? ` (${f2(twin.price)} on ${twin.date})` : ''}, at the lower edge of a rising channel: a bounce entry only with a tight stop`
  } else if (trend === 'down') {
    if (pos >= 0.7) { call = 'SELL'; headline = 'Downtrend rallying into the top of its channel: sell / avoid' }
    else { call = 'AVOID'; headline = 'Downtrend (lower highs and lower lows): avoid new buying' }
  } else { call = 'WAIT'; headline = 'No clear higher-high / higher-low sequence: wait for the structure to decide' }

  const points: string[] = []
  const seq = legs.slice(-5).map((l) => `${l.label} ${f2(l.price)} (${l.date}${l.forming ? ', forming' : ''})`).join(' → ')
  points.push(`Swings on the daily chart, last 6 months: ${seq}.`)
  points.push(trend === 'up' ? `The last high is a ${hl} and the last low an ${ll}: higher highs and higher lows, an uptrend.`
    : trend === 'down' ? (twin ? `The last high is an LH and the last low an LL against the previous swing low, but that low is level with an earlier one (${f2(twin.price)}, ${twin.date}): the price is retesting the same support, not breaking new ground.` : `The last high is an LH and the last low an LL: lower highs and lower lows, a downtrend.`)
    : `The last high is ${hl === 'EH' ? 'level with the one before' : `an ${hl}`} and the last low ${ll === 'EL' ? 'level with the one before (a retest of the same support)' : `an ${ll}`}: not a clean HH + HL or LH + LL sequence, so the structure is a range or a turn.`)
  points.push(`Channel: ${channel.slopeMonthPct >= 0 ? 'rising' : 'falling'} about ${Math.abs(channel.slopeMonthPct).toFixed(1)}% a month. Edges today ${f2(lower)} to ${f2(upper)}; the price ${f2(price)} sits ${Math.round(pos * 100)}% of the way up (0% = lower edge).`)
  if (lastHigh && pullbackPct !== null) points.push(`${pullbackPct < 0 ? `Down ${Math.abs(pullbackPct).toFixed(1)}%` : `Up ${pullbackPct.toFixed(1)}%`} from the last swing high (${f2(lastHigh.price)} on ${lastHigh.date})${retrace !== null ? `, having given back ${Math.round(retrace * 100)}% of the last up-leg` : ''}.`)
  if (lastLow && aboveLowPct !== null) points.push(`${aboveLowPct >= 0 ? `${aboveLowPct.toFixed(1)}% above` : `${Math.abs(aboveLowPct).toFixed(1)}% below`} the last swing low (${f2(lastLow.price)} on ${lastLow.date}${lastLow.forming ? ', still forming: it is confirmed only after a bounce' : ''}). A close below it would break the higher-low sequence.`)
  if (support && support !== lastLow) points.push(`That low has not bounced yet, so the support that counts is the last confirmed higher low ${f2(support.price)} (${support.date}), ${aboveSupport!.toFixed(1)}% below the price.`)

  let plan: Structure['plan'] = null
  if ((trend === 'up' || retest) && support && lastHigh && !broken) {
    const base = twin ? Math.min(twin.price, support.price) : support.price
    const stop = Math.min(base - 0.5 * (atr ?? 0), base * 0.99), target = Math.max(...highs.slice(-2).map((h) => h.price), price * 1.02)
    const risk = price - stop, reward = target - price
    if (risk > 0) plan = { entryLow: Math.max(Math.min(support.price, price), Math.min(lower, price)), entryHigh: price * 1.01, stop, target, riskPct: (risk / price) * 100, rewardPct: (reward / price) * 100, rr: reward / risk, confirm: sma20 }
  }
  return { price, from: day(time[0]), bars: N, swings: legs.slice(-6), trend, lastHigh, lastLow, channel, pullbackPct, aboveLowPct, retrace, sma20, sma50, sma100, call, headline, points, plan }
}

/** The structure call and the indicator (swing) call side by side: do they agree, and what to do when they do not. */
export function compare(s: Structure, a: Analysis | null): string[] {
  if (!a) return []
  const sw = a.swing.action, out: string[] = []
  const bullStruct = s.call === 'BUY_PULLBACK' || s.call === 'HOLD' || s.call === 'BOUNCE'
  const maTrend = a.swing.factors.find((f) => f.name === 'trend')
  if (s.call === 'BOUNCE') {
    out.push(`The chart is at a support retest inside a rising channel, but the highs are lower and the price is still below its moving averages, so ${sw === 'BUY' ? 'the indicators agree with a bounce' : 'the indicators have not turned'}. This is a tight-stop trade, not a trend entry.`)
  } else if (bullStruct && sw === 'SELL') {
    out.push('The two views disagree. The indicator call looks at where the price is against its moving averages and at momentum, sector and news. The structure call looks at the swing highs, swing lows and the channel.')
    if (maTrend) out.push(`The indicator trend factor says: ${maTrend.text}. That is a moving-average reading, so a healthy pull-back inside an uptrend scores as the weakest trend.`)
    out.push('Treat it as "at support, not yet turned": the location is good, the momentum has not confirmed. Either buy the hold of the higher low with a tight stop, or wait for a daily close back above the 20-day average.')
  } else if (bullStruct && sw === 'BUY') out.push('Both views are positive: the swing structure is intact and the indicators agree.')
  else if (bullStruct) out.push('The chart structure is positive while the indicator call is neutral (WATCH): the swings and channel are healthy, but the moving averages and momentum have not turned in favour yet.')
  else if (!bullStruct && sw === 'BUY') out.push('The indicators are positive but the chart structure is not an uptrend: be careful, the move may be a bounce inside a larger down or sideways move.')
  else out.push('Both views are cautious: the indicators and the chart structure agree that this is not a buying point.')
  if (a.long_term.action === 'BUY') out.push(`Long-term view (6-24 months): ${a.long_term.label ?? a.long_term.action}${a.long_term.levels?.accumulate_zone ? `, accumulate zone ${f2(a.long_term.levels.accumulate_zone[0])} to ${f2(a.long_term.levels.accumulate_zone[1])}` : ''}.`)
  return out
}
