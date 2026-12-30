import { access } from './auth'
import Icon from './Icon'
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { api, type Candles, type ChartEvents, type PivotType, type Quote } from './api'
import IndicatorPicker from './IndicatorPicker'
import { loadInd, saveInd, type IndSettings } from './indicatorCalc'
import { byId, defaultParams, loadExtras, MAX_PANES, saveExtras, type ExtraInd, type Params } from './indicatorLib'
import { oiLevels, oiSummary, type OiLevel } from './oiLevels'
import { RANGES, type Range } from './ranges'
import StockChart, { type Overlays } from './StockChart'
import WhoTradedPopup from './WhoTradedPopup'
import { chartColors, type Theme } from './theme'
import { exchangeOf, fmt, offNse, short } from './util'
import { avgRatio, fmtVol } from './volume'

export const INTERVALS = ['1m', '5m', '15m', '1h', '2h', '4h', '1d', '1wk']
export const INTERVAL_LABEL: Record<string, string> = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '2h': '2H', '4h': '4H', '1d': '1D', '1wk': '1W' }

const PIVOTS: { id: PivotType | 'off'; label: string }[] = [
  { id: 'off', label: 'Pivots: off' },
  { id: 'classic', label: 'Pivots: Classic' },
  { id: 'fibonacci', label: 'Pivots: Fibonacci' },
  { id: 'camarilla', label: 'Pivots: Camarilla' },
  { id: 'cpr', label: 'Pivots: CPR' },
]

/** What "Save layout" remembers: the chart's own settings (not the stock, not the drawings, which are saved per stock). */
interface Layout {
  interval: string; chartType: 'candles' | 'line'; pivotType: PivotType | 'off'; pivotRates: boolean; showLevels: boolean
  overlays: Overlays; ind: IndSettings; extras: ExtraInd[]
}
function loadLayout(key: string): Layout | null {
  try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null }
}

interface Props {
  symbol: string
  quote?: Quote
  levels?: { entry: number; stop?: number; target: number } | null
  theme: Theme
  marketOpen: boolean
  cache: MutableRefObject<Map<string, Candles>>
  defaultInterval: string
  startClean?: boolean // open with only the Clean chart filters; nothing changed here is remembered
  line?: boolean // open as a line chart instead of candles
  compact?: boolean // split view: indicator controls tuck behind a "Tools" button
  warm?: boolean // pre-load the other timeframes in the background
  onClose?: () => void
  onHelp?: (topic: string) => void // open the guide at a topic
  switcher?: ReactNode // the next-stock control, shown at the right end of the period row (phones)
}

/** One chart with its own timeframe, indicator switches and candle loading. */
export default function ChartPane({ symbol, quote, levels, theme, marketOpen, cache, defaultInterval, compact, warm, onClose, startClean, line, onHelp, switcher }: Props) {
  const layoutKey = compact ? 'ls-layout-2' : 'ls-layout' // the split chart keeps its own layout
  const [L] = useState(() => (startClean ? null : loadLayout(layoutKey)))
  const [saved, setSaved] = useState(false)
  // a main chart opens on daily candles over the last 6 months (the 1D and 6M buttons lit), whatever was saved; the second split chart (15m) keeps its own timeframe
  const opensOn6M = defaultInterval === '1d'
  const [interval, setIntervalSel] = useState(opensOn6M ? '1d' : L?.interval ?? defaultInterval)
  const [chartType, setChartType] = useState<'candles' | 'line'>(L?.chartType ?? (line ? 'line' : 'candles'))
  const [pivotType, setPivotType] = useState<PivotType | 'off'>(L?.pivotType ?? (startClean ? 'off' : 'fibonacci'))
  const [pivotRates, setPivotRates] = useState(L?.pivotRates ?? false)
  const [showLevels, setShowLevels] = useState(L?.showLevels ?? !startClean)
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [picker, setPicker] = useState(false)
  // ▴/▾ collapses the whole control bar to just the timeframes, giving the chart more room
  // the controls start minimised on every chart; open them with the arrow. A main chart remembers your choice, a popup chart always starts minimised
  // on a phone the controls are always one slim row of icons (the chart needs the room)
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 760px)').matches)
  useEffect(() => { const m = window.matchMedia('(max-width: 760px)'); const f = () => setPhone(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  const [barOpen, setBarOpen] = useState(() => !startClean && localStorage.getItem('ls-bar-open2') === '1')
  const toggleBar = () => setBarOpen((o) => { if (!startClean) localStorage.setItem('ls-bar-open2', o ? '0' : '1'); return !o })
  const [extras, setExtrasState] = useState<ExtraInd[]>(() => (startClean ? loadExtras().map((x) => ({ ...x, shown: false })) : L?.extras ?? loadExtras()))
  const setExtras = (fn: (cur: ExtraInd[]) => ExtraInd[]) => setExtrasState((cur) => { const n = fn(cur); if (!startClean) saveExtras(n); return n })
  const onExtras = {
    toggle: (id: string) => setExtras((c) => c.map((x) => (x.id === id ? { ...x, shown: !x.shown } : x))),
    setParams: (id: string, p: Params) => setExtras((c) => c.map((x) => (x.id === id ? { ...x, params: p } : x))),
    remove: (id: string) => setExtras((c) => c.filter((x) => x.id !== id)),
  }
  // returns an error message (shown under the row) or null when added
  const addExtra = (id: string): string | null => {
    const def = byId(id)
    if (!def || extras.some((x) => x.id === id)) return null
    if (def.kind === 'pane' && extras.filter((x) => byId(x.id)?.kind === 'pane').length >= MAX_PANES)
      return `You can have ${MAX_PANES} panel indicators at once. Remove one first.`
    setExtras((c) => [...c, { id, shown: true, params: defaultParams(def) }])
    return null
  }
  const [ind, setIndState] = useState<IndSettings>(() => (startClean ? { ...loadInd(), showRsi: false, showMacd: false } : L?.ind ? { ...loadInd(), ...L.ind } : loadInd()))
  const setInd = (p: Partial<IndSettings>) => setIndState((cur) => { const n = { ...cur, ...p }; if (!startClean) saveInd(n); return n })
  const [overlays, setOverlays] = useState<Overlays>(() => ({ sma20: !startClean, sma50: !startClean, sma200: false, bb: false, trend: true, zigzag: true, range: false, bigVolume: true, bigVolumeTimes: Number(localStorage.getItem('ls-vol-times')) || 2.5, zigzagMult: Number(localStorage.getItem('ls-zz-mult')) || 2.5, ...L?.overlays }))
  const [data, setData] = useState<Candles | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  // option-writer support / resistance (from the nearest expiry's open interest), drawn as lines while the switch is on
  const [oi, setOi] = useState<OiLevel[]>([])
  const [oiErr, setOiErr] = useState('')
  useEffect(() => {
    setOi([]); setOiErr('')
    if (!overlays.oiLevels || !symbol) return
    let off = false
    const load = () => api.optionExpiries(symbol)
      .then((e) => api.optionChain(symbol, e[0]))
      .then((d) => { const s = oiSummary(d); if (!off) { const next = s ? oiLevels(s) : []; setOi((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next)); setOiErr(s ? '' : 'Not enough option data') } })
      .catch((e) => { if (!off) setOiErr((e as Error).message) })
    load()
    const t = window.setInterval(load, 60000)
    return () => { off = true; window.clearInterval(t) }
  }, [symbol, overlays.oiLevels])
  // a chart opened without a price feed from its parent (the popups) fetches its own live price, so its last candle moves and new candles start on time
  const [ownQuote, setOwnQuote] = useState<Quote | undefined>()
  useEffect(() => {
    setOwnQuote(undefined)
    if (quote !== undefined || !symbol) return
    let off = false
    const load = () => api.quotes([symbol]).then((r) => { if (!off) setOwnQuote(r.quotes[0]) }).catch(() => {})
    load()
    const t = window.setInterval(load, 1000)
    return () => { off = true; window.clearInterval(t) }
  }, [symbol, quote === undefined]) // eslint-disable-line react-hooks/exhaustive-deps
  const liveQuote = quote ?? ownQuote
  const redrawn = useRef(0) // when the chart was last redrawn from loaded data

  // the period button chosen under the chart (id changes on every click, so clicking it again resets the view)
  const [range, setRange] = useState<(Range & { id: number }) | null>(() => (opensOn6M ? { ...RANGES.find((x) => x.label === '6M')!, id: 1 } : null))
  const pickRange = (r: Range) => { setIntervalSel(r.interval); setRange({ ...r, id: Date.now() }) }

  // Switching shows the last copy instantly (if any) and refreshes behind it; with nothing cached the old chart is
  // cleared so a slow load is never mistaken for "not updating".
  useEffect(() => {
    if (!symbol) { setData(null); return }
    const key = `${symbol}|${interval}`
    const cached = cache.current.get(key) ?? null
    setData(cached); redrawn.current = Date.now(); setErr(''); setLoading(!cached)
    let cancelled = false
    const load = () => {
      api.candles(symbol, interval)
        .then((d) => {
          cache.current.set(key, d)
          if (cancelled) return
          setErr('')
          // The chart is redrawn from scratch whenever its data changes, which made it flicker and jump on a fast 1 minute chart.
          // The live price already moves the last candle every 2 seconds, so redraw only for a new candle or every 20 seconds.
          setData((cur) => {
            const same = cur && cur.symbol === d.symbol && cur.interval === d.interval && cur.time.length === d.time.length
            if (same && Date.now() - redrawn.current < 20000) return cur
            redrawn.current = Date.now()
            return d
          })
        })
        .catch((e) => { if (!cancelled) setErr(e.message) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }
    load()
    const timers = warm
      ? INTERVALS.filter((i) => i !== interval && !cache.current.has(`${symbol}|${i}`)).map((i, n) =>
          window.setTimeout(() => {
            api.candles(symbol, i).then((d) => cache.current.set(`${symbol}|${i}`, d)).catch(() => {})
          }, 4000 + n * 3000))
      : []
    const intraday = interval !== '1d' && interval !== '1wk'
    const t = window.setInterval(load, intraday && (marketOpen || offNse(symbol)) ? 5000 : 300000)
    return () => { cancelled = true; window.clearInterval(t); timers.forEach(window.clearTimeout) }
  }, [symbol, interval, marketOpen, cache, warm])

  // Clears every filter for good (not a hide/show mode): add back only the ones you want, one after the other
  const isClean = !overlays.sma20 && !overlays.sma50 && !overlays.sma100 && !overlays.sma200 && !overlays.bb && pivotType === 'off' && !showLevels
    && !ind.showRsi && !ind.showMacd && !extras.some((x) => x.shown)
  function cleanChart() {
    setOverlays((o) => ({ ...o, sma20: false, sma50: false, sma100: false, sma200: false, bb: false, range: false }))
    setPivotType('off'); setPivotRates(false); setShowLevels(false)
    setInd({ showRsi: false, showMacd: false })
    setExtras((cur) => cur.map((x) => ({ ...x, shown: false })))
  }

  function saveLayout() {
    const l: Layout = { interval, chartType, pivotType, pivotRates, showLevels, overlays, ind, extras }
    localStorage.setItem(layoutKey, JSON.stringify(l))
    saveInd(ind); saveExtras(extras)
    setSaved(true); window.setTimeout(() => setSaved(false), 2000)
  }

  // your recorded buys of this stock: drawn as a line (and arrows) on the chart
  const [buys, setBuys] = useState<{ qty: number; price: number; bought_on: string }[]>([])
  useEffect(() => {
    let off = false
    setBuys([])
    if (symbol) api.portfolio(symbol).then((r) => { if (!off) setBuys(r) }).catch(() => {})
    return () => { off = true }
  }, [symbol])
  // dividend ex-dates and result dates, marked on the chart
  const [events, setEvents] = useState<ChartEvents | null>(null)
  useEffect(() => {
    let off = false
    setEvents(null)
    if (symbol) api.chartEvents(symbol).then((r) => { if (!off) setEvents(r) }).catch(() => {})
    return () => { off = true }
  }, [symbol])
  const [hover, setHover] = useState<number | null>(null)
  const [who, setWho] = useState<{ date: string; ratio: number } | null>(null) // a big-volume tag was clicked: who traded that day
  useEffect(() => { setWho(null) }, [symbol])
  const canWho = (symbol.endsWith('.NS') || symbol.endsWith('.BO')) && interval === '1d' // NSE publishes (a BSE share is looked up through its NSE listing) the deals per stock and day; an intraday or weekly bar has no single day
  const last = data && data.time.length ? data.time.length - 1 : -1
  // the bar shown in the legend: the one under the crosshair, else the latest
  const bi = data && hover !== null && hover >= 0 && hover <= last ? hover : last
  const ohlcCls = bi >= 0 ? (data!.close[bi] >= data!.open[bi] ? 'up' : 'down') : ''
  const prevClose = data && bi > 0 ? data.close[bi - 1] : data && bi === 0 ? data.open[0] : 0
  const chg = data && bi >= 0 ? data.close[bi] - prevClose : 0
  const chgPct = prevClose ? (chg / prevClose) * 100 : 0
  const activeCount = [overlays.trend, overlays.zigzag, !!overlays.range, overlays.sma20, overlays.sma50, overlays.sma100, overlays.sma200, overlays.bb, ind.showRsi, ind.showMacd, showLevels, pivotType !== 'off'].filter(Boolean).length
  // the Indicators menu closes when you click anywhere else
  useEffect(() => {
    if (!menu) return
    const away = (e: PointerEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [menu])

  return (
    <div className="fillcol pane">
      <div className="toolbar">
        {!phone && <button className="arrowbtn" title={barOpen ? 'Minimise the chart controls (more room for the chart)' : 'Show the chart controls: timeframes, Candles / Line, Indicators, ƒx, Clean and Save'} onClick={toggleBar}>{barOpen ? '▴' : '▾'}</button>}
        {onClose && <button className="iconbtn sm" title="Close this chart" onClick={onClose}>×</button>}
        {!barOpen && !phone && <span className="muted barsummary" title="Open the controls with the arrow to change these">{INTERVAL_LABEL[interval]} · {chartType === 'line' ? 'Line' : 'Candles'}</span>}
        {(barOpen || phone) && (
          <>
            {phone ? (
              <select className="tfsel" value={interval} title="Timeframe" onChange={(e) => { setIntervalSel(e.target.value as typeof interval); setRange(null) }}>
                {INTERVALS.map((i) => <option key={i} value={i}>{INTERVAL_LABEL[i]}</option>)}
              </select>
            ) : (
            <div className="seg">
              {INTERVALS.map((i) => <button key={i} className={i === interval ? 'on' : ''} onClick={() => { setIntervalSel(i); setRange(null) }}>{INTERVAL_LABEL[i]}</button>)}
            </div>
            )}
            {phone ? (
              <div className="seg"><button className="on" title={chartType === 'line' ? 'Line chart: tap for candles' : 'Candles: tap for a line chart'} onClick={() => setChartType(chartType === 'line' ? 'candles' : 'line')}><Icon name={chartType === 'line' ? 'linechart' : 'candles'} size={17} /></button></div>
            ) : (
            <div className="seg">
              <button className={chartType === 'candles' ? 'on' : ''} onClick={() => setChartType('candles')}>Candles</button>
              <button className={chartType === 'line' ? 'on' : ''} onClick={() => setChartType('line')}>Line</button>
            </div>
            )}
            <div className="menuwrap" ref={menuRef}>
              <div className="seg"><button className={menu ? 'on' : ''} onClick={() => setMenu(!menu)} title="Choose what is drawn on the chart">{phone ? <><Icon name="indicators" size={17} />{activeCount ? <sup className="cnt">{activeCount}</sup> : null}</> : <>Indicators{activeCount ? ` (${activeCount})` : ''} ▾</>}</button></div>
              {menu && (
                <div className="indmenu">
                  <div className="grp"><b>Lines</b>
                    {(['trend', 'zigzag', 'range', 'bigVolume', 'events', 'oiLevels'] as const).map((k) => (
                      <label key={k} title={k === 'events' ? 'Circles along the bottom: D dividend ex-dates, R result dates, S splits, past and coming. Point at one for the details' : k === 'oiLevels' ? 'Support and resistance from option open interest: the strike with the most Put OI below the price (support) and Call OI above it (resistance), plus the OI-weighted average of the top three on each side' : k === 'bigVolume' ? 'Thick bars where volume is far above its 20-bar average (set the level below)' : k === 'range' ? "Horizontal lines at the highest high and lowest low of the last 30 visible candles' peaks and troughs" : k === 'zigzag' ? 'Swing highs and lows labelled HH / HL (higher) and LH / LL (lower)' : 'Trend line and channel through the visible bars'}>
                        <input type="checkbox" checked={k === 'bigVolume' || k === 'events' ? overlays[k] !== false : !!overlays[k]} onChange={() => setOverlays({ ...overlays, [k]: k === 'bigVolume' || k === 'events' ? overlays[k] === false : !overlays[k] })} />{k === 'events' ? 'Dividends and results' : k === 'trend' ? 'Trend channel' : k === 'zigzag' ? 'ZigZag (HH/HL/LH/LL)' : k === 'range' ? 'Range high / low' : k === 'oiLevels' ? 'OI support / resistance' : 'Big volume days'}
                      </label>
                    ))}
                    {overlays.oiLevels && oiErr && <div className="muted nm">OI levels: {oiErr}</div>}
                    {overlays.bigVolume !== false && (
                      <select className="zzsens" value={overlays.bigVolumeTimes ?? 2.5} title="Big volume level: how many times the 20-bar average a bar must trade to be highlighted"
                        onChange={(e) => { localStorage.setItem('ls-vol-times', e.target.value); setOverlays({ ...overlays, bigVolumeTimes: Number(e.target.value) }) }}>
                        {[1.5, 2, 2.5, 3, 4, 5].map((x) => <option key={x} value={x}>Big volume: {x}× average or more</option>)}
                      </select>
                    )}
                    {overlays.zigzag && (
                      <select className="zzsens" value={overlays.zigzagMult ?? 2.5} title="ZigZag sensitivity: how big a reversal must be to count as a swing"
                        onChange={(e) => { localStorage.setItem('ls-zz-mult', e.target.value); setOverlays({ ...overlays, zigzagMult: Number(e.target.value) }) }}>
                        <option value={1.2}>ZigZag: very fine</option>
                        <option value={1.8}>ZigZag: fine</option>
                        <option value={2.5}>ZigZag: normal</option>
                        <option value={4}>ZigZag: coarse</option>
                        <option value={6}>ZigZag: very coarse</option>
                      </select>
                    )}
                  </div>
                  <div className="grp"><b>Moving averages</b>
                    <select className="zzsens" value={overlays.maType ?? 'sma'} title="Simple (SMA) weighs every day equally; exponential (EMA) reacts faster to recent prices. The colours stay the same."
                      onChange={(e) => setOverlays({ ...overlays, maType: e.target.value as 'sma' | 'ema' })}>
                      <option value="sma">SMA (simple)</option>
                      <option value="ema">EMA (exponential)</option>
                    </select>
                    {([20, 50, 100, 200] as const).map((n) => (
                      <label key={n}><input type="checkbox" checked={!!overlays[`sma${n}`]} onChange={() => setOverlays({ ...overlays, [`sma${n}`]: !overlays[`sma${n}`] })} />
                        <i className="maswatch" style={{ background: chartColors(theme)[`sma${n}`] }} />{(overlays.maType ?? 'sma').toUpperCase()} {n}</label>
                    ))}
                    <label><input type="checkbox" checked={!!overlays.bb} onChange={() => setOverlays({ ...overlays, bb: !overlays.bb })} />Bollinger bands</label>
                  </div>
                  <div className="grp"><b>Panels</b>
                    <label><input type="checkbox" checked={ind.showRsi} onChange={() => setInd({ showRsi: !ind.showRsi })} />RSI</label>
                    <label><input type="checkbox" checked={ind.showMacd} onChange={() => setInd({ showMacd: !ind.showMacd })} />MACD</label>
                    {!access.edu && <label title="Swing entry / stop / target"><input type="checkbox" checked={showLevels} onChange={() => setShowLevels(!showLevels)} />Trade levels</label>}
                  </div>
                  <div className="grp"><b>Pivots</b>
                    <select value={pivotType} onChange={(e) => setPivotType(e.target.value as PivotType | 'off')}>
                      {PIVOTS.map((p) => <option key={p.id} value={p.id}>{p.label.replace('Pivots: ', '')}</option>)}
                    </select>
                    {pivotType !== 'off' && <label title="Show the price of the current pivot levels on the right of each line"><input type="checkbox" checked={pivotRates} onChange={() => setPivotRates(!pivotRates)} />Pivot rates</label>}
                  </div>
                </div>
              )}
            </div>
            <div className="seg">
              <button className={picker ? 'on' : ''} onClick={() => setPicker(!picker)} title="Search and add more indicators (Supertrend, VWAP, Stochastic, ADX ...)">ƒx{extras.length ? (phone ? <sup className="cnt">{extras.length}</sup> : ` (${extras.length})`) : ''}</button>
            </div>
            <div className="seg">
              <button className={isClean ? 'on' : ''} onClick={cleanChart} title="Selecting it clears every indicator, pivot and level (only price, volume, trend line, ZigZag and range stay). It lights up while the chart is clean and goes off by itself as soon as you add one back.">{phone ? <Icon name="eraser" size={17} /> : 'Clean'}</button>
              <button className={saved ? 'on' : ''} onClick={saveLayout} title="Save your indicator setup (chart type, averages, pivots, ZigZag, range, RSI/MACD and extra indicators) so charts open like this next time. The timeframe is not saved: charts always open on 1D and 6M.">{phone ? <Icon name={saved ? 'plus' : 'save'} size={17} /> : saved ? '✓ Saved' : 'Save'}</button>
            </div>
            {onHelp && !phone && <div className="seg"><button onClick={() => onHelp('5-indicators-menu')} title="Open the guide: what every chart button and line means">?</button></div>}
          </>
        )}
      </div>
      {err && <div className="banner">{err}</div>}
      <div className="chartwrap">
        <div className="ohlc">
          <b className="ohsym">{short(symbol)}</b><span className="ohsep"> · </span>{INTERVAL_LABEL[interval]} · {exchangeOf(symbol)}
          {last >= 0 && data && hover !== null && hover >= 0 && hover <= last && (
            <span className={ohlcCls}> &nbsp;O {fmt(data.open[bi])} &nbsp;H {fmt(data.high[bi])} &nbsp;L {fmt(data.low[bi])} &nbsp;C {fmt(data.close[bi])} &nbsp;{chg >= 0 ? '+' : ''}{fmt(chg)} ({chg >= 0 ? '+' : ''}{chgPct.toFixed(2)}%) &nbsp;Vol {fmtVol(data.volume[bi])}{avgRatio(data.volume, bi) !== null && ` (${avgRatio(data.volume, bi)!.toFixed(1)}× avg)`}</span>
          )}
          {!compact && pivotType !== 'off' && data?.pivots && (
            <span className="muted"> &nbsp;· Pivots {PIVOTS.find((p) => p.id === pivotType)?.label.replace('Pivots: ', '')} (from {data.pivots.based_on})</span>
          )}
        </div>
        {picker && <IndicatorPicker active={new Set(extras.map((x) => x.id))} onAdd={addExtra} onRemove={onExtras.remove} onClose={() => setPicker(false)} />}
        {loading && !data && <div className="loadmid">Loading {INTERVAL_LABEL[interval]} chart…</div>}
        {data && (
          <StockChart data={data} range={range} oi={oi} chartType={chartType} overlays={overlays} pivotType={pivotType}
            pivotRates={pivotRates} showPanes buys={buys} events={events} ind={ind} onInd={setInd} onHover={setHover} onSpike={canWho ? setWho : undefined} extras={extras} onExtras={onExtras} live={liveQuote} levels={showLevels ? levels : null} theme={theme} />
        )}
      </div>
      <div className="rangebar" role="group" aria-label="Chart period">
        {RANGES.map((r) => (
          <button key={r.label} type="button" className={range?.label === r.label ? 'on' : ''} aria-pressed={range?.label === r.label} title={r.title} onClick={() => pickRange(r)}>{r.label}</button>
        ))}
        {switcher}
      </div>
      {who && <WhoTradedPopup symbol={symbol} date={who.date} ratio={who.ratio} onClose={() => setWho(null)} />}
    </div>
  )
}
