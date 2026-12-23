import { useEffect, useRef, useState } from 'react'

export interface Pos { x: number; y: number }

/** Lets an absolutely positioned panel be dragged by its title bar and remembers where it was left. */
export function useDrag(key: string, initial: Pos) {
  const [pos, setPos] = useState<Pos>(() => {
    try { return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? '{}') } } catch { return initial }
  })
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  const clamp = (x: number, y: number): Pos => {
    const host = ref.current?.offsetParent
    const w = ref.current?.offsetWidth ?? 340
    return {
      x: Math.min(Math.max(Math.min(0, 80 - w), x), Math.max(0, (host?.clientWidth ?? 1200) - 80)),
      y: Math.min(Math.max(0, y), Math.max(0, (host?.clientHeight ?? 600) - 36)),
    }
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!drag.current) return
      const host = ref.current?.offsetParent?.getBoundingClientRect()
      setPos(clamp(e.clientX - (host?.left ?? 0) - drag.current.dx, e.clientY - (host?.top ?? 0) - drag.current.dy))
    }
    const up = () => {
      if (!drag.current) return
      drag.current = null
      setPos((p) => { try { localStorage.setItem(key, JSON.stringify(p)) } catch { /* private mode */ } return p })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [key])

  // a saved spot may be off-screen after the window shrank
  useEffect(() => { setPos((p) => clamp(p.x, p.y)) }, [])

  const handle = {
    style: { cursor: 'move', userSelect: 'none', touchAction: 'none' } as const,
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, input, select')) return
      const r = ref.current!.getBoundingClientRect()
      drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
      e.preventDefault()
    },
  }
  return { ref, pos, setPos, handle }
}
