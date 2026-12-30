import { useBackClose } from './backNav'
import { useEffect, useState, type MutableRefObject, type ReactNode } from 'react'
import { api, type Candles } from './api'
import { mine } from './auth'
import StockWheel from './StockWheel'
import { pushRecent } from './recent'
import ChartPane from './ChartPane'
import PriceAlertButton from './PriceAlertButton'
import StockListMenu from './StockListMenu'
import AnalyseButton from './AnalyseButton'
import CompanyButton from './CompanyButton'
import type { Theme } from './theme'
import { useDrag } from './useDrag'
import { hasCompany, offNse, short } from './util'

// the window always opens sized to the browser (about 94% wide, 90% tall, centred), so it never needs adjusting
// the app is scaled up on big monitors (see App.css), so work in the scaled units
const scale = () => (window.innerWidth >= 3000 ? 1.7 : window.innerWidth >= 2300 ? 1.35 : window.innerWidth >= 1800 ? 1.15 : 1)
const fitSize = (): { w: number; h: number } => ({ w: Math.min(1500, window.innerWidth * 0.94) / scale(), h: (window.innerHeight * 0.9) / scale() })
const fitPos = (z: { w: number; h: number }) => ({ x: Math.max(0, (window.innerWidth / scale() - z.w) / 2), y: Math.max(0, (window.innerHeight / scale() - z.h) / 2) })

/** A movable, resizable chart window. `header` goes beside the stock name, `actions` to the right of it. */
/** Every stock in your lists (both markets), favourites first, for the switcher in the title bar. */
function useChoices(current: string) {
  const [all, setAll] = useState<{ symbol: string; name: string }[]>([])
  useEffect(() => {
    let off = false
    Promise.all((['in', 'us'] as const).map((m) => Promise.all([api.lists(m).catch(() => []), api.watchlist(m).catch(() => [])])))
      .then((parts) => {
        const names = new Map<string, string>(), order: string[] = []
        for (const [lists, items] of parts) {
          for (const i of items) names.set(i.symbol, i.name)
          for (const l of lists) for (const sy of l.symbols) if (!order.includes(sy)) order.push(sy)
          for (const i of items) if (!order.includes(i.symbol)) order.push(i.symbol)
        }
        if (!off) setAll(order.map((symbol) => ({ symbol, name: names.get(symbol) ?? '' })))
      })
    return () => { off = true }
  }, [])
  let favs: string[] = []
  try { favs = JSON.parse(localStorage.getItem(mine('ls-favs')) ?? '[]') } catch { /* none */ }
  const fav = all.filter((x) => favs.includes(x.symbol)), rest = all.filter((x) => !favs.includes(x.symbol))
  return { fav, rest, known: all.some((x) => x.symbol === current) }
}

export default function ChartPopup({ symbol: first, header, actions, levels, startClean, theme, marketOpen, cache, onClose }: {
  symbol: string; header?: ReactNode; actions?: ReactNode; levels?: { entry: number; stop?: number; target: number } | null
  startClean?: boolean; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>; onClose: () => void
}) {
  useBackClose(true, onClose) // the phone's Back button closes this window
  // the stock shown can be switched from the title bar; what the caller passed (levels, header, buttons) belongs to the first one only
  const [symbol, setSymbol] = useState(first)
  useEffect(() => setSymbol(first), [first])
  const same = symbol === first
  useEffect(() => { pushRecent(symbol) }, [symbol]) // remembered for the Home page's Recently viewed
  const { fav, rest, known } = useChoices(symbol)
  const [size, setSize] = useState(fitSize)
  const { ref, setPos, handle, pos } = useDrag('ls-ideapop-pos', fitPos(size))
  // start centred whatever was saved earlier, and refit when the browser window changes size
  useEffect(() => {
    localStorage.removeItem('ls-ideapop-pos'); localStorage.removeItem('ls-ideapop-size')
    const refit = () => { const z = fitSize(); setSize(z); setPos(fitPos(z)) }
    refit()
    window.addEventListener('resize', refit)
    return () => window.removeEventListener('resize', refit)
  }, [setPos])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  // extra: fill the whole screen, or shrink to just its title bar at the bottom corner (the chart stays loaded)
  const [mode, setMode] = useState<'normal' | 'max' | 'min'>('normal')
  const k = scale(), vw = window.innerWidth / k, vh = window.innerHeight / k
  const boxStyle = mode === 'max' ? { left: 0, top: 0, width: vw, height: vh }
    : mode === 'min' ? { left: Math.max(0, vw - 480), top: 'auto' as const, bottom: 8, width: 460, height: 'auto' as const }
    : { left: pos.x, top: pos.y, width: size.w, height: size.h }

  return (
    <div className={`modalback${mode === 'min' ? ' passthru' : ''}`} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} className={`modalbox chartpop ${mode}`} style={boxStyle} role="dialog" aria-label={`${short(symbol)} chart`}>
        <div className="modalhead" {...handle} title="Drag to move; resize from the bottom-right corner">
          <b>{short(symbol)}</b>
          {(fav.length + rest.length > 0) && (
            <select className="popswitch" value={symbol} title="Switch to another stock from your favourites and watchlists" onChange={(e) => setSymbol(e.target.value)}>
              {!known && <option value={symbol}>{short(symbol)}</option>}
              {fav.length > 0 && <optgroup label="Favourites">{fav.map((x) => <option key={x.symbol} value={x.symbol}>{short(x.symbol)}{x.name ? ` · ${x.name}` : ''}</option>)}</optgroup>}
              {rest.length > 0 && <optgroup label="Watchlist">{rest.map((x) => <option key={x.symbol} value={x.symbol}>{short(x.symbol)}{x.name ? ` · ${x.name}` : ''}</option>)}</optgroup>}
            </select>
          )}
          {same && header}
          <div className="grow" />
          {!offNse(symbol) && !symbol.startsWith('^') && <AnalyseButton symbol={symbol} className="idbtn" />}
          {hasCompany(symbol) && <CompanyButton symbol={symbol} className="idbtn" />}
          <StockListMenu symbol={symbol} />
          <PriceAlertButton symbol={symbol} className="iconbtn sm" />
          {same && actions}
          <button className="iconbtn sm winbtn" title={mode === 'min' ? 'Restore' : 'Minimise to a title bar'} onClick={() => setMode(mode === 'min' ? 'normal' : 'min')}>{mode === 'min' ? '❐' : '–'}</button>
          <button className="iconbtn sm winbtn" title={mode === 'max' ? 'Restore the size' : 'Maximise to the full screen'} onClick={() => setMode(mode === 'max' ? 'normal' : 'max')}>{mode === 'max' ? '❐' : '☐'}</button>
          <button className="iconbtn sm" title="Close (Esc)" onClick={onClose}>×</button>
        </div>
        <div className="modalchart">
          <ChartPane key={symbol} symbol={symbol} levels={same ? levels : null} startClean={startClean}
            theme={theme} marketOpen={marketOpen} cache={cache} defaultInterval="1d" compact
            switcher={<StockWheel compact inRow symbols={[...fav, ...rest].map((x) => x.symbol)} value={symbol} onChange={setSymbol} />} />
        </div>
      </div>
    </div>
  )
}
