import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type WatchList } from './api'
import { mine } from './auth'
import { isUs, offNse } from './util'

/** Browser event: favourites or lists were changed from a popup, so the watchlist panel re-reads them. */
export const LISTS_CHANGED = 'ls-lists-changed'
export const FAVS_CHANGED = 'ls-favs-changed'

const readFavs = (): string[] => { try { return JSON.parse(localStorage.getItem(mine('ls-favs')) ?? '[]') } catch { return [] } }

/** The star and the "add to a list" menu for a stock, shown in the title bar of every chart window. */
export default function StockListMenu({ symbol }: { symbol: string }) {
  const [favs, setFavs] = useState(readFavs)
  const [open, setOpen] = useState(false)
  const [lists, setLists] = useState<WatchList[] | null>(null)
  const [busy, setBusy] = useState(0)
  const [msg, setMsg] = useState('')
  const box = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ top: number; right: number }>({ top: 0, right: 0 })
  const market = isUs(symbol) ? 'us' : 'in'
  const can = !symbol.startsWith('^') && !offNse(symbol) || isUs(symbol)

  useEffect(() => { setFavs(readFavs()); setOpen(false); setMsg('') }, [symbol])
  useEffect(() => {
    if (!open) return
    let off = false
    api.lists(market).then((l) => { if (!off) setLists(l) }).catch(() => { if (!off) setMsg('Could not load your lists') })
    const away = (e: PointerEvent) => { const t = e.target as Node; if (box.current && !box.current.contains(t) && !panel.current?.contains(t)) setOpen(false) }
    document.addEventListener('pointerdown', away, true)
    return () => { off = true; document.removeEventListener('pointerdown', away, true) }
  }, [open, market])

  if (!can) return null
  const starred = favs.includes(symbol)
  const toggleStar = () => {
    const n = starred ? favs.filter((x) => x !== symbol) : [...favs, symbol]
    localStorage.setItem(mine('ls-favs'), JSON.stringify(n)); setFavs(n)
    window.dispatchEvent(new Event(FAVS_CHANGED))
  }
  const add = async (l: WatchList) => {
    setBusy(l.id); setMsg('')
    try {
      await api.add(symbol, l.id, market)
      setLists((cur) => cur && cur.map((x) => (x.id === l.id ? { ...x, symbols: [...x.symbols, symbol] } : x)))
      window.dispatchEvent(new Event(LISTS_CHANGED))
    } catch (ex) { setMsg((ex as Error).message) } finally { setBusy(0) }
  }
  return (
    <span className="slmenu" ref={box} onPointerDown={(e) => e.stopPropagation()}>
      <button className={`iconbtn sm slstar ${starred ? 'on' : ''}`} aria-pressed={starred} title={starred ? 'Remove from favourites' : 'Add to favourites'} onClick={toggleStar}>{starred ? '★' : '☆'}</button>
      <button className="idbtn" aria-expanded={open} title="Choose which watchlist to add this stock to" onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setAt({ top: b.bottom + 6, right: Math.max(8, window.innerWidth - b.right) }); setOpen((v) => !v) }}>+ Watchlist ▾</button>
      {open && createPortal(
        <div className="slpanel" role="menu" ref={panel} style={{ top: at.top, right: at.right }} onPointerDown={(e) => e.stopPropagation()}>
          <div className="slhead">Add to which list?</div>
          {!lists && !msg && <div className="muted slrow">Loading…</div>}
          {lists?.map((l) => {
            const has = l.symbols.includes(symbol)
            return <button key={l.id} role="menuitem" className="slrow" disabled={has || busy === l.id} onClick={() => void add(l)}><span>{l.name}</span><span className="muted">{has ? '✓ added' : busy === l.id ? 'Adding…' : `${l.symbols.length}`}</span></button>
          })}
          {msg && <div className="fielderr slrow">{msg}</div>}
        </div>,
        document.body,
      )}
    </span>
  )
}
