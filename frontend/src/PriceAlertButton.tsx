import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type PriceAlert } from './api'
import { useBackClose } from './backNav'
import Icon from './Icon'
import { fmt, isUs, short } from './util'
import { zigzag, zigzagDev } from './zigzag'

type Mode = 'buy' | 'exit'
const zzMult = () => Number(localStorage.getItem('ls-zz-mult')) || 2.5
interface Level { price: number; label: string; time: number }
interface Ref { level?: Level; newer?: Level } // newer: a later swing on the same side that is not an HH / HL

/** The last higher high (to buy on a correction) and the last higher low (to exit), from the daily candles, as the chart's ZigZag finds them. */
function swingRefs(c: { time: number[]; high: number[]; low: number[]; close: number[] }): Record<Mode, Ref> {
  const sw = zigzag(c.high, c.low, zigzagDev(c.high, c.low, c.close, zzMult()))
  const pick = (list: typeof sw, label: string): Ref => {
    const last = list[list.length - 1]
    if (!last) return {}
    const s = [...list].reverse().find((x) => x.label === label) ?? last
    const lv = (x: typeof last): Level => ({ price: Math.round(x.price * 100) / 100, label: x.label || (x.high ? 'High' : 'Low'), time: c.time[x.i] })
    return { level: lv(s), newer: s === last ? undefined : lv(last) }
  }
  // the newest swing can still move: fine for a high (the current top), but a low still falling is not a support yet
  return { buy: pick(sw.filter((x) => x.high), 'HH'), exit: pick(sw.slice(0, -1).filter((x) => !x.high), 'HL') }
}
const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const num = (s: string) => { const t = s.replace(/−/g, '-').replace(/[\s,%]/g, ''); return t === '' ? NaN : Number(t) }

/** A bell button: opens a small form to be reminded when a stock reaches a price. Reached reminders show in Home > Alerts. */
export default function PriceAlertButton({ symbol, className = 'tbtn', label = false }: { symbol: string; className?: string; label?: boolean }) {
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState(0)
  const [mine, setMine] = useState<PriceAlert[]>([])
  const [mode, setMode] = useState<Mode>('buy')
  const [edit, setEdit] = useState<{ by: 'price' | 'pct'; text: string } | null>(null) // null: the swing level itself
  const [refs, setRefs] = useState<Record<Mode, Ref> | null>(null) // null: still loading
  const [tolEdit, setTolEdit] = useState<string | null>(null) // null: 1% of the price
  const [follow, setFollow] = useState(true)
  const [note, setNote] = useState('')
  const [now, setNow] = useState<number | undefined>()
  const [err, setErr] = useState<{ price?: string; pct?: string; tol?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const cur = isUs(symbol) ? '$' : '₹'
  useBackClose(open, () => setOpen(false))
  // the window can be dragged by its title bar (offset from the centred spot; it starts centred each time)
  const [off, setOff] = useState({ x: 0, y: 0 })
  const dragFrom = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  useEffect(() => { if (open) setOff({ x: 0, y: 0 }) }, [open])
  const headDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    dragFrom.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const headMove = (e: React.PointerEvent) => {
    const d = dragFrom.current; if (!d) return
    const lim = { x: window.innerWidth / 2 - 60, y: window.innerHeight / 2 - 30 }
    setOff({ x: Math.max(-lim.x, Math.min(lim.x, d.ox + e.clientX - d.x)), y: Math.max(-lim.y, Math.min(lim.y, d.oy + e.clientY - d.y)) })
  }
  const headUp = () => { dragFrom.current = null }

  const reload = () => api.priceAlerts().then((r) => { const m = r.filter((a) => a.symbol === symbol); setMine(m); setCount(m.filter((a) => a.status === 'active').length) }).catch(() => {})
  useEffect(() => { setOpen(false); setMine([]); setCount(0); reload() }, [symbol]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    setErr({}); setMode('buy'); setEdit(null); setRefs(null); setTolEdit(null); setFollow(true); setNote(''); setNow(undefined)
    reload()
    let live = true
    api.quotes([symbol]).then((r) => { const p = r.quotes[0]?.price; if (live && p !== undefined) setNow(p) }).catch(() => {})
    api.candles(symbol, '1d').then((c) => { if (live) setRefs(swingRefs(c)) }).catch(() => { if (live) setRefs({ buy: {}, exit: {} }) })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('keydown', key, true)
    return () => { live = false; document.removeEventListener('keydown', key, true) }
  }, [open, symbol]) // eslint-disable-line react-hooks/exhaustive-deps

  const ref = refs?.[mode].level
  const newer = refs?.[mode].newer
  const tag = mode === 'buy' ? 'HH' : 'HL'
  const pctIn = edit?.by === 'pct' ? (edit.text.trim() === '' ? 0 : num(edit.text)) : NaN
  const price = edit?.by === 'price' ? edit.text
    : edit?.by === 'pct' ? (ref && Number.isFinite(pctIn) ? (ref.price * (1 + pctIn / 100)).toFixed(2) : '')
    : ref ? ref.price.toFixed(2) : refs && now !== undefined ? String(now) : ''
  const p = num(price)
  const tol = tolEdit ?? (p > 0 ? (p / 100).toFixed(2) : '')
  const t = num(tol) || 0
  const pctNow = ref && p > 0 ? Math.round((p / ref.price - 1) * 10000) / 100 : undefined
  const pct = edit?.by === 'pct' ? edit.text : pctNow === undefined ? '' : String(pctNow)
  const sign = (n: number) => (n < 0 ? '\u2212' : '+')
  // a reminder tied to a swing level fires when the price falls to it (or, above it, rises to it)
  const down = !ref || pctNow === undefined ? undefined : pctNow < 0 || (mode === 'exit' && pctNow === 0)
  const canFollow = !!ref && pctNow !== undefined && (mode === 'exit' || pctNow < 0)
  const autoNote = !ref || pctNow === undefined ? '' : `${mode === 'buy' ? 'Buy' : 'Exit'}: ${pctNow === 0 ? `at ${tag}` : `${Math.abs(pctNow)}% ${pctNow < 0 ? 'below' : 'above'} ${tag}`} ${fmt(ref.price)}`
  const warn = !(p > 0) || now === undefined ? ''
    : (down === true && now <= p + t) || (down === false && now >= p - t) || (down === undefined && Math.abs(now - p) <= t)
      ? 'The price is already at this level. You will be reminded only when it moves away and comes back to it, from now on.'
      : ''

  async function save() {
    const t = tol.trim() === '' ? 0 : num(tol)
    const swing = ref && pctNow !== undefined
      ? { side: mode === 'buy' ? 'hh' as const : 'hl' as const, pct: (p / ref.price - 1) * 100, ref: ref.price, ref_date: new Date(ref.time * 1000).toISOString().slice(0, 10), follow: follow && canFollow, mult: zzMult() }
      : {}
    const e: typeof err = {}
    if (edit?.by === 'pct' && !Number.isFinite(pctIn)) e.pct = 'Enter a number, e.g. -23'
    else if (!(p > 0)) e.price = 'Enter the price to be reminded at'
    if (Number.isNaN(t) || t < 0) e.tol = 'Enter 0 or more'
    setErr(e)
    if (e.price || e.tol || e.pct) return
    setBusy(true)
    try { await api.addPriceAlert({ symbol, price: p, tol: t, note: note.trim(), tol_auto: tolEdit === null, ...swing }); setEdit(null); setTolEdit(null); setNote(''); await reload() }
    catch (ex) { setErr({ form: (ex as Error).message }) } finally { setBusy(false) }
  }
  async function del(id: string) { await api.deletePriceAlert(id).catch(() => {}); reload() }

  const band = !(p > 0) ? ''
    : down === true ? `Reminds you when ${short(symbol)} falls to ${cur}${fmt(p + t)} or lower.`
    : down === false ? `Reminds you when ${short(symbol)} rises to ${cur}${fmt(p - t)} or higher.`
    : `Reminds you when ${short(symbol)} trades between ${cur}${fmt(p - t)} and ${cur}${fmt(p + t)}, or passes ${cur}${fmt(p)}.`

  return (
    <>
      <button className={`${className} ${count ? 'on' : ''}`} onClick={() => setOpen(true)} title="Remind me when this stock reaches a price (it then shows in Home > Alerts)">
        <Icon name="bell" size={15} />{label && <span className="tbl">Remind me</span>}{count > 0 && <span className="pacount">{count}</span>}
      </button>
      {open && createPortal(
        <div className="modalback" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setOpen(false) }}>
          <div className="modalbox pabox" role="dialog" aria-label="Price reminder" style={{ transform: `translate(${off.x}px, ${off.y}px)` }} onPointerDown={(e) => e.stopPropagation()}>
            <div className="modalhead" style={{ cursor: 'move', touchAction: 'none', userSelect: 'none' }} title="Drag to move" onPointerDown={headDown} onPointerMove={headMove} onPointerUp={headUp} onPointerCancel={headUp}><b>Price reminder · {short(symbol)}</b><button className="iconbtn sm" title="Close" onClick={() => setOpen(false)}>×</button></div>
            <div className="pabody">
              {now !== undefined && <div className="muted">Price now {cur}{fmt(now)}</div>}
              <div className="pamode" role="group" aria-label="What the reminder is for">
                {(['buy', 'exit'] as const).map((m) => (
                  <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => { setMode(m); setEdit(null); setErr({}) }}>
                    {m === 'buy' ? 'Buy on correction' : 'Exit / sell'}
                  </button>
                ))}
              </div>
              <div className="muted pahint">
                {!refs ? 'Finding the swing levels…'
                  : ref ? <>Recent {ref.label} <b>{cur}{fmt(ref.price)}</b> on {day(ref.time)} (daily chart){newer && `. A newer ${newer.label} at ${cur}${fmt(newer.price)} came on ${day(newer.time)}`}</>
                  : `No recent ${tag} found. Type the price.`}
              </div>
              {ref && (
                <label className="field"><span className="flabel">% from {ref.label} (e.g. {mode === 'buy' ? '-23' : '-2'})</span>
                  <input className={err.pct ? 'bad' : ''} value={pct} onChange={(e) => { setEdit({ by: 'pct', text: e.target.value }); setErr({}) }} onKeyDown={(e) => e.key === 'Enter' && save()} />
                  {err.pct && <span className="fielderr">{err.pct}</span>}
                </label>
              )}
              <label className="field"><span className="flabel">Remind me at price ({cur})</span>
                <input inputMode="decimal" className={err.price ? 'bad' : ''} value={price} onChange={(e) => { setEdit({ by: 'price', text: e.target.value }); setErr({}) }} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="e.g. 1525" />
                {err.price && <span className="fielderr">{err.price}</span>}
              </label>
              {ref && pctNow !== undefined && (
                <div className="pacalc">
                  {cur}{fmt(ref.price)} {sign(pctNow)} {Math.abs(pctNow)}% ({sign(pctNow)}{cur}{fmt(Math.abs(p - ref.price))}) = <b>{cur}{fmt(p)}</b>
                  {now !== undefined && <span className="muted"> · {Math.abs((p / now - 1) * 100).toFixed(1)}% {p < now ? 'below' : 'above'} the price now</span>}
                </div>
              )}
              {canFollow && (
                <label className="chk pafollow"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
                  {mode === 'buy' ? 'Move up when the stock makes a new high' : 'Move up when a new higher low forms'}
                </label>
              )}
              <label className="field"><span className="flabel">Within ({cur}) of it{tolEdit === null && ' · 1% of the price'}</span>
                <input inputMode="decimal" className={err.tol ? 'bad' : ''} value={tol} onChange={(e) => { setTolEdit(e.target.value); setErr({}) }} onKeyDown={(e) => e.key === 'Enter' && save()} />
                {err.tol && <span className="fielderr">{err.tol}</span>}
              </label>
              <label className="field"><span className="flabel">Note (optional)</span>
                <input maxLength={80} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder={autoNote || 'e.g. pull-back 23.5% level'} />
              </label>
              {band && <div className="muted pahint">{band}</div>}
              {warn && <div className="pawarn">{warn}</div>}
              {err.form && <div className="fielderr" role="alert">{err.form}</div>}
              <button className="idbtn" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Set reminder'}</button>
              {mine.length > 0 && (
                <ul className="palist">
                  {mine.map((a) => (
                    <li key={a.id}>
                      <span className={a.status === 'hit' ? 'up' : ''}>{cur}{fmt(a.price)}{a.dir ? '' : ` ± ${fmt(a.tol)}`}</span>
                      <span className="muted">{a.status === 'hit' ? 'reached' : 'waiting'}{a.follow ? ` · follows ${a.side?.toUpperCase()}` : ''}{a.note ? ` · ${a.note}` : ''}</span>
                      {a.status === 'hit' && <button className="linkbtn" onClick={() => api.rearmPriceAlert(a.id).then(reload)}>Set again</button>}
                      <button className="iconbtn sm" title="Delete this reminder" onClick={() => del(a.id)}>×</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>, document.body)}
    </>
  )
}
