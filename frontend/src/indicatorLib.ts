/** The 10 extra indicators offered by the "Indicators" button, computed in the browser from the candles on screen. */
import type { Candles } from './api'

export type Kind = 'overlay' | 'pane'
export type Tone = 'up' | 'down' | ''
type Num = number | null

export interface ParamDef { key: string; label: string; def: number; min: number; max: number; int?: boolean }
export interface LineSpec {
  values: Num[]; color: string; width?: 1 | 2; dashed?: boolean; title?: string
  dots?: boolean; dotColors?: string[] // parabolic-SAR style: points only, coloured one by one
}
export interface Out { lines: LineSpec[]; levels?: { price: number; color: string }[]; latest: string; reading: { tone: Tone; text: string } }
export interface IndDef {
  id: string; name: string; category: 'Trend' | 'Momentum' | 'Volatility' | 'Volume'; kind: Kind
  blurb: string; howto: string[]; params: ParamDef[]
  label: (p: Record<string, number>) => string
  validate?: (p: Record<string, number>) => Record<string, string>
  compute: (d: Candles, p: Record<string, number>) => Out
}
export type Params = Record<string, number>

const G = '#26a69a', R = '#ef5350', B = '#2962ff', O = '#f57c00', P = '#9c27b0', Y = '#fbc02d'
const f2 = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? '' : v.toFixed(2))
const last = <T,>(a: T[]) => a[a.length - 1]

// ---------------------------------------------------------------- helpers
function sma(x: Num[], n: number): Num[] {
  return x.map((_, i) => {
    if (i < n - 1) return null
    let s = 0
    for (let k = i - n + 1; k <= i; k++) { const v = x[k]; if (v === null) return null; s += v }
    return s / n
  })
}
function ema(x: number[], n: number): number[] {
  const a = 2 / (n + 1)
  const out: number[] = []
  x.forEach((v, i) => out.push(i === 0 ? v : (1 - a) * out[i - 1] + a * v))
  return out
}
/** Wilder smoothing (RMA): seeded with the mean of the first n valid values. */
function rma(x: Num[], n: number): Num[] {
  const out: Num[] = x.map(() => null)
  let s = -1
  for (let i = 0; i + n <= x.length; i++) {
    let ok = true
    for (let k = i; k < i + n; k++) if (x[k] === null) { ok = false; break }
    if (ok) { s = i; break }
  }
  if (s < 0) return out
  let prev = 0
  for (let k = s; k < s + n; k++) prev += x[k] as number
  prev /= n
  out[s + n - 1] = prev
  for (let i = s + n; i < x.length; i++) {
    const v = x[i]
    if (v === null) break
    prev = (prev * (n - 1) + v) / n
    out[i] = prev
  }
  return out
}
function trueRange(d: Candles): number[] {
  return d.close.map((_, i) => (i === 0 ? d.high[0] - d.low[0] : Math.max(d.high[i] - d.low[i], Math.abs(d.high[i] - d.close[i - 1]), Math.abs(d.low[i] - d.close[i - 1]))))
}
const rangeErr = (p: Params, defs: ParamDef[]) => {
  const e: Record<string, string> = {}
  for (const d of defs) {
    const v = p[d.key]
    if (!Number.isFinite(v) || (d.int && !Number.isInteger(v))) e[d.key] = d.int ? 'Whole number' : 'Number required'
    else if (v < d.min || v > d.max) e[d.key] = `From ${d.min} to ${d.max}`
  }
  return e
}
const noData = (text: string): Out => ({ lines: [], latest: '', reading: { tone: '', text } })
/** Bars since the last time a boolean series changed value (for "flipped N bars ago"). */
function barsSinceFlip(flags: boolean[]): number {
  let k = 0
  for (let i = flags.length - 1; i > 0 && flags[i] === flags[i - 1]; i--) k++
  return k
}

// ---------------------------------------------------------------- indicators
const supertrend: IndDef = {
  id: 'supertrend', name: 'Supertrend', category: 'Trend', kind: 'overlay',
  blurb: 'A trailing line that flips between support (green, below price) and resistance (red, above). Very popular for swing entries and stops.',
  howto: [
    'Green line under price = uptrend: stay long, use the line as a trailing stop.',
    'Price closes below the line and it turns red = trend flip: a sell or exit signal.',
    'Red to green flip = buy signal. Works best in trending markets; expect false flips in sideways ranges.',
    'Larger multiplier = fewer, slower signals. Smaller = more signals, more whipsaws.',
  ],
  params: [{ key: 'period', label: 'ATR period', def: 10, min: 2, max: 100, int: true }, { key: 'mult', label: 'Multiplier', def: 3, min: 0.5, max: 10 }],
  label: (p) => `Supertrend (${p.period}, ${p.mult})`,
  compute(d, p) {
    const n = d.close.length
    const atr = rma(trueRange(d), p.period)
    const up: Num[] = Array(n).fill(null), dn: Num[] = Array(n).fill(null), dir: boolean[] = []
    let fu = 0, fl = 0, trendUp = true, started = false
    for (let i = 0; i < n; i++) {
      const a = atr[i]
      if (a === null) { dir.push(true); continue }
      const hl2 = (d.high[i] + d.low[i]) / 2
      const ub = hl2 + p.mult * a, lb = hl2 - p.mult * a
      if (!started) { fu = ub; fl = lb; trendUp = d.close[i] >= hl2; started = true }
      else {
        const pc = d.close[i - 1]
        const nfu = ub < fu || pc > fu ? ub : fu
        const nfl = lb > fl || pc < fl ? lb : fl
        fu = nfu; fl = nfl
        trendUp = trendUp ? d.close[i] >= fl : d.close[i] > fu
      }
      dir.push(trendUp)
      if (trendUp) up[i] = fl; else dn[i] = fu
    }
    const price = last(d.close), line = last(up) ?? last(dn)
    const since = barsSinceFlip(dir)
    const isUp = last(dir)
    const text = line === null || line === undefined ? 'Not enough bars yet.'
      : isUp ? `Uptrend: price ${f2(price)} is above the Supertrend line ${f2(line)} (${since === 0 ? 'turned green on the latest bar: fresh buy signal' : `green for ${since} bars`}). A close below ${f2(line)} would flip it to a sell.`
             : `Downtrend: price ${f2(price)} is below the Supertrend line ${f2(line)} (${since === 0 ? 'turned red on the latest bar: fresh sell signal' : `red for ${since} bars`}). A close above ${f2(line)} would flip it to a buy.`
    return { lines: [{ values: up, color: G, width: 2 }, { values: dn, color: R, width: 2 }], latest: f2(line), reading: { tone: line === null || line === undefined ? '' : isUp ? 'up' : 'down', text } }
  },
}

const vwap: IndDef = {
  id: 'vwap', name: 'VWAP', category: 'Volume', kind: 'overlay',
  blurb: 'Volume-weighted average price for the day: the average price big players paid today. Intraday timeframes only.',
  howto: [
    'Price above VWAP = buyers in control today (bullish bias); below = sellers in control.',
    'Pullbacks to VWAP in an uptrend are common buy-the-dip spots; rallies up to it in a downtrend are common sell spots.',
    'Resets every day at the open, so it only appears on 1m, 5m, 15m and 1H charts.',
    'Does not work on indices (they have no volume).',
  ],
  params: [],
  label: () => 'VWAP',
  compute(d) {
    if (d.interval === '1d' || d.interval === '1wk') return noData('VWAP is a one-day measure. Switch to 1m, 5m, 15m or 1H to see it.')
    let key = NaN, pv = 0, vv = 0
    const out: Num[] = d.close.map((_, i) => {
      const k = Math.floor((d.time[i] + 19800) / 86400)
      if (k !== key) { key = k; pv = 0; vv = 0 }
      const tp = (d.high[i] + d.low[i] + d.close[i]) / 3
      pv += tp * d.volume[i]; vv += d.volume[i]
      return vv > 0 ? pv / vv : null
    })
    const v = last(out), price = last(d.close)
    if (v === null) return noData('No volume data for this symbol, so VWAP cannot be calculated.')
    const above = price >= v
    return { lines: [{ values: out, color: Y, width: 2 }], latest: f2(v),
      reading: { tone: above ? 'up' : 'down', text: `Price ${f2(price)} is ${above ? 'above' : 'below'} today's VWAP ${f2(v)} (${f2(Math.abs(price - v))} away): ${above ? 'buyers have the upper hand today; a dip to VWAP is a common entry' : 'sellers have the upper hand today; a rally to VWAP is a common exit or short spot'}.` } }
  },
}

const ema921: IndDef = {
  id: 'ema', name: 'EMA crossover', category: 'Trend', kind: 'overlay',
  blurb: 'Two fast moving averages (9 and 21). Their crossover is one of the simplest and most used trend signals.',
  howto: [
    'Fast EMA crosses above the slow EMA = bullish crossover (buy bias).',
    'Fast EMA crosses below the slow EMA = bearish crossover (sell bias).',
    'Price holding above both lines = healthy uptrend; the lines act as dynamic support.',
    'Crossovers lag and fail in sideways markets: confirm with volume or the trend channel.',
  ],
  params: [{ key: 'fast', label: 'Fast EMA', def: 9, min: 2, max: 100, int: true }, { key: 'slow', label: 'Slow EMA', def: 21, min: 3, max: 300, int: true }],
  label: (p) => `EMA ${p.fast}/${p.slow}`,
  validate: (p): Record<string, string> => (p.fast >= p.slow ? { fast: 'Must be below the slow period' } : {}),
  compute(d, p) {
    const f = ema(d.close, p.fast), s = ema(d.close, p.slow)
    const above = f.map((v, i) => v > s[i])
    const since = barsSinceFlip(above)
    const bull = last(above)
    const text = `${p.fast} EMA ${f2(last(f))} is ${bull ? 'above' : 'below'} ${p.slow} EMA ${f2(last(s))}: ${bull ? 'bullish' : 'bearish'}${since <= 3 ? `. The ${bull ? 'bullish' : 'bearish'} crossover happened ${since === 0 ? 'on the latest bar' : `${since} bars ago`}: a fresh ${bull ? 'buy' : 'sell'} signal` : `, trend in place for ${since} bars`}.`
    return { lines: [{ values: f, color: B, width: 1 }, { values: s, color: O, width: 1 }], latest: `${f2(last(f))}  ${f2(last(s))}`, reading: { tone: bull ? 'up' : 'down', text } }
  },
}

const stoch: IndDef = {
  id: 'stoch', name: 'Stochastic', category: 'Momentum', kind: 'pane',
  blurb: 'Where the price closed inside its recent high-low range (0 to 100). Spots overbought and oversold turns earlier than RSI.',
  howto: [
    'Above 80 = overbought, below 20 = oversold.',
    'Buy: %K (blue) crosses above %D (orange) while below 20. Sell: %K crosses below %D while above 80.',
    'In a strong trend it can stay overbought or oversold for long: trade crossovers only in the trend direction.',
  ],
  params: [{ key: 'k', label: '%K period', def: 14, min: 2, max: 100, int: true }, { key: 'smooth', label: 'Smoothing', def: 3, min: 1, max: 20, int: true }, { key: 'd', label: '%D period', def: 3, min: 1, max: 20, int: true }],
  label: (p) => `Stoch (${p.k}, ${p.smooth}, ${p.d})`,
  compute(d, p) {
    const raw: Num[] = d.close.map((c, i) => {
      if (i < p.k - 1) return null
      let hh = -Infinity, ll = Infinity
      for (let j = i - p.k + 1; j <= i; j++) { hh = Math.max(hh, d.high[j]); ll = Math.min(ll, d.low[j]) }
      return hh === ll ? 50 : ((c - ll) / (hh - ll)) * 100
    })
    const k = sma(raw, p.smooth), dd = sma(k, p.d)
    const kv = last(k), dv = last(dd), pk = k[k.length - 2], pd = dd[dd.length - 2]
    let tone: Tone = '', text = 'Not enough bars yet.'
    if (kv !== null && dv !== null) {
      const crossUp = pk !== null && pd !== null && pk <= pd && kv > dv, crossDn = pk !== null && pd !== null && pk >= pd && kv < dv
      if (kv > 80) { tone = 'down'; text = `%K ${kv.toFixed(1)} is above 80 (overbought)${crossDn ? ' and just crossed below %D: a sell signal' : ': upside may be limited; wait for a cross down to sell'}.` }
      else if (kv < 20) { tone = 'up'; text = `%K ${kv.toFixed(1)} is below 20 (oversold)${crossUp ? ' and just crossed above %D: a buy signal' : ': a bounce is possible; wait for a cross up to buy'}.` }
      else text = `%K ${kv.toFixed(1)} is in the middle zone, ${kv > dv ? 'above' : 'below'} %D ${dv.toFixed(1)}${crossUp ? ' (just crossed up)' : crossDn ? ' (just crossed down)' : ''}: no extreme reading.`
    }
    return { lines: [{ values: k, color: B, width: 2, title: '%K' }, { values: dd, color: O, width: 1, title: '%D' }], levels: [{ price: 80, color: '#ef535088' }, { price: 20, color: '#26a69a88' }], latest: `${f2(kv)}  ${f2(dv)}`, reading: { tone, text } }
  },
}

const adx: IndDef = {
  id: 'adx', name: 'ADX / DMI', category: 'Trend', kind: 'pane',
  blurb: 'Measures how strong a trend is (not its direction). Tells you whether to use trend-following or range tactics.',
  howto: [
    'ADX above 25 = a real trend is running; below 20 = sideways, avoid trend signals.',
    '+DI (green) above -DI (red) = uptrend; -DI above +DI = downtrend.',
    'Buy when +DI crosses above -DI and ADX is rising above 20 to 25. A falling ADX means the trend is fading.',
  ],
  params: [{ key: 'period', label: 'Period', def: 14, min: 2, max: 100, int: true }],
  label: (p) => `ADX (${p.period})`,
  compute(d, p) {
    const n = d.close.length
    const tr = trueRange(d)
    const pdm: Num[] = [null], mdm: Num[] = [null]
    for (let i = 1; i < n; i++) {
      const up = d.high[i] - d.high[i - 1], dn = d.low[i - 1] - d.low[i]
      pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0)
    }
    const str = rma([null, ...tr.slice(1)], p.period), sp = rma(pdm, p.period), sm = rma(mdm, p.period)
    const pdi: Num[] = str.map((t, i) => (t && sp[i] !== null ? (100 * (sp[i] as number)) / t : null))
    const mdi: Num[] = str.map((t, i) => (t && sm[i] !== null ? (100 * (sm[i] as number)) / t : null))
    const dx: Num[] = pdi.map((a, i) => { const b = mdi[i]; return a !== null && b !== null && a + b > 0 ? (100 * Math.abs(a - b)) / (a + b) : null })
    const a = rma(dx, p.period)
    const av = last(a), pv = last(pdi), mv = last(mdi), prev = a[a.length - 2]
    let tone: Tone = '', text = 'Not enough bars yet.'
    if (av !== null && pv !== null && mv !== null) {
      const strong = av >= 25, rising = prev !== null && av > prev
      tone = strong ? (pv > mv ? 'up' : 'down') : ''
      text = `ADX ${av.toFixed(1)} (${rising ? 'rising' : 'falling'}): ${strong ? `a strong ${pv > mv ? 'up' : 'down'}trend` : av < 20 ? 'no trend, the market is ranging; trend signals are unreliable' : 'a weak, developing trend'}. +DI ${pv.toFixed(1)} vs -DI ${mv.toFixed(1)}: ${pv > mv ? 'buyers' : 'sellers'} lead.`
    }
    return { lines: [{ values: a, color: '#212121', width: 2, title: 'ADX' }, { values: pdi, color: G, width: 1, title: '+DI' }, { values: mdi, color: R, width: 1, title: '-DI' }], levels: [{ price: 25, color: '#9aa5b188' }], latest: `${f2(av)}`, reading: { tone, text } }
  },
}

const atrDef: IndDef = {
  id: 'atr', name: 'ATR', category: 'Volatility', kind: 'pane',
  blurb: 'Average True Range: how much the stock typically moves per bar. Used to size stop-losses and positions.',
  howto: [
    'Rising ATR = volatility is expanding (bigger moves, wider stops needed).',
    'A common stop: entry minus 2 x ATR for a long trade, plus 2 x ATR for a short.',
    'Compare ATR with price: ATR of 3% of price means a normal day moves about 3%.',
    'It shows size of moves, not direction: use it with a trend indicator.',
  ],
  params: [{ key: 'period', label: 'Period', def: 14, min: 2, max: 100, int: true }],
  label: (p) => `ATR (${p.period})`,
  compute(d, p) {
    const a = rma(trueRange(d), p.period)
    const v = last(a), price = last(d.close)
    const text = v === null || v === undefined ? 'Not enough bars yet.'
      : `ATR ${v.toFixed(2)} is ${((v / price) * 100).toFixed(1)}% of the price: a typical bar moves about ${v.toFixed(2)}. A 2 x ATR stop for a buy at ${f2(price)} sits near ${f2(price - 2 * v)}.`
    return { lines: [{ values: a, color: P, width: 2, title: 'ATR' }], latest: f2(v), reading: { tone: '', text } }
  },
}

const psar: IndDef = {
  id: 'psar', name: 'Parabolic SAR', category: 'Trend', kind: 'overlay',
  blurb: 'Dots that trail the price and flip sides when the trend turns. Good for trailing stops.',
  howto: [
    'Dots below price (green) = uptrend; dots above price (red) = downtrend.',
    'When the dots jump to the other side, the trend has flipped: exit or reverse.',
    'Use the latest dot as a trailing stop. Poor in sideways markets (many flips).',
  ],
  params: [{ key: 'step', label: 'Step', def: 0.02, min: 0.001, max: 0.5 }, { key: 'max', label: 'Maximum', def: 0.2, min: 0.01, max: 1 }],
  label: (p) => `SAR (${p.step}, ${p.max})`,
  validate: (p): Record<string, string> => (p.step >= p.max ? { step: 'Must be below the maximum' } : {}),
  compute(d, p) {
    const n = d.close.length
    if (n < 3) return noData('Not enough bars yet.')
    const out: Num[] = Array(n).fill(null), cols: string[] = Array(n).fill(G), dirs: boolean[] = Array(n).fill(true)
    let long = d.close[1] >= d.close[0], sar = long ? d.low[0] : d.high[0], ep = long ? d.high[0] : d.low[0], af = p.step
    for (let i = 1; i < n; i++) {
      sar = sar + af * (ep - sar)
      if (long) {
        sar = Math.min(sar, d.low[i - 1], i > 1 ? d.low[i - 2] : d.low[i - 1])
        if (d.low[i] < sar) { long = false; sar = ep; ep = d.low[i]; af = p.step }
        else if (d.high[i] > ep) { ep = d.high[i]; af = Math.min(af + p.step, p.max) }
      } else {
        sar = Math.max(sar, d.high[i - 1], i > 1 ? d.high[i - 2] : d.high[i - 1])
        if (d.high[i] > sar) { long = true; sar = ep; ep = d.high[i]; af = p.step }
        else if (d.low[i] < ep) { ep = d.low[i]; af = Math.min(af + p.step, p.max) }
      }
      out[i] = sar; cols[i] = long ? G : R; dirs[i] = long
    }
    const since = barsSinceFlip(dirs), isUp = last(dirs)
    const text = `Dots are ${isUp ? 'below' : 'above'} price at ${f2(last(out))}: ${isUp ? 'uptrend' : 'downtrend'}${since === 0 ? ', and they flipped on the latest bar (a fresh ' + (isUp ? 'buy' : 'sell') + ' signal)' : ` for ${since} bars`}. Use ${f2(last(out))} as the trailing stop.`
    return { lines: [{ values: out, color: G, dots: true, dotColors: cols }], latest: f2(last(out)), reading: { tone: isUp ? 'up' : 'down', text } }
  },
}

const donchian: IndDef = {
  id: 'donchian', name: 'Donchian channel', category: 'Trend', kind: 'overlay',
  blurb: 'Highest high and lowest low of the last N bars. The classic breakout tool.',
  howto: [
    'Close above the upper line (N-bar high) = breakout: a buy signal in trend-following systems.',
    'Close below the lower line (N-bar low) = breakdown: a sell or exit signal.',
    'The upper and lower lines are natural resistance and support levels.',
    'Many false breakouts in ranges: prefer breakouts with rising volume.',
  ],
  params: [{ key: 'period', label: 'Period (bars)', def: 20, min: 2, max: 200, int: true }],
  label: (p) => `Donchian (${p.period})`,
  compute(d, p) {
    const n = d.close.length
    const hi: Num[] = [], lo: Num[] = [], mid: Num[] = []
    for (let i = 0; i < n; i++) {
      if (i < p.period - 1) { hi.push(null); lo.push(null); mid.push(null); continue }
      let h = -Infinity, l = Infinity
      for (let j = i - p.period + 1; j <= i; j++) { h = Math.max(h, d.high[j]); l = Math.min(l, d.low[j]) }
      hi.push(h); lo.push(l); mid.push((h + l) / 2)
    }
    let tone: Tone = '', text = 'Not enough bars yet.'
    if (n > p.period) {
      let ph = -Infinity, pl = Infinity
      for (let j = n - 1 - p.period; j < n - 1; j++) { ph = Math.max(ph, d.high[j]); pl = Math.min(pl, d.low[j]) }
      const c = last(d.close)
      if (c > ph) { tone = 'up'; text = `Breakout: price ${f2(c)} closed above the previous ${p.period}-bar high ${f2(ph)}. A trend-following buy signal; the old high is now support.` }
      else if (c < pl) { tone = 'down'; text = `Breakdown: price ${f2(c)} closed below the previous ${p.period}-bar low ${f2(pl)}. A sell or exit signal; the old low is now resistance.` }
      else text = `Price ${f2(c)} is inside the channel ${f2(last(lo))} to ${f2(last(hi))} (${(((c - (last(lo) as number)) / ((last(hi) as number) - (last(lo) as number))) * 100).toFixed(0)}% of the way up). Resistance ${f2(last(hi))}, support ${f2(last(lo))}.`
    }
    return { lines: [{ values: hi, color: '#00897b', width: 1 }, { values: lo, color: '#c62828', width: 1 }, { values: mid, color: '#9aa5b1', width: 1, dashed: true }], latest: `${f2(last(hi))}  ${f2(last(lo))}`, reading: { tone, text } }
  },
}

const obv: IndDef = {
  id: 'obv', name: 'OBV', category: 'Volume', kind: 'pane',
  blurb: 'On-Balance Volume: running total of volume, added on up days and subtracted on down days. Shows if big money is buying or selling.',
  howto: [
    'OBV rising with price = healthy trend confirmed by volume.',
    'Price makes a new high but OBV does not = weak rally (sell warning). The reverse at lows is a buy warning.',
    'OBV crossing above its average (orange) = accumulation; below = distribution.',
    'Needs volume: indices have none.',
  ],
  params: [{ key: 'period', label: 'Average period', def: 20, min: 2, max: 200, int: true }],
  label: (p) => `OBV (${p.period})`,
  compute(d, p) {
    if (!d.volume.some((v) => v > 0)) return noData('This symbol has no volume data (indices do not), so OBV cannot be calculated.')
    let acc = 0
    const o: number[] = d.close.map((c, i) => { if (i > 0) acc += Math.sign(c - d.close[i - 1]) * d.volume[i]; return acc })
    const m = sma(o, p.period)
    const v = last(o), av = last(m)
    const above = av !== null && v > av
    const text = av === null ? 'Not enough bars yet.' : `OBV is ${above ? 'above' : 'below'} its ${p.period}-bar average: volume flow is ${above ? 'positive (accumulation, buyers paying up)' : 'negative (distribution, sellers dominating)'}. Check it agrees with price: a rising price on falling OBV is a warning.`
    return { lines: [{ values: o, color: B, width: 2, title: 'OBV' }, { values: m, color: O, width: 1 }], latest: (v / 1e5).toFixed(1) + ' L', reading: { tone: av === null ? '' : above ? 'up' : 'down', text } }
  },
}

const cci: IndDef = {
  id: 'cci', name: 'CCI', category: 'Momentum', kind: 'pane',
  blurb: 'Commodity Channel Index: how far price is from its average. Above +100 is strong, below -100 is weak.',
  howto: [
    'Above +100 = strong uptrend or overbought; below -100 = strong downtrend or oversold.',
    'Buy: CCI rises back above -100 from below (oversold turn). Sell: CCI falls back below +100 from above.',
    'Zero line crossovers show momentum shifting between buyers and sellers.',
  ],
  params: [{ key: 'period', label: 'Period', def: 20, min: 2, max: 100, int: true }],
  label: (p) => `CCI (${p.period})`,
  compute(d, p) {
    const tp = d.close.map((c, i) => (d.high[i] + d.low[i] + c) / 3)
    const m = sma(tp, p.period)
    const out: Num[] = tp.map((v, i) => {
      const mi = m[i]
      if (mi === null) return null
      let md = 0
      for (let j = i - p.period + 1; j <= i; j++) md += Math.abs(tp[j] - mi)
      md /= p.period
      return md === 0 ? 0 : (v - mi) / (0.015 * md)
    })
    const v = last(out), pv = out[out.length - 2]
    let tone: Tone = '', text = 'Not enough bars yet.'
    if (v !== null && v !== undefined) {
      if (v > 100) { tone = 'down'; text = `CCI ${v.toFixed(0)} is above +100: strong momentum but stretched. Do not chase; a fall back below +100 is a sell signal.` }
      else if (v < -100) { tone = 'up'; text = `CCI ${v.toFixed(0)} is below -100: oversold. A rise back above -100 is a buy signal.` }
      else text = `CCI ${v.toFixed(0)} is between -100 and +100${pv !== null && pv !== undefined ? ` and ${v > pv ? 'rising' : 'falling'}` : ''}: no extreme.`
    }
    return { lines: [{ values: out, color: P, width: 2, title: 'CCI' }], levels: [{ price: 100, color: '#ef535088' }, { price: -100, color: '#26a69a88' }, { price: 0, color: '#9aa5b155' }], latest: f2(v), reading: { tone, text } }
  },
}

/** Ordered by how widely traders use them for entry/exit decisions (a judgement call, not measured usage data). */
export const LIBRARY: IndDef[] = [supertrend, vwap, ema921, stoch, adx, atrDef, psar, donchian, obv, cci]
export const byId = (id: string) => LIBRARY.find((x) => x.id === id)
export const defaultParams = (d: IndDef): Params => Object.fromEntries(d.params.map((x) => [x.key, x.def]))
export function validateParams(d: IndDef, p: Params): Record<string, string> {
  const e = rangeErr(p, d.params)
  return Object.keys(e).length ? e : d.validate?.(p) ?? {}
}
export const MAX_PANES = 3 // oscillator panels allowed at once, so the price chart keeps its room

/** An indicator the user added: its shown/hidden state and parameters are remembered between visits. */
export interface ExtraInd { id: string; shown: boolean; params: Params }
const EKEY = 'ls-extra-indicators'
export function loadExtras(): ExtraInd[] {
  try {
    const raw = JSON.parse(localStorage.getItem(EKEY) ?? '[]') as ExtraInd[]
    return raw.filter((x) => byId(x.id)).map((x) => ({ id: x.id, shown: x.shown !== false, params: { ...defaultParams(byId(x.id)!), ...x.params } }))
  } catch { return [] }
}
export function saveExtras(x: ExtraInd[]) { try { localStorage.setItem(EKEY, JSON.stringify(x)) } catch { /* private mode */ } }
