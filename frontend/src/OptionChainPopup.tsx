import { useBackClose } from './backNav'
import { useEffect, useRef, useState } from 'react'
import OptionChainPanel from './OptionChainPanel'
import { fmt, short } from './util'

const KEY = 'ls-optchain-popup'
const SIZE_KEY = 'ls-optchain-size'
interface Box { x: number; y: number }

/** Floating option chain over the chart: drag it by the title bar, resize from the corner, close with ×. */
export default function OptionChainPopup({ symbol, price, onClose, onSettings }: { symbol: string; price?: number; onClose: () => void; onSettings: () => void }) {
  const [pos, setPos] = useState<Box>(() => {
    try { return JSON.parse(localStorage.getItem(KEY) ?? '') as Box } catch { return { x: 40, y: 56 } }
  })
  useBackClose(true, onClose)
  const [min, setMin] = useState(false)
  const [max, setMax] = useState(false)
  // the size you gave it last time (the CSS max-width / max-height keep it inside a smaller window)
  const [size] = useState<{ width?: number; height?: number }>(() => {
    try { return JSON.parse(localStorage.getItem(SIZE_KEY) ?? '{}') } catch { return {} }
  })
  const root = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  const clamp = (x: number, y: number): Box => {
    const host = root.current?.offsetParent
    const w = root.current?.offsetWidth ?? 520
    const maxX = Math.max(0, (host?.clientWidth ?? 1200) - Math.min(w, 120))
    const maxY = Math.max(0, (host?.clientHeight ?? 700) - 40)
    return { x: Math.min(Math.max(-w + 120, x), maxX), y: Math.min(Math.max(0, y), maxY) }
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!drag.current) return
      const host = root.current?.offsetParent?.getBoundingClientRect()
      setPos(clamp(e.clientX - (host?.left ?? 0) - drag.current.dx, e.clientY - (host?.top ?? 0) - drag.current.dy))
    }
    const up = () => {
      if (!drag.current) return
      drag.current = null
      setPos((p) => { localStorage.setItem(KEY, JSON.stringify(p)); return p })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [])

  // keep it on screen when the window shrinks or the saved spot is off-screen
  useEffect(() => { setPos((p) => clamp(p.x, p.y)) }, [])

  // remember the size after the corner is dragged (not while collapsed to the title bar)
  useEffect(() => {
    const el = root.current
    if (!el || min) return
    const ro = new ResizeObserver(() => {
      // only a size set by dragging is inline on the element; a window-limited size is left as saved
      if (el.style.width && el.style.height) localStorage.setItem(SIZE_KEY, JSON.stringify({ width: parseInt(el.style.width), height: parseInt(el.style.height) }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [min])

  function startDrag(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return
    const r = root.current!.getBoundingClientRect()
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    e.preventDefault()
  }

  return (
    <div ref={root} className={`optpop ${min ? 'min' : ''} ${max ? 'max' : ''}`} style={{ left: pos.x, top: pos.y, ...size }}>
      <div className="optpop-head" onPointerDown={startDrag} onDoubleClick={() => setMin(!min)} title="Drag to move · double-click to collapse">
        <b>{short(symbol)} option chain</b>
        {price !== undefined && <span className="muted">spot {fmt(price)}</span>}
        <span className="grow" />
        <button className="iconbtn sm" title={min ? 'Expand' : 'Collapse'} onClick={() => setMin(!min)}>{min ? '▢' : '–'}</button>
        <button className="iconbtn sm winbtn" title={max ? 'Restore the size' : 'Maximise over the chart'} onClick={() => { setMax(!max); setMin(false) }}>{max ? '❐' : '☐'}</button>
        <button className="iconbtn sm" title="Close" onClick={onClose}>×</button>
      </div>
      <div className="optpop-body" hidden={min}>
        <OptionChainPanel symbol={symbol} onSettings={onSettings} variant="popup" />
      </div>
    </div>
  )
}
