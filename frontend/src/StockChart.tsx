import type { OiLevel } from './oiLevels'
import { rangeStart, type Range } from './ranges'
import {
  CandlestickSeries,
  BaselineSeries,
  type IPriceLine,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type Logical,
  type UTCTimestamp,
} from 'lightweight-charts'
import { zigzag, zigzagDev } from './zigzag'
import { useDrag } from './useDrag'
import { bigVolumes } from './volume'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Candles, ChartEvents, PivotType, Quote } from './api'
import { IndLegend, IndPopover, type OpenPop } from './IndicatorUi'
import { macdSeries, rsiSeries, type IndSettings } from './indicatorCalc'
import { byId, type ExtraInd, type IndDef, type Out, type Params } from './indicatorLib'
import { autoPeriod, futureTimes, periods, pivotLevels } from './pivots'
import { chartColors, type Theme } from './theme'

/** Something the user drew: a box, a horizontal line (p0 only) or a trend line. Time and price are absolute, so it stays put when you zoom, scroll or change timeframe. */
interface Drawing { id: string; kind?: 'box' | 'hline' | 'tline'; t0: number; t1: number; p0: number; p1: number }

export interface Overlays {
  sma20: boolean
  sma50: boolean
  sma100?: boolean
  maType?: 'sma' | 'ema' // which kind of moving average the 20 / 50 / 100 / 200 switches draw (default simple)
  sma200: boolean
  bb: boolean
  trend: boolean
  zigzag: boolean
  events?: boolean // dividend, result and split circles along the bottom (default on)
  bigVolume?: boolean // thick bars on days that traded far more than usual
  bigVolumeTimes?: number // how many times the 20-bar average counts as big (default 2.5)
  oiLevels?: boolean // option-writer support and resistance lines from the OI analysis
  range?: boolean // dynamic range: horizontal lines through the recent swing highs and lows
  zigzagMult?: number // sensitivity: reversal size in average bar ranges (smaller = more swings)
}

interface Props {
  oi?: OiLevel[] // OI support / resistance lines to draw
  range?: (Range & { id: number }) | null // period picked under the chart
  buys?: { qty: number; price: number; bought_on: string }[] // recorded purchases of this stock
  events?: ChartEvents | null // dividends and result dates to mark
  data: Candles
  chartType: 'candles' | 'line'
  overlays: Overlays
  pivotType: PivotType | 'off'
  pivotRates: boolean
  showPanes: boolean
  ind: IndSettings
  onInd: (p: Partial<IndSettings>) => void
  onHover?: (i: number | null) => void // bar index under the crosshair (null when it leaves the chart)
  onSpike?: (s: { date: string; ratio: number; up: boolean }) => void // a big-volume tag was clicked: the date of that bar (IST)
  extras: ExtraInd[]
  onExtras: { toggle: (id: string) => void; setParams: (id: string, p: Params) => void; remove: (id: string) => void }
  live?: Quote
  theme: Theme
  levels?: { entry: number; stop?: number; target: number } | null
}

const UP = '#26a69a'
const DOWN = '#ef5350'

function line(times: number[], values: (number | null)[]) {
  const out: { time: UTCTimestamp; value: number }[] = []
  values.forEach((v, i) => {
    if (v !== null) out.push({ time: times[i] as UTCTimestamp, value: v })
  })
  return out
}

function loadPaneH(): { rsi?: number; macd?: number } {
  try { return JSON.parse(localStorage.getItem('ls-pane-h') || '{}') } catch { return {} }
}

/** Label on the buy line: shares held and the profit or loss in rupees and percent at the given price. */
function buyTitle(qty: number, avg: number, price: number) {
  const pl = (price - avg) * qty, pct = ((price - avg) / avg) * 100, sign = pl >= 0 ? '+' : '-'
  return `Bought ${qty} · ${sign}₹${Math.abs(pl).toLocaleString('en-IN', { maximumFractionDigits: 0 })} (${sign}${Math.abs(pct).toFixed(1)}%)`
}

/** How many candles ahead the trend channel is projected. */
const TREND_AHEAD = 100

const LIVE_STEP: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '2h': 7200, '4h': 14400 }
/** When a new candle may start by the clock: [first, last] second of the Indian day the market trades (null: let the data feed decide). */
const sessionOf = (symbol: string): [number, number] | null =>
  symbol.startsWith('MCX:') ? [32400, 86040] : symbol.endsWith('=F') || symbol.endsWith('=X') || symbol === 'DX-Y.NYB' ? [0, 86400] : /^[A-Z0-9]{1,6}(-[A-Z0-9]{1,2})?$/.test(symbol) ? null : [33300, 55800]
const clockText = (sec: number) => { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` }

export default function StockChart({ data, chartType, overlays, pivotType, pivotRates, showPanes, buys, events, ind: indSet, onInd, onHover, onSpike, extras, onExtras, live, levels, theme, range, oi }: Props) {
  const [pop, setPop] = useState<OpenPop | null>(null)
  const [paneMode, setPaneMode] = useState<{ rsi?: 'min' | 'max'; macd?: 'min' | 'max' }>({}) // a panel minimised to its title row or maximised
  const paneModeRef = useRef(paneMode); paneModeRef.current = paneMode
  const fitPanesRef = useRef<() => void>(() => {})
  useEffect(() => { fitPanesRef.current() }, [paneMode])
  const [paneTop, setPaneTop] = useState<{ rsi?: number; macd?: number }>({}) // y of each indicator pane, for its legend row
  const rsiIdx = showPanes && indSet.showRsi ? 1 : -1
  const macdIdx = showPanes && indSet.showMacd ? (rsiIdx > 0 ? 2 : 1) : -1
  // follow the panes: place each legend row at the top of its pane, and remember heights the user drags them to (the separator is draggable)
  useEffect(() => {
    const id = window.setInterval(() => {
      const ps = chartRef.current?.panes()
      if (!ps) return
      const tops: number[] = []
      let y = 0
      ps.forEach((p, i) => { tops[i] = y; y += p.getHeight() + 1 })
      const next = { rsi: rsiIdx > 0 && ps[rsiIdx] ? tops[rsiIdx] + 3 : undefined, macd: macdIdx > 0 && ps[macdIdx] ? tops[macdIdx] + 3 : undefined }
      setPaneTop((o) => (o.rsi === next.rsi && o.macd === next.macd ? o : next))
      if (ps.length > 1) {
        const h = loadPaneH(), cur = { ...h }
        if (rsiIdx > 0 && ps[rsiIdx]) cur.rsi = Math.round(ps[rsiIdx].getHeight())
        if (macdIdx > 0 && ps[macdIdx]) cur.macd = Math.round(ps[macdIdx].getHeight())
        if (cur.rsi !== h.rsi || cur.macd !== h.macd) localStorage.setItem('ls-pane-h', JSON.stringify(cur))
      }
    }, 300)
    return () => window.clearInterval(id)
  }, [rsiIdx, macdIdx])
  const extraOuts = useMemo(() => extras.flatMap((ex) => { const def = byId(ex.id); return def ? [{ ex, def, out: def.compute(data, ex.params) as Out }] : [] }), [data, extras])
  const calc = useMemo(() => ({
    rsi: rsiSeries(data.close, indSet.rsiPeriod),
    macd: macdSeries(data.close, indSet.macdFast, indSet.macdSlow, indSet.macdSignal),
  }), [data, indSet.rsiPeriod, indSet.macdFast, indSet.macdSlow, indSet.macdSignal])
  const box = useRef<HTMLDivElement>(null)
  const labelBox = useRef<HTMLDivElement>(null)
  // the toolbar can be folded down to its grip and arrow, leaving more of the chart visible
  const [toolsOpen, setToolsOpen] = useState(() => localStorage.getItem('ls-tools-open') ? localStorage.getItem('ls-tools-open') !== '0' : window.innerWidth > 760)
  const toggleTools = () => setToolsOpen((o) => { localStorage.setItem('ls-tools-open', o ? '0' : '1'); return !o })
  const tools = useDrag('ls-tools-pos', { x: 8, y: 70 }) // the drawing / zoom toolbar can be dragged by its grip
  const chartRef = useRef<IChartApi | null>(null)
  const hoverRef = useRef(onHover)
  const levelsRef = useRef<{ name: string; price: number }[]>([]) // Res / Sup / Range prices, named on hover
  const tipRef = useRef<HTMLDivElement>(null)
  hoverRef.current = onHover
  const spikeRef = useRef(onSpike)
  spikeRef.current = onSpike // read when a tag is clicked, so a new handler never rebuilds the chart
  // the zoom/scroll you chose, kept as bars-from-the-latest-bar so it survives the periodic data refresh (same stock + timeframe)
  const viewRef = useRef<{ key: string; fromOff: number; toOff: number } | null>(null)
  // until you zoom or drag the chart yourself, a change of its width (phone layout settling, rotating, resizing the window) re-fits the view
  const userMoved = useRef(false)
  const priceView = useRef<{ key: string; from: number; to: number } | null>(null) // the price range you set by dragging or zooming the price axis, kept when the chart redraws
  const rangeApplied = useRef(0)
  const buyLine = useRef<{ line: IPriceLine; qty: number; avg: number } | null>(null) // your buy line, whose label follows the live price
  const resetRef = useRef<() => void>(() => {})
  // drag-a-box zoom: the selection tool is on until one box is drawn (or Esc / the button again)
  const [tool, setTool] = useState<null | 'zoom' | 'draw' | 'hline' | 'tline'>(null) // zoom: box zooms in; draw/hline/tline: placed drawings
  const selecting = tool !== null
  const [drawings, setBoxes] = useState<Drawing[]>([])
  const [chartVer, setChartVer] = useState(0) // bumps when the chart is rebuilt so drawings re-attach to the new one
  const drawLayer = useRef<HTMLDivElement>(null)
  const [boxSel, setBoxSel] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const mainRef = useRef<ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | null>(null)
  const lastBar = useRef<{ time: number; open: number; high: number; low: number; close: number } | null>(null)

  // A redraw builds the new chart beside the old one (invisible) and swaps once it has painted, so the candles never blank out.
  const retired = useRef<{ chart: IChartApi; host: HTMLDivElement }[]>([])
  const disposeRetired = () => { for (const r of retired.current.splice(0)) { try { r.chart.remove() } catch { /* already gone */ } r.host.remove() } }
  useEffect(() => {
    if (!box.current) return
    const pal = chartColors(theme)
    const intraday = data.interval !== '1d' && data.interval !== '1wk'
    const host = document.createElement('div')
    host.style.cssText = 'position:absolute;inset:0'
    const swap = retired.current.length > 0 && !document.hidden // a hidden tab paints no frames, so swap at once there
    if (!swap) disposeRetired()
    if (swap) host.style.opacity = '0' // hidden until painted; the first draw has nothing to swap with
    box.current.appendChild(host)
    let raf1 = 0, raf2 = 0
    if (swap) raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => { host.style.opacity = ''; disposeRetired() }) })
    const chart = createChart(host, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: pal.bg }, textColor: pal.text, attributionLogo: false, panes: { separatorColor: pal.border } },
      grid: { vertLines: { color: pal.grid }, horzLines: { color: pal.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: pal.border },
      timeScale: { borderColor: pal.border, timeVisible: intraday, secondsVisible: false, minBarSpacing: 0.2 },
    })
    chartRef.current = chart
    const t = data.time as UTCTimestamp[]
    const n = t.length
    // the axis tags show only the price; point at one to see its name (Res, Sup, Range high, Range low)
    const el = box.current
    const onMove = (e: MouseEvent) => {
      const tip = tipRef.current, m = mainRef.current
      if (!el || !tip || !m) return
      const rc = el.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top
      const axisW = chart.priceScale('right').width()
      const hit = x >= rc.width - axisW ? levelsRef.current.find((l) => { const yy = m.priceToCoordinate(l.price); return yy !== null && Math.abs(yy - y) <= 9 }) : undefined
      if (!hit) { tip.style.display = 'none'; return }
      tip.textContent = hit.name
      tip.style.display = 'block'
      tip.style.left = `${el.offsetLeft + rc.width - axisW - tip.offsetWidth - 6}px`
      tip.style.top = `${el.offsetTop + y - 11}px`
    }
    const onLeave = () => { if (tipRef.current) tipRef.current.style.display = 'none' }
    el?.addEventListener('mousemove', onMove)
    el?.addEventListener('mouseleave', onLeave)
    // hovering a bar reports its index (works the same on every timeframe)
    chart.subscribeCrosshairMove((p) => {
      if (!p.time) { hoverRef.current?.(null); return }
      let lo = 0, hi = n - 1
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (t[mid] <= (p.time as number)) lo = mid; else hi = mid - 1 }
      hoverRef.current?.(n ? lo : null)
    })
    const ind = data.indicators

    // ---- pane 0: price ----
    const bars = t.map((time, i) => ({
      time, open: data.open[i], high: data.high[i], low: data.low[i], close: data.close[i],
    }))
    let main: ISeriesApi<'Candlestick'> | ISeriesApi<'Line'>
    if (chartType === 'candles') {
      const s = chart.addSeries(CandlestickSeries, {
        upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN,
      })
      s.setData(bars)
      main = s
    } else {
      const s = chart.addSeries(LineSeries, { color: pal.line, lineWidth: 2 })
      s.setData(bars.map((b) => ({ time: b.time, value: b.close })))
      main = s
    }
    mainRef.current = main
    lastBar.current = n ? { ...bars[n - 1] } : null

    // volume, overlaid at the bottom of the price pane
    const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false })
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
    // big-volume bars (2.5x the average of the previous 20 bars or more): solid colour here, drawn thick by the overlay below
    const spikes = overlays.bigVolume === false ? [] : bigVolumes(data.volume, overlays.bigVolumeTimes ?? 2.5).map((x) => ({ ...x, up: data.close[x.i] >= data.open[x.i] }))
    const spikeAt = new Set(spikes.map((x) => x.i))
    vol.setData(t.map((time, i) => ({ time, value: data.volume[i], color: (data.close[i] >= data.open[i] ? '#26a69a' : '#ef5350') + (spikeAt.has(i) ? '' : '40') })))

    const addLine = (vals: (number | null)[], color: string, width: 1 | 2 = 1, style = LineStyle.Solid) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: width, lineStyle: style, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false })
      s.setData(line(data.time, vals))
    }
    // moving averages: blue 20, green 50, orange 100, red 200 (simple or exponential)
    const kind = overlays.maType ?? 'sma'
    for (const n of [20, 50, 100, 200] as const) if (overlays[`sma${n}`]) addLine(ind[`${kind}${n}`], pal[`sma${n}`], n === 200 ? 2 : 1)
    if (overlays.bb) {
      addLine(ind.bb_upper, '#9aa5b1', 1, LineStyle.Dashed)
      addLine(ind.bb_lower, '#9aa5b1', 1, LineStyle.Dashed)
    }

    const zigLegs: { series: ISeriesApi<'Line'>; t0: number; p0: number; t1: number; p1: number }[] = []
    // ZigZag swings, labelled HH / HL (higher high / higher low) and LH / LL (lower high / lower low)
    if (overlays.zigzag && n > 10) {
      const sw = zigzag(data.high, data.low, zigzagDev(data.high, data.low, data.close, overlays.zigzagMult ?? 2.5))
      if (sw.length > 1) {
        const zs = chart.addSeries(LineSeries, { color: '#26a69a', lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false })
        // a point's colour paints the leg that starts at it: green when the next swing is higher, red when lower
        zs.setData(sw.map((p, k) => ({ time: t[p.i], value: p.price, color: (sw[k + 1]?.price ?? p.price) >= p.price ? '#26a69a' : '#ef5350' })).filter((x, k, a) => k === 0 || x.time > a[k - 1].time)) // a spike bar can be a swing high and a swing low at once
        createSeriesMarkers(zs, sw.filter((p) => p.label).map((p) => ({
          time: t[p.i], position: p.high ? 'aboveBar' as const : 'belowBar' as const, shape: 'circle' as const, size: 0.4,
          color: p.label === 'HH' || p.label === 'HL' ? '#26a69a' : '#ef5350', text: p.label,
        })))
        // the % move of each leg, written on the middle of the line: low to high is a rise (+), high to low a fall (-)
        sw.slice(1).forEach((p, k) => zigLegs.push({ series: zs, t0: t[sw[k].i], p0: sw[k].price, t1: t[p.i], p1: p.price }))
      }
    }

    // open on the recent past (daily and hourly: last 2 months); older bars are one drag away
    const DAY = 86400
    const windowSecs: Record<string, number> = { '1m': DAY, '5m': 3 * DAY, '15m': 10 * DAY, '1h': 60 * DAY, '2h': 60 * DAY, '4h': 60 * DAY, '1d': 60 * DAY, '1wk': 365 * DAY }
    const span = windowSecs[data.interval] ?? 60 * DAY
    const from = n ? t.findIndex((x) => x >= t[n - 1] - span) : 0

    // the trend line and channel are projected the next 100 candles on every timeframe, so the direction and levels can be read ahead
    const ext = overlays.trend ? TREND_AHEAD : 0
    const stepSecs = n > 1 ? t[n - 1] - t[n - 2] : 86400
    const future = ext ? futureTimes(t[n - 1], stepSecs, ext, data.interval) : []

    // pivot levels (TradingView "Auto"): the last 3 pivot sets, each from the period before it and drawn across its own period.
    // Period follows the timeframe: 1m/5m/15m daily, 1H weekly, 1D monthly, 1W yearly.
    const pivLabels: { name: HTMLDivElement; rate: HTMLDivElement | null; series: ISeriesApi<'Line'>; price: number; start: number; end: number }[] = []
    if (labelBox.current) labelBox.current.replaceChildren()
    const zigTags = zigLegs.map((g) => {
      const el = document.createElement('div'), move = ((g.p1 - g.p0) / g.p0) * 100
      el.className = `zigpct ${move >= 0 ? 'rise' : 'fall'}`
      el.textContent = `${move >= 0 ? '+' : ''}${move.toFixed(1)}%`
      labelBox.current?.appendChild(el)
      return { ...g, el }
    })
    const volTags = spikes.map((x) => {
      const bar = document.createElement('div'), tag = document.createElement('div')
      bar.className = `volbar ${x.up ? 'rise' : 'fall'}`
      const clickable = !!spikeRef.current
      tag.className = `voltag ${x.up ? 'rise' : 'fall'}${clickable ? ' click' : ''}`
      tag.textContent = `${x.ratio.toFixed(1)}×`
      tag.title = `Big volume: ${x.ratio.toFixed(1)} times the 20-bar average on a ${x.up ? 'rising' : 'falling'} bar. Close ${data.close[x.i].toFixed(2)}, high ${data.high[x.i].toFixed(2)}, low ${data.low[x.i].toFixed(2)}${clickable ? '. Click to see who traded.' : ''}`
      if (clickable) tag.onclick = (e) => { e.stopPropagation(); spikeRef.current?.({ date: new Date(data.time[x.i] * 1000).toISOString().slice(0, 10), ratio: x.ratio, up: x.up }) }
      labelBox.current?.append(bar, tag)
      return { ...x, bar, tag }
    })
    if (pivotType !== 'off' && n > 1) {
      const per = periods(data.time, data.high, data.low, data.close, autoPeriod(data.interval))
      const step = n > 1 ? t[n - 1] - t[n - 2] : 86400
      const last = per.length - 1
      for (let pi = Math.max(1, last - 2); pi <= last; pi++) {
        const prev = per[pi - 1]
        const cur = per[pi]
        const isCurrent = pi === last
        const start = t[cur.a]
        const end = (isCurrent || cur.b === cur.a ? t[cur.b] + step : t[cur.b]) as UTCTimestamp // current set runs to the latest bar
        for (const [name, price] of Object.entries(pivotLevels(pivotType, prev.high, prev.low, prev.close))) {
          const base = name === 'P' ? '#2962ff' : '#e8890c'
          const s2 = chart.addSeries(LineSeries, {
            color: isCurrent ? base : base + '99', lineWidth: name === 'P' ? 2 : 1, lineStyle: LineStyle.Solid,
            lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false,
          })
          s2.setData([{ time: start, value: price }, { time: end, value: price }])
          if (labelBox.current) {
            // small name tag (P, R1, S2…) beside the left end of every segment
            const tag = (text: string, cls: string) => {
              const el = document.createElement('div')
              el.className = cls
              el.style.color = base
              el.textContent = text
              labelBox.current!.appendChild(el)
              return el
            }
            // the price, only for the current set and only when the switch is on, beside the right end
            pivLabels.push({ name: tag(name, 'pivtag'), rate: isCurrent && pivotRates ? tag(price.toFixed(2), 'pivtag rate') : null, series: s2, price, start, end })
          }
        }
      }
    }

    // Trend channel and Range follow the bars on screen: they are recalculated whenever you zoom, scroll or change timeframe.
    //  - Trend: least-squares line through the visible closes, +/-2 standard deviations, projected ~2 days ahead when the latest bar is visible.
    //  - Range: over the last 30 visible candles, a line at the highest high of the 3-5 top peaks and at the lowest low of the 3-5 lowest troughs,
    //    solid across the loaded bars and dotted 100 bars into the future.
    levelsRef.current = []
    let refit: (a: number, b: number) => void = () => {}
    const trendOn = overlays.trend, rangeOn = !!overlays.range
    if ((trendOn || rangeOn) && n >= 8) {
      const mk = (color: string, width: 1 | 2 | 3, style: LineStyle, tag = false) =>
        chart.addSeries(LineSeries, { color, lineWidth: width, lineStyle: style, lastValueVisible: tag, priceLineVisible: false, crosshairMarkerVisible: false })
      const tMid = trendOn ? mk('#26a69a', 1, LineStyle.Dashed) : null
      const tUp = trendOn ? mk('#26a69a', 2, LineStyle.Solid) : null
      const tLo = trendOn ? mk('#26a69a', 2, LineStyle.Solid) : null
      const pMid: ISeriesApi<'Line'> | null = null // the middle line is not projected: only the channel edges are extended
      const pUp = trendOn && future.length ? mk('#26a69a', 2, LineStyle.Dotted, true) : null
      const pLo = trendOn && future.length ? mk('#26a69a', 2, LineStyle.Dotted, true) : null
      const fut100 = rangeOn ? futureTimes(t[n - 1], stepSecs, 100, data.interval) : []
      const mkRange = (color: string) => ({
        solid: mk(color, 1, LineStyle.Solid), dotted: fut100.length ? mk(color, 1, LineStyle.Dotted) : null,
        tag: null as ReturnType<ISeriesApi<'Line'>['createPriceLine']> | null, color,
      })
      const rHi = rangeOn ? mkRange('#ff9800') : null
      const rLo = rangeOn ? mkRange('#1e88e5') : null
      const clear = (...ss: (ISeriesApi<'Line'> | null)[]) => ss.forEach((x) => x?.setData([]))

      const doTrend = (a: number, b: number) => {
        const m = b - a + 1
        if (!tMid || !tUp || !tLo) return
        if (m < 10) { clear(tMid, tUp, tLo, pMid, pUp, pLo); return }
        let sx = 0, sy = 0, sxy = 0, sxx = 0
        for (let k = 0; k < m; k++) { const y = data.close[a + k]; sx += k; sy += y; sxy += k * y; sxx += k * k }
        const slope = (m * sxy - sx * sy) / (m * sxx - sx * sx)
        const icpt = (sy - slope * sx) / m
        let ss = 0
        for (let k = 0; k < m; k++) ss += (data.close[a + k] - (icpt + slope * k)) ** 2
        const band = 2 * Math.sqrt(ss / m)
        const color = slope >= 0 ? '#26a69a' : '#ef5350'
        for (const x of [tMid, tUp, tLo, pMid, pUp, pLo]) x?.applyOptions({ color })
        const seg = (x: ISeriesApi<'Line'>, off: number) => x.setData([{ time: t[a], value: icpt + off }, { time: t[b], value: icpt + slope * (m - 1) + off }])
        seg(tMid, 0); seg(tUp, band); seg(tLo, -band)
        if (b >= n - 1 && future.length && pUp && pLo) {
          // one point for every future candle (not just the two ends), so the channel keeps the same slope and is drawn 100 bars wide
          const proj = (x: ISeriesApi<'Line'>, off: number) => x.setData([
            { time: t[n - 1], value: icpt + slope * (m - 1) + off },
            ...future.map((ft, k) => ({ time: ft as UTCTimestamp, value: icpt + slope * (m - 1 + k + 1) + off })),
          ])
          proj(pUp, band); proj(pLo, -band)
          const endV = (off: number) => icpt + slope * (m - 1 + future.length) + off
          levelsRef.current.push({ name: 'Res', price: endV(band) }, { name: 'Sup', price: endV(-band) })
        } else clear(pMid, pUp, pLo)
      }

      const doRange = (a: number, b: number) => {
        if (!rHi || !rLo) return
        const w0 = Math.max(a, b - 29)
        const pick = (vals: number[], top: boolean) => {
          const idx: number[] = [], all: number[] = []
          for (let i = w0; i <= b; i++) {
            const p = vals[i - 1] ?? vals[i], q = vals[i + 1] ?? vals[i]
            if (top ? vals[i] >= p && vals[i] >= q : vals[i] <= p && vals[i] <= q) idx.push(i); else all.push(i)
          }
          const rank = (x: number[]) => x.sort((u, v) => (top ? vals[v] - vals[u] : vals[u] - vals[v]))
          const chosen = rank(idx).slice(0, 5)
          if (chosen.length < 3) chosen.push(...rank(all).slice(0, 3 - chosen.length)) // too few clear peaks: fall back to the extreme bars
          return chosen
        }
        const line = (rr: ReturnType<typeof mkRange>, vals: number[], top: boolean, title: string) => {
          if (rr.tag) { rr.solid.removePriceLine(rr.tag); rr.tag = null }
          if (b - w0 < 3) { clear(rr.solid, rr.dotted); return }
          const ids = pick(vals, top)
          const level = top ? Math.max(...ids.map((k) => vals[k])) : Math.min(...ids.map((k) => vals[k]))
          rr.solid.setData([{ time: t[0], value: level }, { time: t[n - 1], value: level }])
          rr.dotted?.setData([{ time: t[n - 1], value: level }, { time: fut100[fut100.length - 1] as UTCTimestamp, value: level }])
          levelsRef.current.push({ name: title, price: level })
          rr.tag = rr.solid.createPriceLine({ price: level, color: rr.color, lineVisible: false, axisLabelVisible: true, title: '' })
        }
        line(rHi, data.high, true, 'Range high')
        line(rLo, data.low, false, 'Range low')
        const hiL = levelsRef.current.find((l) => l.name === 'Range high'), loL = levelsRef.current.find((l) => l.name === 'Range low')
        if (hiL && loL && loL.price > 0) {
          hiL.name = `Range high · +${(((hiL.price - loL.price) / loL.price) * 100).toFixed(2)}% from the low`
          loL.name = `Range low · -${(((hiL.price - loL.price) / hiL.price) * 100).toFixed(2)}% from the high`
        }
      }
      refit = (a, b) => {
        a = Math.max(0, Math.ceil(a)); b = Math.min(n - 1, Math.floor(b))
        if (b - a < 2) return
        levelsRef.current = []
        if (trendOn) doTrend(a, b)
        if (rangeOn) doRange(a, b)
      }
    }

    // your buys: one line at the average price paid (with the gain or loss against the latest close) and an arrow on each buy date
    for (const l of oi ?? []) main.createPriceLine({ price: l.price, color: l.color, lineWidth: 1, lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: true, title: l.name })
    buyLine.current = null
    if (buys && buys.length && n) {
      const qty = buys.reduce((a, b) => a + b.qty, 0), avg = buys.reduce((a, b) => a + b.qty * b.price, 0) / qty
      const title = buyTitle(qty, avg, data.close[n - 1])
      buyLine.current = { line: main.createPriceLine({ price: avg, color: '#7b1fa2', lineWidth: 2, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title }), qty, avg }
      // keep the line on screen even when the price has moved far from it
      main.applyOptions({
        autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
          const r = original()
          return r?.priceRange ? { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, avg), maxValue: Math.max(r.priceRange.maxValue, avg) } } : r
        },
      } as never)
      const day = (x: number) => new Date((x + 19800) * 1000).toISOString().slice(0, 10)
      const marks = buys.map((b) => {
        let i = t.findIndex((x) => day(x) === b.bought_on) // the day itself (its first bar intraday) ...
        if (i < 0) for (let k = n - 1; k >= 0; k--) if (day(t[k]) <= b.bought_on) { i = k; break } // ... else the bar that covers it (weekly)
        return { i, b }
      }).filter((m) => m.i >= 0).sort((a, b) => a.i - b.i)
      createSeriesMarkers(main, marks.map(({ i, b }) => ({ time: t[i], position: 'belowBar' as const, shape: 'arrowUp' as const, color: '#7b1fa2', text: `B ${b.qty} @ ${b.price}` })))
    }

    const evDots: { el: HTMLDivElement; time: number }[] = []
    // our own mark in the bottom-left corner, where the charting library's logo used to be
    const lsMark = document.createElement('div')
    lsMark.className = 'lsmark'
    lsMark.innerHTML = '<img src="/logo-full.svg" alt="LS" />'
    labelBox.current?.appendChild(lsMark)
    // Dividend (D), results (R) and split (S) circles along the bottom of the chart, one per date: filled for past dates, dashed for coming ones.
    // Point at a circle for the details. They are placed by place() below, so they follow the chart when it is dragged or zoomed.
    if (events && overlays.events !== false && n) {
      const dayOf = (x: number) => new Date((x + 19800) * 1000).toISOString().slice(0, 10)
      const lastDay = dayOf(t[n - 1])
      const horizon = new Date((t[n - 1] + 19800 + 120 * 86400) * 1000).toISOString().slice(0, 10)
      const where = (date: string): { time: number; price: number } | null => {
        if (date > lastDay) return date > horizon ? null : { time: Date.parse(`${date}T00:00:00Z`) / 1000 + 12 * 3600 - 19800, price: data.close[n - 1] }
        let i = t.findIndex((x) => dayOf(x) === date) // the day itself (its first bar intraday) ...
        if (i < 0) for (let k = n - 1; k >= 0; k--) if (dayOf(t[k]) <= date) { i = k; break } // ... else the bar that covers it (weekly)
        return i < 0 ? null : { time: t[i], price: data.close[i] }
      }
      const cur = events.currency
      const money = (v: number | null | undefined) => (v === null || v === undefined ? '' : `${cur}${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`)
      const nice = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      const inDays = (date: string) => { const d = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.now()) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days` }
      const line = (label: string, value: string) => `<div><span>${label}</span><b>${value}</b></div>`
      const list: { time: number; price: number; kind: 'D' | 'R' | 'S'; future: boolean; html: string }[] = []
      for (const d of events.dividends) {
        const at = where(d.date)
        if (!at) continue
        const yld = d.amount && at.price ? ` (about ${((d.amount / at.price) * 100).toFixed(2)}% of the price)` : ''
        list.push({ ...at, kind: 'D', future: d.future, html: `<h4>${d.future ? 'Coming dividend' : 'Dividend'}</h4>` + line('Ex-dividend date', `${nice(d.date)}${d.future ? ` (${inDays(d.date)})` : ''}`)
          + (d.amount ? line(d.estimate ? 'Amount (last payout, not announced yet)' : 'Amount per share', `${money(d.amount)}${yld}`) : '')
          + `<p>Own the share before the ex-dividend date to receive it. The price usually drops by about the dividend on that day.</p>` })
      }
      for (const r of events.results) {
        const at = where(r.date)
        if (!at) continue
        const beat = r.surprise === null || r.surprise === undefined ? '' : r.surprise >= 0 ? `beat by ${r.surprise.toFixed(1)}%` : `missed by ${Math.abs(r.surprise).toFixed(1)}%`
        list.push({ ...at, kind: 'R', future: r.future, html: `<h4>${r.future ? 'Results expected' : 'Results announced'}</h4>` + line(r.future ? 'Expected date' : 'Date', `${nice(r.date)}${r.future ? ` (${inDays(r.date)})` : ''}`)
          + (r.estimate !== null && r.estimate !== undefined ? line('Analysts expect (EPS)', money(r.estimate)) : '')
          + (r.eps !== null && r.eps !== undefined ? line('Reported (EPS)', `${money(r.eps)}${beat ? `, ${beat}` : ''}`) : '')
          + (r.dividend_meeting ? line('Board agenda', 'Dividend considered') : '')
          + (r.future ? '<p>The date can still change until the company confirms it. Prices often move sharply on results day.</p>' : '') })
      }
      for (const s of events.splits) {
        const at = where(s.date)
        if (at) list.push({ ...at, kind: 'S', future: false, html: `<h4>${s.ratio > 1 ? 'Stock split / bonus' : 'Reverse split'}</h4>` + line('Date', nice(s.date)) + line('Ratio', s.text)
          + `<p>${s.ratio > 1 ? `Each share became ${s.ratio}. The share price fell to about 1/${s.ratio} of what it was, with the same total value.` : 'Shares were merged, so the price rose in proportion.'} The chart's earlier prices are already adjusted.</p>` })
      }
      if (list.length) {
        const carrier = chart.addSeries(LineSeries, { color: 'rgba(0,0,0,0)', lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false })
        const pts = new Map<number, number>() // keeps the coming dates on the time axis so they can be placed
        list.forEach((m) => pts.set(m.time, m.price))
        carrier.setData([...pts].sort((a, b) => a[0] - b[0]).map(([time, value]) => ({ time: time as UTCTimestamp, value })))
        const tip = document.createElement('div')
        tip.className = 'evtip'
        labelBox.current?.appendChild(tip)
        list.sort((a, b) => a.time - b.time).forEach((m) => {
          const el = document.createElement('div')
          el.className = `evdot ${m.kind} ${m.future ? 'soon' : ''}`
          el.textContent = m.kind
          el.addEventListener('mouseenter', () => {
            tip.innerHTML = m.html
            tip.style.display = 'block'
            const box0 = labelBox.current?.getBoundingClientRect(), r = el.getBoundingClientRect()
            if (!box0) return
            const x = r.left - box0.left + r.width / 2
            tip.style.left = `${Math.min(Math.max(x - tip.offsetWidth / 2, 4), box0.width - tip.offsetWidth - 4)}px`
            tip.style.top = `${Math.max(r.top - box0.top - tip.offsetHeight - 8, 4)}px`
          })
          el.addEventListener('mouseleave', () => { tip.style.display = 'none' })
          labelBox.current?.appendChild(el)
          evDots.push({ el, time: m.time })
        })
      }
    }

    if (levels) {
      const line2 = (price: number | undefined, color: string, title: string) =>
        price !== undefined && main.createPriceLine({ price, color, lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title })
      line2(levels.entry, pal.accent, 'Entry')
      line2(levels.stop, '#ef5350', 'Stop')
      line2(levels.target, '#26a69a', 'Target')
    }

    // ---- indicator panes below the price: RSI, then MACD (each can be hidden) ----
    let nextPane = 1
    const rsiPane = showPanes && indSet.showRsi ? nextPane++ : -1
    const macdPane = showPanes && indSet.showMacd ? nextPane++ : -1
    if (rsiPane > 0) {
      // the 30-70 zone is shaded: a flat line at the upper level filled down to the lower level
      const zone = chart.addSeries(BaselineSeries, {
        baseValue: { type: 'price', price: indSet.rsiLow }, topLineColor: 'transparent', bottomLineColor: 'transparent',
        topFillColor1: 'rgba(124, 92, 255, 0.20)', topFillColor2: 'rgba(38, 166, 154, 0.10)', bottomFillColor1: 'transparent', bottomFillColor2: 'transparent',
        lineVisible: false, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
      }, rsiPane)
      zone.setData(t.map((time) => ({ time, value: indSet.rsiHigh })))
      const rsi = chart.addSeries(LineSeries, { color: pal.rsi, lineWidth: 2, priceLineVisible: false, title: `RSI ${indSet.rsiPeriod}` }, rsiPane)
      rsi.setData(line(data.time, calc.rsi))
      rsi.createPriceLine({ price: indSet.rsiHigh, color: '#ef535088', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' })
      rsi.createPriceLine({ price: indSet.rsiLow, color: '#26a69a88', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' })
      chart.panes()[rsiPane].setStretchFactor(1.4)
    }
    if (macdPane > 0) {
      const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, macdPane)
      hist.setData(t.map((time, i) => ({ time, value: calc.macd.hist[i], color: calc.macd.hist[i] >= 0 ? '#26a69aaa' : '#ef5350aa' })))
      const m = chart.addSeries(LineSeries, { color: pal.macd, lineWidth: 2, priceLineVisible: false, title: 'MACD' }, macdPane)
      m.setData(t.map((time, i) => ({ time, value: calc.macd.line[i] })))
      const sg = chart.addSeries(LineSeries, { color: '#f57c00', lineWidth: 1, priceLineVisible: false, title: 'Signal' }, macdPane)
      sg.setData(t.map((time, i) => ({ time, value: calc.macd.signal[i] })))
      chart.panes()[macdPane].setStretchFactor(1.6)
    }
    // extra indicators from the Indicators button: overlays on the price pane, oscillators in their own panes
    let paneNo = nextPane
    if (showPanes) {
      for (const { ex, def, out } of extraOuts) {
        if (!ex.shown) continue
        const isPane = def.kind === 'pane'
        const pi = isPane ? paneNo++ : 0
        out.lines.forEach((ln, li) => {
          const opts = ln.dots
            ? { color: ln.color, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }
            : { color: ln.color, lineWidth: ln.width ?? 1, lineStyle: ln.dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false, lastValueVisible: isPane && li === 0, title: ln.title ?? '', crosshairMarkerVisible: false }
          const sr = chart.addSeries(LineSeries, opts as never, pi)
          // null values become gaps (whitespace) so e.g. Supertrend's green and red segments do not join
          sr.setData(t.map((time, i) => {
            const v = ln.values[i]
            return v === null || Number.isNaN(v) ? { time } : ln.dots ? { time, value: v, color: ln.dotColors?.[i] ?? ln.color } : { time, value: v }
          }) as never)
          if (isPane && li === 0) for (const lv of out.levels ?? []) sr.createPriceLine({ price: lv.price, color: lv.color, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' })
        })
        if (isPane) { chart.panes()[pi].setStretchFactor(1.2) }
      }
    }
    if (paneNo > 1) chart.panes()[0].setStretchFactor(5)
    // indicator panels take about a fifth of the chart each (at most 35% together), so the price chart always stays the larger part.
    // A panel can be minimised to its title row or maximised (to half the chart) from its own buttons. Runs once the chart has its real
    // size, again when the window changes size, and when a panel's mode changes.
    const fitPanes = () => {
      const total = box.current?.clientHeight ?? 0
      const count = paneNo - 1
      if (count < 1 || total < 200) return
      const avail = total - 30 // minus the time axis
      const per = Math.round(Math.max(56, Math.min(avail * 0.2, (avail * 0.35) / count)))
      const ps = chart.panes()
      const pick = (m: 'min' | 'max' | undefined) => (m === 'min' ? 30 : m === 'max' ? Math.round(avail * 0.5) : per)
      const h: number[] = []
      if (rsiPane > 0) h[rsiPane] = pick(paneModeRef.current.rsi)
      if (macdPane > 0) h[macdPane] = pick(paneModeRef.current.macd)
      for (let i = nextPane; i < paneNo; i++) h[i] = per
      const used = h.reduce((a, v) => a + (v ?? 0), 0)
      // stretch factors in pixels: each panel gets its height, the price pane takes the rest
      ps[0].setStretchFactor(Math.max(avail - used, avail * 0.3))
      h.forEach((v, i) => { if (v && ps[i]) ps[i].setStretchFactor(v) })
    }
    fitPanesRef.current = () => { try { fitPanes() } catch { /* the chart was just replaced */ } }
    fitPanes()
    window.setTimeout(() => fitPanesRef.current(), 120)
    chart.timeScale().subscribeSizeChange(() => fitPanesRef.current())

    const viewKey = `${data.symbol}|${data.interval}`
    const picked = range && range.interval === data.interval ? range : null // wait for that candle size to load
    if (picked && rangeApplied.current !== picked.id) { rangeApplied.current = picked.id; viewRef.current = null }
    const applyDefault = () => {
      if (picked && n > 1) {
        const a = rangeStart(t, picked)
        const pad = ext + 2 // leave room on the right for the projected trend
        chart.timeScale().setVisibleLogicalRange({ from: a - 0.5, to: n - 1 + pad })
      } else if (n > 20 && from > 0) chart.timeScale().setVisibleLogicalRange({ from: Math.max(from - 1, 0), to: n + ext + (pivotRates && pivotType !== 'off' ? 9 : 3) })
      else chart.timeScale().fitContent()
    }
    const sv = viewRef.current
    if (!sv || sv.key !== viewKey) userMoved.current = false
    if (sv && sv.key === viewKey && n > 5) chart.timeScale().setVisibleLogicalRange({ from: n + sv.fromOff, to: n + sv.toOff })
    else applyDefault()
    chart.timeScale().subscribeSizeChange(() => { if (!userMoved.current) applyDefault() }) // the chart got wider or narrower before you touched it: fit the view again
    const pv = priceView.current
    if (pv && pv.key === viewKey) { try { chart.priceScale('right').applyOptions({ autoScale: false }); chart.priceScale('right').setVisibleRange({ from: pv.from, to: pv.to }) } catch { /* fall back to the automatic scale */ } }
    resetRef.current = () => { viewRef.current = null; priceView.current = null; userMoved.current = false; chart.priceScale('right').applyOptions({ autoScale: true }); applyDefault() }
    chart.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (r && userMoved.current) viewRef.current = { key: viewKey, fromOff: r.from - n, toOff: r.to - n } })
    // Trend and Range follow what is on screen (debounced while dragging or zooming)
    const vr0 = chart.timeScale().getVisibleLogicalRange()
    refit(vr0 ? vr0.from : from, vr0 ? vr0.to : n - 1)
    let fitTimer = 0
    chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (!r) return
      window.clearTimeout(fitTimer)
      fitTimer = window.setTimeout(() => refit(r.from, r.to), 120)
    })

    const place = () => {
      const ts = chart.timeScale()
      const w = box.current?.clientWidth ?? 0
      const priceRight = w - chart.priceScale('right').width(), priceH = chart.panes()[0]?.getHeight() ?? 0
      for (const g of zigTags) {
        const x0 = ts.timeToCoordinate(g.t0 as UTCTimestamp), x1 = ts.timeToCoordinate(g.t1 as UTCTimestamp)
        const y0 = g.series.priceToCoordinate(g.p0), y1 = g.series.priceToCoordinate(g.p1)
        let show = x0 !== null && x1 !== null && y0 !== null && y1 !== null && Math.hypot(x1 - x0, y1 - y0) >= 45 // short legs would only clutter
        if (show) {
          const x = (x0! + x1!) / 2, y = (y0! + y1!) / 2
          show = x > 20 && x < priceRight - 20 && y > 8 && y < priceH - 8
          g.el.style.left = `${x}px`
          g.el.style.top = `${y}px`
        }
        g.el.style.display = show ? 'block' : 'none'
      }
      const wide = Math.max(7, Math.min(16, ts.options().barSpacing * 1.4))
      let lastTagX = -1e9
      for (const v of volTags) {
        const x = ts.timeToCoordinate(t[v.i]), top = vol.priceToCoordinate(data.volume[v.i]), base = vol.priceToCoordinate(0)
        const show = x !== null && top !== null && base !== null && x > 0 && x < priceRight - 4
        v.bar.style.display = show ? 'block' : 'none'
        const room = show && x - lastTagX >= 24 // neighbouring spikes would print on top of each other
        v.tag.style.display = room ? 'block' : 'none'
        if (!show) continue
        Object.assign(v.bar.style, { left: `${x - wide / 2}px`, top: `${top}px`, width: `${wide}px`, height: `${Math.max(2, base - top)}px` })
        if (room) { v.tag.style.left = `${x}px`; v.tag.style.top = `${top - 2}px`; lastTagX = x }
      }
      // the event circles sit along the bottom of the price / volume pane (above RSI, MACD and the time axis); neighbours on the same day or week are set side by side
      const markY = (box.current?.clientHeight ?? 0) - ts.height() - 22
      const evY = priceH - 21
      let evLast = 0
      lsMark.style.top = `${markY - 1}px`
      for (const d of evDots) {
        const x = ts.timeToCoordinate(d.time as UTCTimestamp)
        const show = x !== null && x > 6 && x < priceRight - 6
        d.el.style.display = show ? 'flex' : 'none'
        if (!show) continue
        const xx = Math.max(x!, evLast + 19)
        evLast = xx
        d.el.style.left = `${xx}px`
        d.el.style.top = `${evY}px`
      }
      for (const l of pivLabels) {
        const x0 = ts.timeToCoordinate(l.start as UTCTimestamp)
        const x1 = ts.timeToCoordinate(l.end as UTCTimestamp)
        const y = l.series.priceToCoordinate(l.price)
        const hide = y === null || (x1 !== null && x1 < 0) || (x0 !== null && x0 > w - 70)
        l.name.style.display = hide ? 'none' : 'block'
        if (l.rate) l.rate.style.display = hide || x1 === null || x1 > w - 8 ? 'none' : 'block'
        if (hide || y === null) continue
        // left of the line when there is room, else just inside its start
        const left = x0 !== null && x0 >= 24
        l.name.style.left = `${left ? x0 - l.name.offsetWidth - 3 : Math.max(x0 ?? 0, 0) + 3}px`
        l.name.style.top = `${y - 6 - (left ? 0 : 7)}px`
        if (l.rate && x1 !== null) { l.rate.style.left = `${x1 + 4}px`; l.rate.style.top = `${y - 6}px` }
      }
    }
    place()
    chart.timeScale().subscribeVisibleLogicalRangeChange(place)
    const timer = window.setInterval(place, 400) // also follows vertical auto-scaling
    setChartVer((v) => v + 1)

    return () => {
      window.clearInterval(timer)
      window.clearTimeout(fitTimer)
      el?.removeEventListener('mousemove', onMove)
      el?.removeEventListener('mouseleave', onLeave)
      cancelAnimationFrame(raf1); cancelAnimationFrame(raf2)
      retired.current.push({ chart, host })
      chartRef.current = null
      mainRef.current = null
    }
  }, [data, buys, events, chartType, overlays, pivotType, pivotRates, showPanes, indSet, calc, extraOuts, levels, theme, range, oi])
  useEffect(() => disposeRetired, []) // after the chart effect, so its last chart is retired before this runs on unmount

  // live tick: move the last bar's close/high/low; and, every second, start a new candle when the clock passes the end of the
  // last one (even if the price has not moved) and run the countdown to the next candle under the price label
  const liveRef = useRef(live)
  liveRef.current = live
  const clockRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const apply = (price: number | undefined, ok: boolean | undefined) => {
      let bar = lastBar.current
      const s = mainRef.current
      if (!bar || !s) return
      const step = LIVE_STEP[data.interval], sess = sessionOf(data.symbol)
      const now = Date.now() / 1000 + 19800, day = Math.floor(now / 86400) * 86400
      // a new candle starts on the clock, even before the next data refresh brings it (times are IST wall-clock seconds)
      if (ok && price !== undefined && step && sess && now >= bar.time + step && now - day >= sess[0] && now - day < sess[1] && Math.floor(bar.time / 86400) * 86400 === day) {
        const time = day + sess[0] + Math.floor((now - day - sess[0]) / step) * step
        bar = lastBar.current = { time, open: price, high: price, low: price, close: price }
        if (chartType === 'candles') (s as ISeriesApi<'Candlestick'>).update({ ...bar, time: bar.time as UTCTimestamp })
        else (s as ISeriesApi<'Line'>).update({ time: bar.time as UTCTimestamp, value: bar.close })
      }
      // daily chart: a new session starts a new candle (the data refresh is only every few minutes)
      if (ok && price !== undefined && data.interval === '1d' && sess && sess[1] < 86400 && bar.time < day && (Math.floor(day / 86400) + 3) % 7 < 5 && now - day >= sess[0] && now - day < sess[1]) {
        bar = lastBar.current = { time: day, open: price, high: price, low: price, close: price }
        if (chartType === 'candles') (s as ISeriesApi<'Candlestick'>).update({ ...bar, time: bar.time as UTCTimestamp })
        else (s as ISeriesApi<'Line'>).update({ time: bar.time as UTCTimestamp, value: bar.close })
      }
      if (ok && price !== undefined) {
        bar.close = price
        if (buyLine.current) buyLine.current.line.applyOptions({ title: buyTitle(buyLine.current.qty, buyLine.current.avg, price) })
        bar.high = Math.max(bar.high, price)
        bar.low = Math.min(bar.low, price)
        if (chartType === 'candles') (s as ISeriesApi<'Candlestick'>).update({ ...bar, time: bar.time as UTCTimestamp })
        else (s as ISeriesApi<'Line'>).update({ time: bar.time as UTCTimestamp, value: bar.close })
      }
    }
    const showClock = () => {
      const el = clockRef.current, bar = lastBar.current, s = mainRef.current, chart = chartRef.current, step = LIVE_STEP[data.interval]
      if (!el) return
      const now = Date.now() / 1000 + 19800, day = Math.floor(now / 86400) * 86400, sess = sessionOf(data.symbol)
      const open = !!bar && !!s && !!chart && !!step && !!sess && now - day >= sess[0] && now - day < sess[1] && now - bar.time < step * 3 && now >= bar.time
      const y = open ? s!.priceToCoordinate(bar!.close) : null
      if (!open || y === null) { el.style.display = 'none'; return }
      const w = chart!.priceScale('right').width(), cw = box.current?.clientWidth ?? 0
      el.style.display = 'block'
      el.style.width = `${w}px`
      el.style.left = `${cw - w}px`
      el.style.top = `${y + 10}px`
      el.textContent = clockText(Math.max(0, Math.ceil(step - ((now - bar.time) % step))))
    }
    apply(live?.price, live?.ok)
    showClock()
    const t = window.setInterval(() => { const l = liveRef.current; apply(l?.price, l?.ok); showClock() }, 1000)
    return () => { window.clearInterval(t); if (clockRef.current) clockRef.current.style.display = 'none' }
  }, [live?.price, live?.ok, chartType, data])

  const zoom = (factor: number) => {
    userMoved.current = true
    const ts = chartRef.current?.timeScale()
    const r = ts?.getVisibleLogicalRange()
    if (!ts || !r) return
    const span = (r.to - r.from) * factor
    if (span < 8 || span > data.time.length + 80) return // keep between ~8 bars and the whole history
    ts.setVisibleLogicalRange({ from: r.to - span, to: r.to }) // anchored on the latest bar
  }

  useEffect(() => {
    const el = box.current
    if (!el) return
    const moved = () => { userMoved.current = true }
    el.addEventListener('pointerdown', moved); el.addEventListener('wheel', moved, { passive: true })
    return () => { el.removeEventListener('pointerdown', moved); el.removeEventListener('wheel', moved) }
  }, [])

  // Remember the price scale when you change it by hand (drag or wheel on the price axis, or a double click that puts it back to automatic),
  // so the redraws that follow fresh data keep your zoom instead of snapping back
  useEffect(() => {
    const el = box.current
    if (!el) return
    const key = `${data.symbol}|${data.interval}`
    let tm = 0
    const save = () => {
      window.clearTimeout(tm)
      tm = window.setTimeout(() => {
        const ps = chartRef.current?.priceScale('right')
        if (!ps) return
        if (ps.options().autoScale) { priceView.current = null; return }
        const r = ps.getVisibleRange()
        if (r) priceView.current = { key, from: r.from, to: r.to }
      }, 80)
    }
    el.addEventListener('pointerup', save); el.addEventListener('wheel', save, { passive: true }); el.addEventListener('dblclick', save)
    return () => { window.clearTimeout(tm); el.removeEventListener('pointerup', save); el.removeEventListener('wheel', save); el.removeEventListener('dblclick', save) }
  }, [data.symbol, data.interval])

  // drawings are remembered per stock
  useEffect(() => {
    try { setBoxes(JSON.parse(localStorage.getItem(`ls-boxes:${data.symbol}`) ?? '[]')) } catch { setBoxes([]) }
  }, [data.symbol])
  const saveBoxes = (fn: (cur: Drawing[]) => Drawing[]) => setBoxes((cur) => {
    const n = fn(cur)
    try { localStorage.setItem(`ls-boxes:${data.symbol}`, JSON.stringify(n)) } catch { /* private mode */ }
    return n
  })

  // Draw the user's drawings (box, horizontal line, trend line) as an overlay that follows the chart's time and price scales.
  // Everything is steered directly in the DOM while dragging (smooth) and saved on release.
  useEffect(() => {
    const chart = chartRef.current, main = mainRef.current, layer = drawLayer.current
    if (!chart || !main || !layer) return
    layer.replaceChildren()
    const t = data.time, n = t.length
    const ts = chart.timeScale()
    const SVG = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('class', 'drawsvg')
    layer.appendChild(svg)

    const cleanups: (() => void)[] = []
    const layouts: ((w: number) => void)[] = []
    let dragging = ''
    // Time -> x for ANY timeframe. Inside the loaded bars the nearest bar is used; outside them (e.g. a drawing made on the daily
    // chart viewed on a 5-day 1m chart) the position is extrapolated at the average bar spacing, so lines keep their slope.
    const xOf = (tm: number, _w: number) => {
      const c = ts.timeToCoordinate(tm as UTCTimestamp)
      if (c !== null && tm >= t[0] && tm <= t[n - 1]) return c
      const xa = ts.logicalToCoordinate(0 as Logical), xb = ts.logicalToCoordinate((n - 1) as Logical)
      if (xa === null || xb === null || n < 2) return c ?? 0
      const per = (xb - xa) / (n - 1), avg = (t[n - 1] - t[0]) / (n - 1)
      return tm < t[0] ? xa + (per * (tm - t[0])) / avg : xb + (per * (tm - t[n - 1])) / avg
    }
    const idxAt = (x: number) => { const l = ts.coordinateToLogical(x); return l === null ? null : Math.min(n - 1, Math.max(0, Math.round(l))) }
    const idxOfTime = (tm: number) => { const i = t.findIndex((x) => x >= tm); return i < 0 ? n - 1 : i }
    const pct = (a: number, b: number) => `${b >= a ? '+' : ''}${(((b - a) / a) * 100).toFixed(2)}%`
    const mk = (cls: string, parent: Element = layer, tag = 'div') => { const el = document.createElement(tag); el.className = cls; parent.appendChild(el); return el }
    const remove = (id: string) => saveBoxes((c) => c.filter((k) => k.id !== id))
    const update = (id: string, patch: Partial<Drawing>) => saveBoxes((c) => c.map((k) => (k.id === id ? { ...k, ...patch } : k)))
    const mkX = (parent: Element, id: string, cls = 'drawx') => {
      const x = mk(cls, parent, 'button') as HTMLButtonElement
      x.textContent = '×'; x.title = 'Remove'; x.onclick = () => remove(id)
    }
    const startDrag = (e: PointerEvent, id: string, move: (dx: number, dy: number) => void, commit: () => void) => {
      e.preventDefault(); e.stopPropagation()
      dragging = id
      const sx = e.clientX, sy = e.clientY
      const mv = (ev: PointerEvent) => move(ev.clientX - sx, ev.clientY - sy)
      const stop = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
      const up = () => { stop(); dragging = ''; commit() }
      window.addEventListener('pointermove', mv)
      window.addEventListener('pointerup', up)
      cleanups.push(stop)
    }

    for (const d of drawings) {
      const kind = d.kind ?? 'box'

      // ---------------------------------------------------------------- box: the tag moves it, edges and corners resize it
      if (kind === 'box') {
        const el = mk('drawbox')
        const label = mk('drawlabel', el)
        label.title = 'Drag to move the box'
        mkX(el, d.id)
        let hi = -Infinity, lo = Infinity, cnt = 0
        t.forEach((tm, i) => { if (tm >= d.t0 && tm <= d.t1) { hi = Math.max(hi, data.high[i]); lo = Math.min(lo, data.low[i]); cnt++ } })
        label.textContent = `${cnt ? `${cnt} bar${cnt > 1 ? 's' : ''} · H ${hi.toFixed(2)} · L ${lo.toFixed(2)} · ` : ''}${pct(d.p0, d.p1)}`
        const place = (g: { l: number; r: number; tp: number; bt: number }) => {
          const st = el.style
          st.left = `${Math.min(g.l, g.r)}px`; st.width = `${Math.max(Math.abs(g.r - g.l), 2)}px`
          st.top = `${Math.min(g.tp, g.bt)}px`; st.height = `${Math.max(Math.abs(g.bt - g.tp), 2)}px`
        }
        const grab = (mode: string) => (e: PointerEvent) => {
          const l = el.offsetLeft, tp = el.offsetTop, r = l + el.offsetWidth, bt = tp + el.offsetHeight
          let cur = { l, r, tp, bt }
          startDrag(e, d.id, (dx, dy) => {
            let { l: a, r: b, tp: c, bt: f } = { l, r, tp, bt }
            if (mode === 'move') { a += dx; b += dx; c += dy; f += dy }
            if (mode.includes('w')) a += dx
            if (mode.includes('e')) b += dx
            if (mode.includes('n')) c += dy
            if (mode.includes('s')) f += dy
            cur = { l: a, r: b, tp: c, bt: f }
            place(cur)
          }, () => {
            const i0 = idxAt(Math.min(cur.l, cur.r)), i1 = idxAt(Math.max(cur.l, cur.r))
            const top = main.coordinateToPrice(Math.min(cur.tp, cur.bt)), bottom = main.coordinateToPrice(Math.max(cur.tp, cur.bt))
            if (i0 === null || i1 === null || top === null || bottom === null) return
            const up = d.p1 >= d.p0 // keep the drag direction, which sets the sign of the % change
            update(d.id, { t0: t[i0], t1: t[i1], p0: up ? bottom : top, p1: up ? top : bottom })
          })
        }
        label.onpointerdown = grab('move')
        for (const m of ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se']) mk(`drawh h-${m}`, el).onpointerdown = grab(m)
        layouts.push((w) => {
          if (dragging === d.id) return
          const y0 = main.priceToCoordinate(d.p0), y1 = main.priceToCoordinate(d.p1)
          const xa = xOf(d.t0, w), xb = xOf(d.t1, w)
          if (y0 === null || y1 === null || Math.max(xa, xb) < 0 || Math.min(xa, xb) > w) { el.style.display = 'none'; return }
          el.style.display = 'block'
          place({ l: xa, r: xb, tp: y0, bt: y1 })
        })
      }

      // ---------------------------------------------------------------- horizontal line: drag it up or down
      if (kind === 'hline') {
        const el = mk('drawhline')
        const hit = mk('drawhit', el)
        hit.title = 'Drag up or down to move the line'
        const chip = mk('drawchip hl', el)
        const txt = mk('', chip, 'span')
        mkX(chip, d.id, 'drawx inline')
        txt.textContent = d.p0.toFixed(2)
        let y = 0
        hit.onpointerdown = (e) => {
          const y0 = y
          let last = 0
          startDrag(e, d.id, (_dx, dy) => {
            last = dy
            el.style.top = `${y0 + dy}px`
            const p = main.coordinateToPrice(y0 + dy)
            if (p !== null) txt.textContent = p.toFixed(2)
          }, () => { const p = main.coordinateToPrice(y0 + last); if (p !== null) update(d.id, { p0: p, p1: p }) })
        }
        layouts.push(() => {
          if (dragging === d.id) return
          const yy = main.priceToCoordinate(d.p0)
          if (yy === null) { el.style.display = 'none'; return }
          y = yy
          el.style.display = 'block'; el.style.top = `${yy}px`
          txt.textContent = d.p0.toFixed(2)
        })
      }

      // ---------------------------------------------------------------- trend line: drag a dot to move one end, the line to move it all
      if (kind === 'tline') {
        const g = document.createElementNS(SVG, 'g')
        svg.appendChild(g)
        const ln = (cls: string) => { const l = document.createElementNS(SVG, 'line'); l.setAttribute('class', cls); g.appendChild(l); return l }
        const ext = ln('tl-ext'), vis = ln('tl-vis'), hit = ln('tl-hit')
        const ha = mk('drawdot'), hb = mk('drawdot')
        ha.title = hb.title = 'Drag to move this end'
        const chip = mk('drawchip tl')
        const txt = mk('', chip, 'span')
        mkX(chip, d.id, 'drawx inline')
        type P = { x0: number; y0: number; x1: number; y1: number }
        let p: P = { x0: 0, y0: 0, x1: 0, y1: 0 }
        const set = (l: SVGLineElement, x1: number, y1: number, x2: number, y2: number) => {
          l.setAttribute('x1', String(x1)); l.setAttribute('y1', String(y1)); l.setAttribute('x2', String(x2)); l.setAttribute('y2', String(y2))
        }
        const draw = (q: P) => {
          const w = layer.clientWidth
          set(vis, q.x0, q.y0, q.x1, q.y1); set(hit, q.x0, q.y0, q.x1, q.y1)
          const [a, b] = q.x0 <= q.x1 ? [{ x: q.x0, y: q.y0 }, { x: q.x1, y: q.y1 }] : [{ x: q.x1, y: q.y1 }, { x: q.x0, y: q.y0 }]
          if (b.x - a.x > 1 && b.x < w) { const sl = (b.y - a.y) / (b.x - a.x); set(ext, b.x, b.y, w, b.y + sl * (w - b.x)); ext.style.display = '' } // projected to the right edge
          else ext.style.display = 'none'
          ha.style.left = `${q.x0 - 5}px`; ha.style.top = `${q.y0 - 5}px`
          hb.style.left = `${q.x1 - 5}px`; hb.style.top = `${q.y1 - 5}px`
          chip.style.left = `${(q.x0 + q.x1) / 2}px`; chip.style.top = `${(q.y0 + q.y1) / 2}px`
        }
        txt.textContent = `${pct(d.p0, d.p1)} · ${Math.abs(idxOfTime(d.t1) - idxOfTime(d.t0))} bars`
        const commit = (q: P) => {
          const i0 = idxAt(q.x0), i1 = idxAt(q.x1), pa = main.coordinateToPrice(q.y0), pb = main.coordinateToPrice(q.y1)
          if (i0 === null || i1 === null || pa === null || pb === null) return
          update(d.id, { t0: t[i0], t1: t[i1], p0: pa, p1: pb })
        }
        const grab = (which: 'a' | 'b' | 'all') => (e: PointerEvent) => {
          const s = { ...p }
          let cur = s
          startDrag(e, d.id, (dx, dy) => {
            cur = { x0: s.x0 + (which !== 'b' ? dx : 0), y0: s.y0 + (which !== 'b' ? dy : 0), x1: s.x1 + (which !== 'a' ? dx : 0), y1: s.y1 + (which !== 'a' ? dy : 0) }
            draw(cur)
          }, () => commit(cur))
        }
        hit.onpointerdown = grab('all'); ha.onpointerdown = grab('a'); hb.onpointerdown = grab('b')
        layouts.push((w) => {
          if (dragging === d.id) return
          const y0 = main.priceToCoordinate(d.p0), y1 = main.priceToCoordinate(d.p1)
          const show = y0 !== null && y1 !== null
          g.style.display = ha.style.display = hb.style.display = chip.style.display = show ? '' : 'none'
          if (!show) return
          p = { x0: xOf(d.t0, w), y0, x1: xOf(d.t1, w), y1 }
          draw(p)
        })
      }
    }

    const layout = () => { const w = layer.clientWidth; layouts.forEach((f) => f(w)) }
    layout()
    ts.subscribeVisibleLogicalRangeChange(layout)
    const timer = window.setInterval(layout, 300)
    return () => {
      window.clearInterval(timer); ts.unsubscribeVisibleLogicalRangeChange(layout); layer.replaceChildren()
      cleanups.forEach((f) => f())
    }
  }, [drawings, data, chartVer])

  const newId = () => `${Date.now()}${Math.random().toString(36).slice(2, 6)}`
  const snapX = (x: number) => { const l = chartRef.current?.timeScale().coordinateToLogical(x); const n = data.time.length; return l == null ? null : Math.min(n - 1, Math.max(0, Math.round(l))) }

  function addBox(b: { x0: number; y0: number; x1: number; y1: number }) {
    const main = mainRef.current
    setTool(null); setBoxSel(null)
    if (!main || Math.abs(b.x1 - b.x0) < 8 || Math.abs(b.y1 - b.y0) < 8) return // a click, not a drawing
    const i0 = snapX(Math.min(b.x0, b.x1)), i1 = snapX(Math.max(b.x0, b.x1))
    const pa = main.coordinateToPrice(b.y0), pb = main.coordinateToPrice(b.y1)
    if (i0 === null || i1 === null || pa === null || pb === null) return
    saveBoxes((c) => [...c, { id: newId(), kind: 'box', t0: data.time[i0], t1: data.time[i1], p0: pa, p1: pb }])
  }

  function addTLine(b: { x0: number; y0: number; x1: number; y1: number }) {
    const main = mainRef.current
    setTool(null); setBoxSel(null)
    if (!main || Math.hypot(b.x1 - b.x0, b.y1 - b.y0) < 8) return
    const i0 = snapX(b.x0), i1 = snapX(b.x1)
    const pa = main.coordinateToPrice(b.y0), pb = main.coordinateToPrice(b.y1)
    if (i0 === null || i1 === null || pa === null || pb === null) return
    saveBoxes((c) => [...c, { id: newId(), kind: 'tline', t0: data.time[i0], t1: data.time[i1], p0: pa, p1: pb }])
  }

  function addHLine(y: number) {
    const p = mainRef.current?.coordinateToPrice(y)
    setTool(null); setBoxSel(null)
    if (p == null) return
    saveBoxes((c) => [...c, { id: newId(), kind: 'hline', t0: 0, t1: 0, p0: p, p1: p }])
  }

  useEffect(() => {
    if (!selecting) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setTool(null); setBoxSel(null) } }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [selecting])

  // finish a dragged box: zoom the time axis to the bars inside it and (when it started in the price pane) the price axis to its high/low
  function applyBox(b: { x0: number; y0: number; x1: number; y1: number }) {
    const chart = chartRef.current, main = mainRef.current
    setTool(null); setBoxSel(null)
    if (!chart || Math.abs(b.x1 - b.x0) < 12) return // a click, not a selection
    const ts = chart.timeScale()
    const a = ts.coordinateToLogical(Math.min(b.x0, b.x1)), z = ts.coordinateToLogical(Math.max(b.x0, b.x1))
    if (a === null || z === null || z - a < 3) return
    ts.setVisibleLogicalRange({ from: a, to: z })
    const priceH = chart.panes()[0]?.getHeight() ?? 0
    if (main && Math.abs(b.y1 - b.y0) > 12 && Math.max(b.y0, b.y1) <= priceH) {
      const p1 = main.coordinateToPrice(Math.min(b.y0, b.y1)), p2 = main.coordinateToPrice(Math.max(b.y0, b.y1))
      if (p1 !== null && p2 !== null && p1 > p2) chart.priceScale('right').setVisibleRange({ from: p2, to: p1 })
    }
  }
  const pt = (e: React.PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }

  return (
    <>
      <div ref={box} className="chart" />
      {selecting && (
        <div className="selectlayer" title="Drag a box over the bars to zoom into them"
          onPointerDown={(e) => { const p = pt(e); if (tool === 'hline') { addHLine(p.y); return } (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setBoxSel({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }) }}
          onPointerMove={(e) => { if (boxSel) { const p = pt(e); setBoxSel({ ...boxSel, x1: p.x, y1: p.y }) } }}
          onPointerUp={() => { if (!boxSel) setTool(null); else if (tool === 'draw') addBox(boxSel); else if (tool === 'tline') addTLine(boxSel); else applyBox(boxSel) }}>
          {!boxSel && <div className="selecthint">{tool === 'draw' ? 'Drag a box over the bars to mark them (it stays on the chart)' : tool === 'tline' ? 'Drag from the first point to the second to draw a trend line' : tool === 'hline' ? 'Click where you want the horizontal line' : 'Drag a box over the bars you want to zoom into'} · Esc to cancel</div>}
          {boxSel && tool === 'tline' && <svg className="selectsvg"><line x1={boxSel.x0} y1={boxSel.y0} x2={boxSel.x1} y2={boxSel.y1} /></svg>}
          {boxSel && tool !== 'tline' && <div className={`selectbox ${tool === 'draw' ? 'draw' : ''}`} style={{ left: Math.min(boxSel.x0, boxSel.x1), top: Math.min(boxSel.y0, boxSel.y1), width: Math.abs(boxSel.x1 - boxSel.x0), height: Math.abs(boxSel.y1 - boxSel.y0) }} />}
        </div>
      )}
      <div ref={drawLayer} className="drawlayer" />
      <div ref={clockRef} className="barclock" title="Time left in this candle" />
      <div ref={tools.ref} className="zoomctl" style={{ left: tools.pos.x, top: tools.pos.y }}>
        <div className="zoomgrip" {...tools.handle} title="Drag to move this toolbar">⠿</div>
        <button className={`zoomfold ${!toolsOpen && tool ? 'on' : ''}`} title={toolsOpen ? 'Collapse the drawing tools' : 'Show the drawing tools'} onClick={toggleTools}>{toolsOpen ? '▴' : '▾'}</button>
        {toolsOpen && <>
        <button className={tool === 'zoom' ? 'on' : ''} title="Zoom to a selected area: click, then drag a box over the bars" onClick={() => { setTool(tool === 'zoom' ? null : 'zoom'); setBoxSel(null) }}>⬚</button>
        <button className={tool === 'draw' ? 'on' : ''} title="Draw a box that stays on the chart: click, then drag over the bars" onClick={() => { setTool(tool === 'draw' ? null : 'draw'); setBoxSel(null) }}>▭</button>
        <button className={tool === 'hline' ? 'on' : ''} title="Horizontal line: click a price level on the chart" onClick={() => { setTool(tool === 'hline' ? null : 'hline'); setBoxSel(null) }}>─</button>
        <button className={tool === 'tline' ? 'on' : ''} title="Trend line: drag from one point to another (it is extended to the right)" onClick={() => { setTool(tool === 'tline' ? null : 'tline'); setBoxSel(null) }}>╱</button>
        <button title="Zoom in" onClick={() => zoom(0.7)}>+</button>
        <button title="Zoom out" onClick={() => zoom(1 / 0.7)}>−</button>
        <button title="Reset the view to the default window" onClick={() => resetRef.current()}>⟲</button>
        {drawings.length > 0 && <button title="Remove all drawings on this stock" onClick={() => saveBoxes(() => [])}>🗑</button>}
        </>}
      </div>
      <div ref={labelBox} className="pivlabels" />
      <div ref={tipRef} className="leveltip" />
      {showPanes && (['rsi', 'macd'] as const).map((w) => (w === 'rsi' ? indSet.showRsi : indSet.showMacd) && paneTop[w] !== undefined && (
        <IndLegend key={w} slot={w} top={paneTop[w]} mode={paneMode[w]} onMode={(m) => setPaneMode((o) => ({ ...o, [w]: m }))} ind={indSet} rsiNow={calc.rsi[calc.rsi.length - 1]}
          macdNow={{ m: calc.macd.line[calc.macd.line.length - 1], s: calc.macd.signal[calc.macd.signal.length - 1] }}
          onToggle={(x) => onInd(x === 'rsi' ? { showRsi: !indSet.showRsi } : { showMacd: !indSet.showMacd })} onOpen={setPop} extras={[]} onToggleExtra={() => {}} onRemoveExtra={() => {}} />
      ))}
      {pop && showPanes && (
        <IndPopover pop={pop} ind={indSet} top={64} onApply={onInd} onClose={() => setPop(null)}
          extra={pop.which.startsWith('x:') ? extraOuts.find((x) => x.ex.id === pop.which.slice(2)) && { def: extraOuts.find((x) => x.ex.id === pop.which.slice(2))!.def as IndDef, params: extraOuts.find((x) => x.ex.id === pop.which.slice(2))!.ex.params, out: extraOuts.find((x) => x.ex.id === pop.which.slice(2))!.out } : undefined}
          onApplyExtra={onExtras.setParams} onRemoveExtra={(id) => { setPop(null); onExtras.remove(id) }}
          rsiNow={calc.rsi[calc.rsi.length - 1]} macdNow={{ m: calc.macd.line[calc.macd.line.length - 1], s: calc.macd.signal[calc.macd.signal.length - 1], h: calc.macd.hist }} />
      )}
    </>
  )
}
