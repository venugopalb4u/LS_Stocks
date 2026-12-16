import { useEffect, useRef } from 'react'

const KEY = 'ls-watch-w', DEFAULT = 240
const clamp = (w: number) => Math.min(Math.max(w, 190), Math.min(460, window.innerWidth * 0.5))

/** The strip on the watchlist's right edge: drag it to make the panel wider or narrower. */
export default function WatchResizer() {
  const ref = useRef<HTMLDivElement>(null)
  const width = useRef(clamp(Number(localStorage.getItem(KEY)) || DEFAULT))
  const apply = (w: number) => { width.current = w; ref.current?.parentElement?.style.setProperty('--watch-w', `${w}px`) }
  useEffect(() => apply(width.current), [])

  const start = (e: React.PointerEvent) => {
    e.preventDefault()
    const left = ref.current!.previousElementSibling!.getBoundingClientRect().left
    const move = (ev: PointerEvent) => apply(clamp(ev.clientX - left))
    const up = () => { localStorage.setItem(KEY, String(width.current)); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return <div ref={ref} className="watchgrip" onPointerDown={start} onDoubleClick={() => { apply(DEFAULT); localStorage.removeItem(KEY) }}
    title="Drag to resize the watchlist (double-click for the default width)" />
}
