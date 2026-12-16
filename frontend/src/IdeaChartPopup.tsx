import { useEffect, useState, type MutableRefObject } from 'react'
import type { Candles, Idea } from './api'
import ChartPane from './ChartPane'
import type { Theme } from './theme'
import { useDrag } from './useDrag'
import { fmt, short } from './util'

const SIZE_KEY = 'ls-ideapop-size'
const startSize = (): { w: number; h: number } => {
  const max = { w: window.innerWidth * 0.98, h: window.innerHeight * 0.96 }
  const def = { w: Math.min(1150, window.innerWidth * 0.95), h: window.innerHeight * 0.88 }
  try {
    const v = { ...def, ...JSON.parse(localStorage.getItem(SIZE_KEY) ?? '{}') }
    return { w: Math.min(v.w, max.w), h: Math.min(v.h, max.h) }
  } catch { return def }
}

/** A look at an idea's chart, with its entry / stop / target drawn, before deciding to add it to a watchlist. */
export default function IdeaChartPopup({ idea, theme, marketOpen, cache, addLabel, busy, error, onAdd, onOpen, onClose }: {
  idea: Idea; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
  addLabel: string; busy: boolean; error?: string; onAdd: () => void; onOpen: () => void; onClose: () => void
}) {
  const [size] = useState(startSize)
  const { ref, pos, handle } = useDrag('ls-ideapop-pos', { x: Math.max(0, (window.innerWidth - size.w) / 2), y: Math.max(0, (window.innerHeight - size.h) / 2) })
  // remember the size after the corner is dragged
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => localStorage.setItem(SIZE_KEY, JSON.stringify({ w: el.offsetWidth, h: el.offsetHeight })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  return (
    <div className="modalback" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} className="modalbox" style={{ left: pos.x, top: pos.y, width: size.w, height: size.h }} role="dialog" aria-label={`${short(idea.symbol)} chart`}>
        <div className="modalhead" {...handle} title="Drag to move; resize from the bottom-right corner">
          <b>{short(idea.symbol)}</b><span className="muted">{idea.name}</span>
          <span className={`badge ${idea.action === 'BUY' ? 'buy' : idea.action === 'SELL' ? 'sell' : 'watch'}`}>{idea.action}</span>
          <span className="muted">Stop {fmt(idea.stop)} · Entry {fmt(idea.entry)} · Target {fmt(idea.target)}</span>
          <div className="grow" />
          {error && <span className="down">{error}</span>}
          {idea.in_watchlist
            ? <button className="idbtn open" onClick={onOpen}>✓ In watchlist · Open</button>
            : <button className="idbtn" disabled={busy} onClick={onAdd}>{busy ? 'Adding…' : addLabel}</button>}
          <button className="iconbtn sm" title="Close (Esc)" onClick={onClose}>×</button>
        </div>
        <div className="modalchart">
          <ChartPane key={idea.symbol} symbol={idea.symbol} levels={{ entry: idea.entry, stop: idea.stop, target: idea.target }}
            theme={theme} marketOpen={marketOpen} cache={cache} defaultInterval="1d" compact />
        </div>
      </div>
    </div>
  )
}
