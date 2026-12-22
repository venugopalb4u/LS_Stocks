import { useEffect, useState, type MutableRefObject, type ReactNode } from 'react'
import type { Candles } from './api'
import ChartPane from './ChartPane'
import type { Theme } from './theme'
import { useDrag } from './useDrag'
import { short } from './util'

const SIZE_KEY = 'ls-ideapop-size'
const startSize = (): { w: number; h: number } => {
  const max = { w: window.innerWidth * 0.98, h: window.innerHeight * 0.96 }
  const def = { w: Math.min(1150, window.innerWidth * 0.95), h: window.innerHeight * 0.88 }
  try {
    const v = { ...def, ...JSON.parse(localStorage.getItem(SIZE_KEY) ?? '{}') }
    return { w: Math.min(v.w, max.w), h: Math.min(v.h, max.h) }
  } catch { return def }
}

/** A movable, resizable chart window. `header` goes beside the stock name, `actions` to the right of it. */
export default function ChartPopup({ symbol, header, actions, levels, startClean, theme, marketOpen, cache, onClose }: {
  symbol: string; header?: ReactNode; actions?: ReactNode; levels?: { entry: number; stop?: number; target: number } | null
  startClean?: boolean; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>; onClose: () => void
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
      <div ref={ref} className="modalbox chartpop" style={{ left: pos.x, top: pos.y, width: size.w, height: size.h }} role="dialog" aria-label={`${short(symbol)} chart`}>
        <div className="modalhead" {...handle} title="Drag to move; resize from the bottom-right corner">
          <b>{short(symbol)}</b>{header}
          <div className="grow" />
          {actions}
          <button className="iconbtn sm" title="Close (Esc)" onClick={onClose}>×</button>
        </div>
        <div className="modalchart">
          <ChartPane key={symbol} symbol={symbol} levels={levels} startClean={startClean}
            theme={theme} marketOpen={marketOpen} cache={cache} defaultInterval="1d" compact />
        </div>
      </div>
    </div>
  )
}
