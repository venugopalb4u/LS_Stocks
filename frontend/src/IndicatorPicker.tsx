import { useBackClose } from './backNav'
import { useEffect, useMemo, useRef, useState } from 'react'
import { LIBRARY, MAX_PANES } from './indicatorLib'
import { useDrag } from './useDrag'

const TONE: Record<string, string> = { Trend: 'cat-trend', Momentum: 'cat-mom', Volatility: 'cat-vol', Volume: 'cat-volu' }

/** Searchable list of the 10 extra indicators; Add / Remove with inline errors. */
export default function IndicatorPicker({ active, onAdd, onRemove, onClose }: {
  active: Set<string>; onAdd: (id: string) => string | null; onRemove: (id: string) => void; onClose: () => void
}) {
  useBackClose(true, onClose)
  const [q, setQ] = useState('')
  const [tip, setTip] = useState(false)
  const [err, setErr] = useState<{ id: string; text: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const { ref, pos, handle } = useDrag('ls-picker-pos', { x: 10, y: 28 })
  // size: the browser's corner grip resizes the panel; the new size is saved and applied next time
  const [size] = useState<{ width?: number; height?: number }>(() => {
    try { return JSON.parse(localStorage.getItem('ls-picker-size') ?? '{}') } catch { return {} }
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let first = true, timer = 0
    const ro = new ResizeObserver(() => {
      if (first) { first = false; return }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        try { localStorage.setItem('ls-picker-size', JSON.stringify({ width: el.offsetWidth, height: el.offsetHeight })) } catch { /* private mode */ }
      }, 250)
    })
    ro.observe(el)
    return () => { ro.disconnect(); window.clearTimeout(timer) }
  }, [ref])
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? LIBRARY.filter((d) => `${d.name} ${d.id} ${d.category} ${d.blurb}`.toLowerCase().includes(s)) : LIBRARY
  }, [q])

  return (
    <div ref={ref} className="indpicker" data-picker style={{ left: pos.x, top: pos.y, width: size.width, height: size.height, maxHeight: `calc(100% - ${pos.y + 12}px)` }}>
      <div className="indpophead" {...handle}><b>Indicators</b>
        <button className="infobtn" aria-label="About these indicators" aria-expanded={tip} onClick={() => setTip((v) => !v)} onMouseEnter={() => setTip(true)} onMouseLeave={() => setTip(false)}>i</button><button className="iconbtn sm" onClick={onClose} title="Close">×</button></div>
      {tip && <div className="infotip" role="tooltip">The 10 most-used indicators for entry and exit decisions, roughly in order of popularity. RSI, MACD, SMA, Bollinger, pivots and the trend channel are already in the chart controls. Up to {MAX_PANES} panel indicators at once. Click a row's eye, ⋯ or ⓘ in the chart legend to hide, adjust or learn it.</div>}
      <input ref={input} className="pickersearch" placeholder="Search (e.g. supertrend, trend, volume)" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="pickerlist">
        {list.length === 0 && <div className="muted pad">No indicator matches "{q}".</div>}
        {list.map((d) => {
          const on = active.has(d.id)
          return (
            <div key={d.id} className="pickrow">
              <div className="pickmain">
                <div><b>{d.name}</b> <span className={`pickcat ${TONE[d.category]}`}>{d.category}</span> <span className="muted pickkind">{d.kind === 'pane' ? 'own panel' : 'on price'}</span></div>
                <div className="muted pickdesc">{d.blurb}</div>
                {err?.id === d.id && <div className="fielderr">{err.text}</div>}
              </div>
              <button className={on ? 'on' : ''} onClick={() => {
                setErr(null)
                if (on) onRemove(d.id)
                else { const e = onAdd(d.id); if (e) setErr({ id: d.id, text: e }) }
              }}>{on ? '✓ Added' : 'Add'}</button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
