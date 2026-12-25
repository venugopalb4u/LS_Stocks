import { useEffect, useRef } from 'react'

/**
 * The phone's Back button (and the browser's Back) steps back inside the app instead of leaving it.
 *  - Anything that opens over the page (a pop-up, a sheet, a menu) pushes a history entry, so Back closes it first.
 *  - Moving between pages pushes an entry too, so Back returns to the page you came from.
 */
interface Overlay { close: () => void }
const stack: Overlay[] = []
let ignore = 0 // history.back() calls we made ourselves: their popstate must not close anything
let ready = false
let pageApply: ((snap: unknown) => void) | null = null

function onPop(e: PopStateEvent) {
  if (ignore > 0) { ignore--; return }
  const top = stack.pop()
  if (top) { top.close(); return } // Back closes the top-most pop-up
  const st = e.state as { ls?: string; snap?: unknown } | null
  if (st?.ls === 'page' && pageApply) pageApply(st.snap) // Back to an earlier page
}

function init() {
  if (ready) return
  ready = true
  window.addEventListener('popstate', onPop)
}

/** Register an open pop-up; returns a function that unregisters it (and removes its history entry unless Back already did). */
function pushOverlay(close: () => void): () => void {
  init()
  const entry: Overlay = { close }
  stack.push(entry)
  history.pushState({ ls: 'overlay' }, '')
  return () => {
    const i = stack.indexOf(entry)
    if (i < 0) return // Back closed it: its entry is already gone
    stack.splice(i, 1)
    ignore++
    history.back()
  }
}

/** While `open`, the Back button calls `onClose` instead of leaving the page. Use it in a pop-up, or with the flag that shows it. */
export function useBackClose(open: boolean, onClose: () => void) {
  const fn = useRef(onClose)
  fn.current = onClose
  const slot = useRef<{ release: () => void; timer: number } | null>(null)
  useEffect(() => {
    if (!open) return
    // the release is deferred one tick, so React's development double-run (unmount then mount again) keeps the same entry
    if (slot.current) { window.clearTimeout(slot.current.timer); slot.current.timer = 0 }
    else slot.current = { release: pushOverlay(() => fn.current()), timer: 0 }
    return () => {
      const s = slot.current
      if (!s) return
      s.timer = window.setTimeout(() => { s.release(); if (slot.current === s) slot.current = null }, 0)
    }
  }, [open])
}

/**
 * Pages: `snap` describes where the user is (page, tab ...). A change of `key` pushes a history entry; Back calls `apply`
 * with the earlier snapshot. A change of only `soft` (for example the selected stock) replaces the current entry.
 */
export function usePageHistory<T>(key: string, snap: T, apply: (s: T) => void) {
  const applying = useRef(false)
  const last = useRef<string | null>(null)
  const snapRef = useRef(snap)
  snapRef.current = snap
  useEffect(() => {
    init()
    pageApply = (s) => { applying.current = true; last.current = (s as { key: string }).key; apply((s as { snap: T }).snap) }
    return () => { pageApply = null }
  })
  useEffect(() => {
    if (applying.current) { applying.current = false; history.replaceState({ ls: 'page', snap: { key, snap: snapRef.current } }, ''); return }
    const state = { ls: 'page', snap: { key, snap: snapRef.current } }
    if (last.current === null) history.replaceState(state, '')   // the first page
    else if (last.current !== key) history.pushState(state, '')   // moved to another page
    else history.replaceState(state, '')                          // same page, details changed
    last.current = key
  }, [key, snap])
}
