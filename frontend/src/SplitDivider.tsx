import { useEffect, useRef } from 'react'

const KEY = 'ls-split'
const clamp = (r: number) => Math.min(0.8, Math.max(0.2, r))

/** The bar between the two split charts: drag it to give one more width. Sets --split (the left chart's share) on the container. */
export default function SplitDivider() {
  const ref = useRef<HTMLDivElement>(null)
  const ratio = useRef(clamp(Number(localStorage.getItem(KEY)) || 0.5))
  const apply = (r: number) => { ratio.current = r; ref.current?.parentElement?.style.setProperty('--split', String(r)) }
  useEffect(() => apply(ratio.current), [])

  const start = (e: React.PointerEvent) => {
    e.preventDefault()
    const host = ref.current!.parentElement!.getBoundingClientRect()
    const move = (ev: PointerEvent) => apply(clamp((ev.clientX - host.left) / host.width))
    const up = () => { localStorage.setItem(KEY, String(ratio.current)); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return <div ref={ref} className="splitgrip" onPointerDown={start} onDoubleClick={() => { apply(0.5); localStorage.removeItem(KEY) }}
    title="Drag to resize the two charts (double-click for equal widths)" />
}
