import { useEffect, useRef, useState } from 'react'
import { short } from './util'

const ROW = 34 // px per stock

/**
 * A thumb-friendly stock picker, like a number spinner: swipe or scroll it up and the next stock slides to the middle and its
 * chart opens; down goes to the previous one. The rows above and below (and the small arrows) can be tapped too.
 */
export default function StockWheel({ symbols, value, onChange, compact = false, inRow = false }: { symbols: string[]; value: string; onChange: (s: string) => void; compact?: boolean; inRow?: boolean }) {
  const at = Math.max(0, symbols.indexOf(value))
  const [drag, setDrag] = useState(0)          // live finger offset while dragging (px)
  const start = useRef<{ y: number; moved: boolean } | null>(null)
  const wheelTimer = useRef(0)
  const wheelAcc = useRef(0)

  // the slot the wheel is "on" shifts with a drag so the rows keep sliding under the finger
  const go = (to: number) => { const i = Math.min(Math.max(to, 0), symbols.length - 1); if (i !== at) onChange(symbols[i]) }
  const settle = (dy: number) => { setDrag(0); go(at + Math.round(-dy / ROW)) }

  useEffect(() => () => window.clearTimeout(wheelTimer.current), [])
  if (symbols.length < 2) return null
  if (compact) { // a slim bar for the bottom edge of a window: ‹ previous  CURRENT  next ›  (click, or scroll the mouse wheel)
    const prev = symbols[at - 1], next = symbols[at + 1]
    return (
      <div className={`swbar${inRow ? ' inrow' : ''}`} role="spinbutton" aria-label="Switch stock" aria-valuetext={short(value)}
        onPointerDown={(e) => { start.current = { y: e.clientX, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => { // slide a finger left or right: one stock for each 34 px
          const s = start.current; if (!s) return
          const dx = e.clientX - s.y
          if (Math.abs(dx) >= 34) { s.moved = true; s.y = e.clientX; go(at + (dx < 0 ? 1 : -1)) }
        }}
        onPointerUp={() => { start.current = null }} onPointerCancel={() => { start.current = null }}
        onWheel={(e) => { wheelAcc.current += e.deltaY; window.clearTimeout(wheelTimer.current)
          if (Math.abs(wheelAcc.current) >= 40) { go(at + (wheelAcc.current > 0 ? 1 : -1)); wheelAcc.current = 0 }
          else wheelTimer.current = window.setTimeout(() => { wheelAcc.current = 0 }, 200) }}>
        <button type="button" className="swb" disabled={!prev} onClick={() => go(at - 1)} title="Previous stock">‹ <span>{prev ? short(prev) : ''}</span></button>
        <b key={value} className="swcur">{short(value)}</b>
        <button type="button" className="swb" disabled={!next} onClick={() => go(at + 1)} title="Next stock"><span>{next ? short(next) : ''}</span> ›</button>
      </div>
    )
  }
  const y = -(at - 1) * ROW + drag // the middle row is the current stock
  return (
    <div className="swheel" role="spinbutton" aria-label="Switch stock" aria-valuetext={short(value)}
      onPointerDown={(e) => { start.current = { y: e.clientY, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) }}
      onPointerMove={(e) => {
        if (!start.current) return
        const dy = e.clientY - start.current.y
        if (Math.abs(dy) > 4) start.current.moved = true
        // do not drag past the first / last stock
        setDrag(Math.min(Math.max(dy, -(symbols.length - 1 - at) * ROW), at * ROW))
      }}
      onPointerUp={(e) => { const s = start.current; start.current = null; if (!s) return
        if (s.moved) settle(e.clientY - s.y)
        else { // a tap: the row above or below the middle one
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), k = Math.floor((e.clientY - r.top) / ROW)
          setDrag(0); if (k === 0) go(at - 1); else if (k === 2) go(at + 1)
        } }}
      onPointerCancel={() => { start.current = null; setDrag(0) }}
      onWheel={(e) => { // a mouse wheel or trackpad: one stock for each notch
        wheelAcc.current += e.deltaY
        window.clearTimeout(wheelTimer.current)
        if (Math.abs(wheelAcc.current) >= 40) { go(at + (wheelAcc.current > 0 ? 1 : -1)); wheelAcc.current = 0 }
        else wheelTimer.current = window.setTimeout(() => { wheelAcc.current = 0 }, 200)
      }}>
      <button type="button" className="swarrow up" aria-label="Previous stock" disabled={at === 0} onClick={() => go(at - 1)}>▲</button>
      <div className="swwin">
        <div className={`swtrack ${drag ? 'dragging' : ''}`} style={{ transform: `translateY(${y}px)` }}>
          {symbols.map((s, i) => <div key={s} className={`swrow ${i === at ? 'cur' : Math.abs(i - at) === 1 ? 'near' : ''}`}>{short(s)}</div>)}
        </div>
      </div>
      <button type="button" className="swarrow down" aria-label="Next stock" disabled={at === symbols.length - 1} onClick={() => go(at + 1)}>▼</button>
    </div>
  )
}
