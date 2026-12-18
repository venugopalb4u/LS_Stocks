import { useEffect, useRef } from 'react'

const KEY = 'ls-watch-w', DEFAULT = 240
const clamp = (w: number) => Math.min(Math.max(w, 190), Math.min(460, window.innerWidth * 0.5))

/** The strip on the watchlist's right edge: drag it to make the panel wider or narrower.
 *  While `folded` (a floating filter window is open on Trade ideas) the panel is minimised to the left; dragging the strip to the right pulls it open again,
 *  without changing the width you normally use. */
export default function WatchResizer({ folded = false }: { folded?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const width = useRef(clamp(Number(localStorage.getItem(KEY)) || DEFAULT))
  const apply = (w: number) => { width.current = w; ref.current?.parentElement?.style.setProperty('--watch-w', `${w}px`) }
  useEffect(() => apply(width.current), [])
  useEffect(() => { ref.current?.parentElement?.style.removeProperty('--watch-fold-w') }, [folded]) // each fold starts minimised

  const start = (e: React.PointerEvent) => {
    e.preventDefault()
    const left = ref.current!.previousElementSibling!.getBoundingClientRect().left
    const move = (ev: PointerEvent) => {
      if (folded) ref.current?.parentElement?.style.setProperty('--watch-fold-w', `${Math.min(Math.max(ev.clientX - left, 0), Math.min(460, window.innerWidth * 0.5))}px`)
      else apply(clamp(ev.clientX - left))
    }
    const up = () => { if (!folded) localStorage.setItem(KEY, String(width.current)); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return <div ref={ref} className="watchgrip" onPointerDown={start} onDoubleClick={() => { if (folded) { ref.current?.parentElement?.style.removeProperty('--watch-fold-w'); return } apply(DEFAULT); localStorage.removeItem(KEY) }}
    title={folded ? 'The watchlist is minimised while the filters are open: drag to the right to show it' : 'Drag to resize the watchlist (double-click for the default width)'} />
}
