import { useEffect, useState, type MutableRefObject, type ReactNode } from 'react'
import type { Candles } from './api'
import ChartPane from './ChartPane'
import type { Theme } from './theme'
import { useDrag } from './useDrag'
import { short } from './util'

// the window always opens sized to the browser (about 94% wide, 90% tall, centred), so it never needs adjusting
// the app is scaled up on big monitors (see App.css), so work in the scaled units
const scale = () => (window.innerWidth >= 3000 ? 1.7 : window.innerWidth >= 2300 ? 1.35 : window.innerWidth >= 1800 ? 1.15 : 1)
const fitSize = (): { w: number; h: number } => ({ w: Math.min(1500, window.innerWidth * 0.94) / scale(), h: (window.innerHeight * 0.9) / scale() })
const fitPos = (z: { w: number; h: number }) => ({ x: Math.max(0, (window.innerWidth / scale() - z.w) / 2), y: Math.max(0, (window.innerHeight / scale() - z.h) / 2) })

/** A movable, resizable chart window. `header` goes beside the stock name, `actions` to the right of it. */
export default function ChartPopup({ symbol, header, actions, levels, startClean, theme, marketOpen, cache, onClose }: {
  symbol: string; header?: ReactNode; actions?: ReactNode; levels?: { entry: number; stop?: number; target: number } | null
  startClean?: boolean; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>; onClose: () => void
}) {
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
          <b>{short(symbol)}</b>{header}
          <div className="grow" />
          {actions}
          <button className="iconbtn sm winbtn" title={mode === 'min' ? 'Restore' : 'Minimise to a title bar'} onClick={() => setMode(mode === 'min' ? 'normal' : 'min')}>{mode === 'min' ? '❐' : '–'}</button>
          <button className="iconbtn sm winbtn" title={mode === 'max' ? 'Restore the size' : 'Maximise to the full screen'} onClick={() => setMode(mode === 'max' ? 'normal' : 'max')}>{mode === 'max' ? '❐' : '☐'}</button>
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
