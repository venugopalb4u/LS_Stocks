import { useEffect, useState, type MutableRefObject } from 'react'
import { api, type Candles, type HomeGroup, type HomeItem, type Quote } from './api'
import ChartPopup from './ChartPopup'
import type { Theme } from './theme'
import { getRecent, clearRecent } from './recent'
import { cls, fmt, isUs, short } from './util'

/** The Home page: Indian indices and commodities (US stocks next) as price cards. A card opens our chart in a popup, where it can be added to a watchlist. */
export default function HomePage({ onAdded, onOpen, listId, listName, theme, marketOpen, cache }: {
  onAdded: () => Promise<void> | void; onOpen: (s: string) => void; listId?: number; listName?: string
  theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [groups, setGroups] = useState<HomeGroup[] | null>(null)
  const [err, setErr] = useState('')
  const [viewing, setViewing] = useState('')
  const [busy, setBusy] = useState(false)
  const [addErr, setAddErr] = useState('')
  const [usd, setUsd] = useState(() => localStorage.getItem('ls-home-usd') === '1') // commodities in US dollars instead of rupees
  // stocks whose charts you opened lately (from any page), with today's price and whether they are already in a watchlist
  const [recent, setRecent] = useState<string[]>(getRecent)
  const [recQ, setRecQ] = useState<Record<string, Quote>>({})
  const [inWl, setInWl] = useState<Set<string>>(new Set())
  useEffect(() => {
    let off = false
    const load = () => {
      const r = getRecent()
      setRecent(r)
      if (!r.length) return
      api.quotes(r).then((x) => { if (!off) setRecQ(Object.fromEntries(x.quotes.map((q) => [q.symbol, q]))) }).catch(() => {})
      Promise.all([api.watchlist('in').catch(() => []), api.watchlist('us').catch(() => [])]).then(([a, b]) => { if (!off) setInWl(new Set([...a, ...b].map((i) => i.symbol))) })
    }
    load()
    const t = window.setInterval(load, 20000)
    return () => { off = true; window.clearInterval(t) }
  }, [])
  const recItem = (sym: string): HomeItem => {
    const q = recQ[sym], us = isUs(sym)
    return { symbol: sym, name: short(sym), unit: us ? 'US stock' : 'NSE', ok: !!q?.ok && q.price !== undefined, price: q?.price ?? null, change: q?.change ?? null, change_pct: q?.change_pct ?? null,
      in_watchlist: inWl.has(sym), cur: us ? '$' : '₹' }
  }
  const pickCur = (v: boolean) => { setUsd(v); localStorage.setItem('ls-home-usd', v ? '1' : '0'); setViewing('') }

  useEffect(() => {
    let off = false
    const load = () => api.home().then((r) => { if (!off) { setGroups(r.groups); setErr('') } }).catch((e) => { if (!off) setErr((e as Error).message) })
    load()
    const t = window.setInterval(load, 15000)
    return () => { off = true; window.clearInterval(t) }
  }, [])

  // a commodity in US dollars is the dollar future from Yahoo; everything else is shown as it is
  const show = (i: HomeItem): HomeItem => (usd && i.usd ? { ...i, ...i.usd, cur: '$', inr: null, contract: '', source: 'Yahoo, ~10 min delayed', ok: i.usd.ok } : i)
  const shown = groups?.flatMap((g) => g.items).map(show).find((i) => i.symbol === viewing) ?? (recent.includes(viewing) ? recItem(viewing) : undefined)

  async function add(i: HomeItem) {
    setBusy(true); setAddErr('')
    try {
      await api.add(i.symbol, isUs(i.symbol) ? undefined : listId)
      setInWl((c) => new Set(c).add(i.symbol))
      const mark = (x: HomeItem): HomeItem => (x.symbol === i.symbol ? { ...x, in_watchlist: true } : x.usd?.symbol === i.symbol ? { ...x, usd: { ...x.usd, in_watchlist: true } } : x)
      setGroups((cur) => cur && cur.map((g) => ({ ...g, items: g.items.map(mark) })))
      await onAdded()
    } catch (ex) { setAddErr((ex as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="page homepage">
      <h2>Home</h2>
      {err && <div className="banner" role="alert">{err}</div>}
      {!groups && !err && <div className="muted">Loading…</div>}
      {recent.length > 0 && (
        <section className="homegroup">
          <h3>Recently viewed<span className="muted"> · stocks whose charts you opened</span>
            <button className="linkbtn clearrec" onClick={() => { clearRecent(); setRecent([]) }} title="Forget this list">Clear</button>
          </h3>
          <div className="homecards">
            {recent.map(recItem).map((i) => (
              <button key={i.symbol} className="homecard" onClick={() => { setAddErr(''); setViewing(i.symbol) }} title={`Open the ${i.name} chart`}>
                <span className="hcname">{i.name}{i.in_watchlist ? <span className="hcin" title="In your watchlist"> ✓</span> : <span className="hcnew"> + add</span>}</span>
                {i.ok && i.price !== null ? (
                  <>
                    <b className="hcprice">{i.cur}{fmt(i.price)}</b>
                    <span className={`hcchg ${cls(i.change)}`}>{(i.change ?? 0) >= 0 ? '▲ +' : '▼ -'}{i.cur}{fmt(Math.abs(i.change ?? 0))} ({(i.change ?? 0) >= 0 ? '+' : ''}{i.change_pct?.toFixed(2)}%)</span>
                  </>
                ) : <span className="muted">No price right now</span>}
                <span className="muted hcunit">{i.unit}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {groups?.map((g) => (
        <section key={g.id} className="homegroup">
          <h3>{g.title}{g.note && !(g.id === 'commodities' && usd) && <span className="muted"> · {g.note}</span>}{g.id === 'commodities' && usd && <span className="muted"> · US dollar futures</span>}
            {g.id === 'commodities' && (
              <span className="curswitch" role="group" aria-label="Show commodity prices in">
                <button className={!usd ? 'on' : ''} aria-pressed={!usd} onClick={() => pickCur(false)} title="MCX futures in rupees">₹ INR</button>
                <button className={usd ? 'on' : ''} aria-pressed={usd} onClick={() => pickCur(true)} title="US dollar futures">$ USD</button>
              </span>
            )}
          </h3>
          <div className="homecards">
            {g.items.map(show).map((i) => (
              <button key={i.symbol} className="homecard" onClick={() => { setAddErr(''); setViewing(i.symbol) }} title={`Open the ${i.name} chart`}>
                <span className="hcname">{i.name}{i.in_watchlist && <span className="hcin" title="In your watchlist"> ✓</span>}</span>
                {i.ok && i.price !== null ? (
                  <>
                    <b className="hcprice">{i.cur}{fmt(i.price)}</b>
                    <span className={`hcchg ${cls(i.change)}`}>{(i.change ?? 0) >= 0 ? '▲ +' : '▼ -'}{i.cur}{fmt(Math.abs(i.change ?? 0))} ({(i.change ?? 0) >= 0 ? '+' : ''}{i.change_pct?.toFixed(2)}%)</span>
                  </>
                ) : <span className="muted">No price right now</span>}
                <span className="muted hcunit">{i.unit}{i.source && i.source !== 'MCX' ? ` · ${i.source}` : ''}</span>
                {i.inr && <span className="hcinr" title="Dollar price at today's dollar rate, before import duty and GST">≈ ₹{fmt(i.inr.price)} <small>{i.inr.unit}</small></span>}
              </button>
            ))}
          </div>
        </section>
      ))}
      {shown && (
        <ChartPopup symbol={shown.symbol} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => { setViewing(''); setRecent(getRecent()) }}
          header={<span className="muted">{shown.name} · {shown.unit}{shown.contract && ` · ${shown.contract}`}{shown.inr && ` · ≈ ₹${fmt(shown.inr.price)} ${shown.inr.unit}`}</span>}
          actions={<>
            {addErr && <span className="down">{addErr}</span>}
            {shown.in_watchlist
              ? <button className="idbtn open" onClick={() => onOpen(shown.symbol)}>✓ In watchlist · Open</button>
              : <button className="idbtn" disabled={busy} onClick={() => add(shown)}>{busy ? 'Adding…' : `+ Add to ${listName ?? 'watchlist'}`}</button>}
          </>} />
      )}
    </div>
  )
}
