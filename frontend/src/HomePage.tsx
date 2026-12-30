import PulseStrip from './PulseStrip'
import { Fragment, useEffect, useRef, useState, type Dispatch, type SetStateAction, type MutableRefObject } from 'react'
import { useBackClose } from './backNav'
import { api, type Candles, type HomeGroup, type FiiDeal, type FiiDeals, type HomeItem, type NewOpp, type PriceAlert, type Quote } from './api'
import ChartPopup from './ChartPopup'
import type { Theme } from './theme'
import { getRecent, clearRecent } from './recent'
import { cls, exchangeOf, fmt, isUs, short } from './util'

const qtyTxt = (n: number) => (n >= 1e7 ? `${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(2)} L` : n.toLocaleString('en-IN'))
const SPIKE_X = 2
const SPIKE_DAYS: [number, string][] = [[-1, 'All 4 days'], [0, 'Today'], [1, '1 day ago'], [2, '2 days ago'], [3, '3 days ago']]

/** Several days' deals added up per stock: the net buying or selling over the period. */
function netDays(rows: FiiDeal[]): FiiDeal[] {
  const m = new Map<string, { buy: number; sell: number; bq: number; sq: number; r: FiiDeal }>()
  for (const r of rows) {
    const a = m.get(r.symbol) ?? { buy: 0, sell: 0, bq: 0, sq: 0, r }
    if (r.side === 'buy') { a.buy += r.value_cr; a.bq += r.qty } else { a.sell += r.value_cr; a.sq += r.qty }
    m.set(r.symbol, a)
  }
  return [...m.values()].flatMap((a) => {
    const net = a.buy - a.sell, gross = a.buy + a.sell
    if (gross <= 0 || Math.abs(net) < gross * 0.1) return []
    const side = net > 0 ? 'buy' as const : 'sell' as const, qty = side === 'buy' ? a.bq : a.sq
    return [{ ...a.r, side, qty, value_cr: Math.round(Math.abs(net) * 100) / 100 }]
  }).sort((x, y) => y.value_cr - x.value_cr)
}

/** Foreign-fund (or domestic-institution) deals from NSE's bulk and block files: the last 4 trading days, newest first, and the rows on view. */
function useDeals(who: 'fii' | 'dii', enabled: boolean, recQ: Record<string, Quote>, setRecQ: Dispatch<SetStateAction<Record<string, Quote>>>) {
  // large deals by foreign funds (NSE bulk and block deal files), by day
  const [fii, setFii] = useState<FiiDeals | null>(null)
  const [fiiErr, setFiiErr] = useState(false)
  const [fiiDay, setFiiDay] = useState(0)
  const [fiiSide, setFiiSide] = useState<'all' | 'buy' | 'sell'>('buy')
  useEffect(() => { if (!enabled) return; let off = false; api.fiiDeals(who).then((r) => { if (!off) setFii(r) }).catch(() => { if (!off) setFiiErr(true) }); return () => { off = true } }, [])
  // the last 4 trading days, newest first; a day the app has not saved yet is still shown (empty)
  const fiiDates = (() => {
    const out: string[] = []
    const d = new Date((fii?.days[0]?.date ?? new Date().toISOString().slice(0, 10)) + 'T00:00:00')
    while (out.length < 4) { if (d.getDay() !== 0 && d.getDay() !== 6) out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); d.setDate(d.getDate() - 1) }
    return out
  })()
  useEffect(() => { // open on the previous trading day when it has deals, else the newest day that has some
    if (!fii) return
    const have = (i: number) => fii.days.some((x) => x.date === fiiDates[i])
    setFiiDay(have(1) ? 1 : have(0) ? 0 : [2, 3].find(have) ?? 0)
  }, [fii]) // eslint-disable-line react-hooks/exhaustive-deps
  const dayRows = fiiDay < 0 ? netDays((fii?.days ?? []).filter((x) => fiiDates.includes(x.date)).flatMap((x) => x.rows)) : (fii?.days.find((x) => x.date === fiiDates[fiiDay])?.rows ?? [])
  const fiiRows = dayRows.filter((r) => fiiSide === 'all' || r.side === fiiSide).slice(0, 12)
  useEffect(() => {
    const syms = fiiRows.map((r) => r.symbol).filter((s) => !recQ[s])
    if (!syms.length) return
    let off = false
    api.quotes(syms).then((x) => { if (!off) setRecQ((c) => ({ ...c, ...Object.fromEntries(x.quotes.map((q) => [q.symbol, q])) })) }).catch(() => {})
    return () => { off = true }
  }, [fii, fiiDay, fiiSide]) // eslint-disable-line react-hooks/exhaustive-deps
  return { fii, fiiErr, fiiDay, setFiiDay, fiiSide, setFiiSide, fiiDates, fiiRows }
}
const dayLabel = (d: string, i: number) => { const t = new Date(d + 'T00:00:00'); const s = t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); return i === 0 && t.toDateString() === new Date().toDateString() ? `Today · ${s}` : s }

/** The Home page: Indian indices and commodities (US stocks next) as price cards. A card opens our chart in a popup, where it can be added to a watchlist. */
export default function HomePage({ mode = 'home', onAdded, onOpen, listId, listName, theme, marketOpen, cache }: {
  mode?: 'home' | 'spikes' // 'spikes' is the Volume spikes page: the three spike sections, kept off Home so Home opens fast
  onAdded: () => Promise<void> | void; onOpen: (s: string) => void; listId?: number; listName?: string
  theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [groups, setGroups] = useState<HomeGroup[] | null>(null)
  const [err, setErr] = useState('')
  const [viewing, setViewing] = useState('')
  const [busy, setBusy] = useState(false)
  const [allOpen, setAllOpen] = useState(false)
  // stocks whose volume jumped to at least SPIKE_X times the usual on the chosen day (0 = today, 1 = a day ago ...), from the same scan the New opportunity page uses
  const [spikes, setSpikes] = useState<NewOpp[] | null>(null)
  const [spikeErr, setSpikeErr] = useState(false)
  const [spikeDay, setSpikeDay] = useState(1)
  const [spikeSide, setSpikeSide] = useState<'all' | 'buy' | 'sell'>('buy') // buying = a green (up) day, selling = a red (down) day
  useEffect(() => { // the scan is heavy: try again once if the first try fails
    if (mode !== 'spikes') return
    let off = false, t = 0
    const go = (retry: boolean) => api.newOpportunities().then((r) => { if (!off) { setSpikes(r); setSpikeErr(false) } }).catch(() => { if (off) return; if (retry) t = window.setTimeout(() => go(false), 6000); else setSpikeErr(true) })
    go(true)
    return () => { off = true; window.clearTimeout(t) }
  }, [])
  const spikeRows = (spikes ?? []).flatMap((o) => {
    let best: { o: NewOpp; r: number; up: boolean; ago: number } | null = null
    for (const ago of spikeDay < 0 ? [0, 1, 2, 3] : [spikeDay]) { // all days: the strongest spike of the last 4 days
      const r = o.vol_ratios?.[o.vol_ratios.length - 1 - ago]
      const up = !!o.vol_up?.[o.vol_up.length - 1 - ago]
      if (r !== undefined && r >= SPIKE_X && (spikeSide === 'all' || (spikeSide === 'buy') === up) && (!best || r > best.r)) best = { o, r, up, ago }
    }
    return best ? [best] : []
  }).sort((a, b) => b.r - a.r).slice(0, 12)
  const recRow = useRef<HTMLDivElement>(null), alertRow = useRef<HTMLDivElement>(null)
  const slide = (d: number, row = recRow) => { // move whole cards so the first one is never cut off
    const r = row.current, c = r?.firstElementChild as HTMLElement | null
    if (!r || !c) return
    const step = c.offsetWidth + 8, n = Math.max(1, Math.floor(r.clientWidth / step) - 1)
    r.scrollTo({ left: Math.round(r.scrollLeft / step + d * n) * step, behavior: 'smooth' })
  }
  useBackClose(allOpen, () => setAllOpen(false))
  const [addErr, setAddErr] = useState('')
  const [usd, setUsd] = useState(() => localStorage.getItem('ls-home-usd') === '1') // commodities in US dollars instead of rupees
  // stocks whose charts you opened lately (from any page), with today's price and whether they are already in a watchlist
  const [recent, setRecent] = useState<string[]>(getRecent)
  const [recQ, setRecQ] = useState<Record<string, Quote>>({})
  const [inWl, setInWl] = useState<Set<string>>(new Set())
  useEffect(() => {
    let off = false
    const load = () => {
      if (mode === 'spikes') { Promise.all([api.watchlist('in').catch(() => []), api.watchlist('us').catch(() => [])]).then(([a, b]) => { if (!off) setInWl(new Set([...a, ...b].map((i) => i.symbol))) }); return }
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
  // price reminders: the ones that reached their price first, then the ones still waiting
  const [palerts, setPalerts] = useState<PriceAlert[]>([])
  useEffect(() => {
    if (mode !== 'home') return
    let off = false
    const load = () => api.priceAlerts().then((r) => { if (!off) setPalerts(r) }).catch(() => {})
    load()
    const t = window.setInterval(load, 10000)
    return () => { off = true; window.clearInterval(t) }
  }, [])
  const fiiD = useDeals('fii', mode === 'spikes', recQ, setRecQ), diiD = useDeals('dii', mode === 'spikes', recQ, setRecQ)
  const recItem = (sym: string): HomeItem => {
    const q = recQ[sym], us = isUs(sym)
    return { symbol: sym, name: short(sym), unit: us ? 'US stock' : exchangeOf(sym), ok: !!q?.ok && q.price !== undefined, price: q?.price ?? null, change: q?.change ?? null, change_pct: q?.change_pct ?? null,
      in_watchlist: inWl.has(sym), cur: us ? '$' : '₹' }
  }
  const spikeItem = (sym: string): HomeItem | undefined => {
    const o = spikes?.find((x) => x.symbol === sym)
    return o ? { symbol: o.symbol, name: short(o.symbol), unit: exchangeOf(o.symbol), ok: true, price: o.price, change: o.price - o.price / (1 + o.change_pct / 100), change_pct: o.change_pct, in_watchlist: inWl.has(sym) || o.in_watchlist, cur: '₹' } : undefined
  }
  const pickCur = (v: boolean) => { setUsd(v); localStorage.setItem('ls-home-usd', v ? '1' : '0'); setViewing('') }

  useEffect(() => {
    let off = false
    if (mode !== 'home') return
    const load = () => api.home().then((r) => { if (!off) { setGroups(r.groups); setErr('') } }).catch((e) => { if (!off) setErr((e as Error).message) })
    load()
    const t = window.setInterval(load, 15000)
    return () => { off = true; window.clearInterval(t) }
  }, [])

  // a commodity in US dollars is the dollar future from Yahoo; everything else is shown as it is
  const show = (i: HomeItem): HomeItem => (usd && i.usd ? { ...i, ...i.usd, cur: '$', inr: null, contract: '', source: 'Yahoo, ~10 min delayed', ok: i.usd.ok } : i)
  const shown = groups?.flatMap((g) => g.items).map(show).find((i) => i.symbol === viewing) ?? (recent.includes(viewing) || palerts.some((a) => a.symbol === viewing) ? recItem(viewing) : spikeItem(viewing) ?? (fiiD.fiiRows.some((r) => r.symbol === viewing) || diiD.fiiRows.some((r) => r.symbol === viewing) ? recItem(viewing) : undefined))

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

  const alertsSection = palerts.length > 0 && (
    <section className="homegroup">
      <h3>Alerts<span className="muted"> · stocks that reached your reminder price{palerts.some((a) => a.status === 'hit') ? '' : ' (none yet, waiting)'}</span></h3>
      <div className="recwrap">
        <button className="recarrow l" aria-label="Scroll left" title="Scroll left" onClick={() => slide(-1, alertRow)}><i>‹</i></button>
        <div className="homecards hscroll" ref={alertRow}>
          {palerts.map((a) => {
            const hit = a.status === 'hit', cur = isUs(a.symbol) ? '$' : '₹', px = a.now ?? a.hit_price
            const away = a.now ? ((a.now - a.price) / a.price) * 100 : null
            return (
              <div key={a.id} role="button" tabIndex={0} className={`homecard alertcard ${hit ? '' : 'wait'}`} title={`Open the ${short(a.symbol)} chart${a.note ? ` · ${a.note}` : ''}`}
                onClick={() => { setAddErr(''); setViewing(a.symbol) }} onKeyDown={(e) => e.key === 'Enter' && setViewing(a.symbol)}>
                <button className="hcdel" title={hit ? 'Dismiss this alert' : 'Delete this reminder'} aria-label="Delete" onClick={(e) => { e.stopPropagation(); setPalerts((c) => c.filter((x) => x.id !== a.id)); api.deletePriceAlert(a.id).catch(() => {}) }}>×</button>
                <span className="hcname">{short(a.symbol)}{inWl.has(a.symbol) ? <span className="hcin"> ✓</span> : <span className="hcnew"> + add</span>}</span>
                <b className="hcprice">{px != null ? `${cur}${fmt(px)}` : '—'}</b>
                <span className="alerttag">{hit ? '🔔 Reached' : 'Waiting'} · {cur}{fmt(a.price)}{a.tol ? ` ± ${fmt(a.tol)}` : ''}</span>
                <span className="muted hcunit">{hit ? (a.note || 'Time to look at this stock') : `${away == null ? 'No price now' : `${Math.abs(away).toFixed(1)}% ${away >= 0 ? 'above' : 'below'}`}${a.note ? ` · ${a.note}` : ''}`}</span>
              </div>
            )
          })}
        </div>
        <button className="recarrow r" aria-label="Scroll right" title="Scroll right" onClick={() => slide(1, alertRow)}><i>›</i></button>
      </div>
    </section>
  )

  const recentSection = recent.length > 0 && (
        <section className="homegroup">
          <h3>Recently viewed<span className="muted"> · stocks whose charts you opened</span>
            <button className="linkbtn clearrec" onClick={() => { clearRecent(); setRecent([]) }} title="Forget this list">Clear</button>
          </h3>
          <div className="recwrap">
            <button className="recarrow l" aria-label="Scroll left" title="Scroll left" onClick={() => slide(-1)}><i>‹</i></button>
            <div className="homecards hscroll" ref={recRow}>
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
            <button className="recarrow r" aria-label="Scroll right" title="Scroll right" onClick={() => slide(1)}><i>›</i></button>
          </div>
          {recent.length > 3 && <button className="linkbtn viewall" onClick={() => setAllOpen(true)}>View all {recent.length} →</button>}
        </section>
  )

  const spikeSection = (
    <section className="homegroup">
      <h3>Volume spikes<span className="muted"> · volume at least {SPIKE_X}× the usual</span></h3>
      <div className="spikedays" role="group" aria-label="Day of the spike">
        {SPIKE_DAYS.map(([d, l]) => <button key={d} className={spikeDay === d ? 'on' : ''} aria-pressed={spikeDay === d} onClick={() => setSpikeDay(d)}>{l}</button>)}
      </div>
      <div className="spikedays spikeside" role="group" aria-label="Buying or selling volume">
        {([['all', 'All'], ['buy', 'Buy volume'], ['sell', 'Sell volume']] as const).map(([k, l]) => <button key={k} className={`${k} ${spikeSide === k ? 'on' : ''}`} aria-pressed={spikeSide === k} title={k === 'buy' ? 'Volume spike on a green (rising) day: buyers in control' : k === 'sell' ? 'Volume spike on a red (falling) day: sellers in control' : 'Every spike'} onClick={() => setSpikeSide(k)}>{l}</button>)}
      </div>
      {!spikes && !spikeErr && <div className="muted spikenote">Scanning stocks…</div>}
      {spikeErr && <div className="muted spikenote">Could not load the volume scan right now.</div>}
      {spikes && spikeRows.length === 0 && <div className="muted spikenote">No stock had {spikeSide === 'buy' ? 'a buying' : spikeSide === 'sell' ? 'a selling' : 'a'} volume spike {spikeDay < 0 ? 'in the last 4 days' : spikeDay === 0 ? 'today' : `${spikeDay} day${spikeDay > 1 ? 's' : ''} ago`}.</div>}
      {spikeRows.length > 0 && (
        <div className="homecards">
          {spikeRows.map(({ o, r, up, ago }) => (
            <button key={o.symbol} className="homecard" onClick={() => { setAddErr(''); setViewing(o.symbol) }} title={`Open the ${short(o.symbol)} chart`}>
              <span className="hcname">{short(o.symbol)}<span className="exch">{exchangeOf(o.symbol)}</span>{o.in_watchlist || inWl.has(o.symbol) ? <span className="hcin"> ✓</span> : <span className="hcnew"> + add</span>}</span>
              <b className="hcprice">₹{fmt(o.price)}</b>
              <span className={`hcchg ${cls(o.change_pct)}`}>{o.change_pct >= 0 ? '▲ +' : '▼ '}{o.change_pct.toFixed(2)}%</span>
              <span className={`spikex ${up ? 'up' : 'dn'}`}>{r.toFixed(1)}× {up ? 'buy' : 'sell'} volume{spikeDay < 0 ? ` · ${ago === 0 ? 'today' : `${ago}d ago`}` : ''}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )

  const dealsSection = (who: 'fii' | 'dii', d: ReturnType<typeof useDeals>) => {
    const { fii, fiiErr, fiiDay, setFiiDay, fiiSide, setFiiSide, fiiDates, fiiRows } = d
    const W = who.toUpperCase()
    return (
    <section className="homegroup">
      <h3>{W} volume spikes<span className="muted"> · large deals by {who === 'fii' ? 'foreign funds' : 'Indian funds, insurers and banks'}</span></h3>
      <div className="spikedays" role="group" aria-label="Day of the deals">
        <button className={fiiDay < 0 ? 'on' : ''} aria-pressed={fiiDay < 0} onClick={() => setFiiDay(-1)}>All 4 days</button>
        {fiiDates.map((d, i) => <button key={d} className={fiiDay === i ? 'on' : ''} aria-pressed={fiiDay === i} title={fii?.days.some((x) => x.date === d) ? undefined : 'No deals saved for this day yet'} onClick={() => setFiiDay(i)}>{dayLabel(d, i)}</button>)}
      </div>
      <div className="spikedays spikeside" role="group" aria-label="Foreign funds buying or selling">
        {([['all', 'All'], ['buy', `${W} buying`], ['sell', `${W} selling`]] as const).map(([k, l]) => <button key={k} className={`${k} ${fiiSide === k ? 'on' : ''}`} aria-pressed={fiiSide === k} onClick={() => setFiiSide(k)}>{l}</button>)}
      </div>
      {!fii && !fiiErr && <div className="muted spikenote">Loading deals…</div>}
      {fiiErr && <div className="muted spikenote">Could not load the deal files from NSE right now.</div>}
      {fii && fiiRows.length === 0 && fiiDay >= 0 && !fii.days.some((x) => x.date === fiiDates[fiiDay]) && <div className="muted spikenote">No deals saved for this day yet: the app saves each day's NSE file when it is opened.</div>}
      {fii && (fiiDay < 0 || fii.days.some((x) => x.date === fiiDates[fiiDay])) && fiiRows.length === 0 && <div className="muted spikenote">No {fiiSide === 'buy' ? `${W} buying` : fiiSide === 'sell' ? `${W} selling` : `${W} deals`} on this day.</div>}
      {fiiRows.length > 0 && (
        <div className="homecards">
          {fiiRows.map((r) => {
            const q = recQ[r.symbol]
            return (
              <button key={r.symbol + r.side} className="homecard" onClick={() => { setAddErr(''); setViewing(r.symbol) }} title={r.clients.join(', ') + (r.n_clients > r.clients.length ? ' …' : '')}>
                <span className="hcname">{short(r.symbol)}{inWl.has(r.symbol) ? <span className="hcin"> ✓</span> : <span className="hcnew"> + add</span>}</span>
                <b className="hcprice">{q?.ok && q.price !== undefined ? `₹${fmt(q.price)}` : q ? '—' : '…'}</b>
                <span className="hcchg muted">{qtyTxt(r.qty)} sh @ ₹{fmt(r.price)}</span>
                <span className={`spikex ${r.side === 'buy' ? 'up' : 'dn'}`}>{W} net {r.side === 'buy' ? 'bought' : 'sold'} ₹{r.value_cr.toLocaleString('en-IN')} Cr</span>
              </button>
            )
          })}
        </div>
      )}
      <div className="muted spikenote">From NSE bulk and block deal files: large trades only, and funds are recognised by name, so treat it as a guide. Earlier days appear as the app saves each day.</div>
    </section>
  )
  }


  return (
    <div className="page homepage">
      <h2>{mode === 'spikes' ? 'Volume spikes' : 'Home'}</h2>
      {mode === 'spikes' && <div className="muted spikenote">Where the volume is: unusual trading volume, and large deals by foreign (FII) and Indian (DII) institutions.</div>}
      {err && <div className="banner" role="alert">{err}</div>}
      {mode === 'home' && !groups && !err && <div className="muted">Loading…</div>}
      {mode === 'home' && groups && [...groups].sort((a, b) => Number(b.id === 'commodities') - Number(a.id === 'commodities')).map((g) => (
        <Fragment key={g.id}>
        <section className="homegroup">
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
        {g.id === 'currencies' && <>{mode === 'home' && <PulseStrip />}{alertsSection}{recentSection}</>}
        </Fragment>
      ))}
      {mode === 'home' && (!groups || !groups.some((g) => g.id === 'currencies')) && <><PulseStrip />{alertsSection}{recentSection}</>}
      {mode === 'spikes' && <>{spikeSection}{dealsSection('fii', fiiD)}{dealsSection('dii', diiD)}</>}
      {allOpen && (
        <div className="modalback" onClick={() => setAllOpen(false)}>
          <div className="modalbox recall" role="dialog" aria-label="Recently viewed" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead"><b>Recently viewed</b><button className="iconbtn" title="Close" onClick={() => setAllOpen(false)}>✕</button></div>
            <div className="homecards">
              {recent.map(recItem).map((i) => (
                <button key={i.symbol} className="homecard" onClick={() => { setAllOpen(false); setAddErr(''); setViewing(i.symbol) }}>
                  <span className="hcname">{i.name}{i.in_watchlist ? <span className="hcin"> ✓</span> : <span className="hcnew"> + add</span>}</span>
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
          </div>
        </div>
      )}
      {shown && (
        <ChartPopup symbol={shown.symbol} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => { setViewing(''); setRecent(getRecent()) }}
          header={<span className="muted">{shown.ok && shown.price !== null && <><b className={`hdrprice ${cls(shown.change_pct)}`}>{shown.cur ?? ''}{fmt(shown.price)}</b>{shown.change_pct !== null && <span className={cls(shown.change_pct)}> {shown.change_pct >= 0 ? '▲ +' : '▼ '}{shown.change_pct.toFixed(2)}%</span>} · </>}{shown.name !== short(shown.symbol) && `${shown.name} · `}{shown.unit}{shown.contract && ` · ${shown.contract}`}{shown.inr && ` · ≈ ₹${fmt(shown.inr.price)} ${shown.inr.unit}`}</span>}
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
