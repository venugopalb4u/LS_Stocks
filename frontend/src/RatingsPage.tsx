import { useEffect, useMemo, useState, type MutableRefObject } from 'react'
import { api, type BrokerCall, type Candles, type WatchList } from './api'
import ChartPopup from './ChartPopup'
import { useBackClose } from './backNav'
import type { Theme } from './theme'
import { fmt, short } from './util'

const ago = (iso: string) => { const h = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 36e5)); return h < 1 ? 'just now' : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago` }

/** One brokerage call as a row: used by the Ratings page and by a stock's Ratings tab. */
export function CallRow({ c, onOpen, showStock = true, favs, inWl, onFav, onAdd }: { c: BrokerCall; onOpen?: (s: string) => void; showStock?: boolean; favs?: string[]; inWl?: Set<string>; onFav?: (s: string) => void; onAdd?: (s: string) => void }) {
  return (
    <li className="callrow">
      <div className="callhead">
        <span className={`rtag ${c.rating.toLowerCase()}`}>{c.action && c.action !== 'Reiterates' && c.action !== 'Initiates' ? `${c.action} · ` : ''}{c.rating}</span>
        <b className="callbroker">{c.broker}</b>
        {showStock && c.symbol && (
          <span className="callstock">
            <button className="linkbtn callsym" onClick={() => onOpen?.(c.symbol!)} title="Open the chart">{c.name ?? short(c.symbol)}<small> {short(c.symbol)}</small></button>
            {onFav && <button className={`callico fav ${favs?.includes(c.symbol) ? 'on' : ''}`} aria-pressed={!!favs?.includes(c.symbol)} title={favs?.includes(c.symbol) ? 'Remove from favourites' : 'Add to favourites'} onClick={() => onFav(c.symbol!)}>{favs?.includes(c.symbol) ? '★' : '☆'}</button>}
            {onAdd && (inWl?.has(c.symbol)
              ? <span className="callico in" title="Already in a watchlist">✓</span>
              : <button className="callico add" title="Add to a watchlist" onClick={() => onAdd(c.symbol!)}>+</button>)}
          </span>
        )}
        {showStock && !c.symbol && c.roundup && <span className="muted">top picks</span>}
        {c.target && <span className="calltgt">Target ₹{fmt(c.target)}</span>}
        {c.upside !== null && <span className={`callup ${c.upside >= 0 ? 'up' : 'dn'}`}>{c.upside >= 0 ? '+' : ''}{c.upside}% {c.upside >= 0 ? 'upside' : 'downside'}</span>}
        <span className="muted callwhen">{ago(c.published)}</span>
      </div>
      <a href={c.link} target="_blank" rel="noreferrer" className="calltitle">{c.title}</a>
      <div className="muted callsrc">{c.source}{c.also ? ` · +${c.also} more ${c.also === 1 ? 'story' : 'stories'} on this call` : ''}</div>
    </li>
  )
}

/** Brokerage ratings read from news headlines: who rates what Buy / Hold / Sell, with the target and upside they quote. */
export default function RatingsPage({ lists, favs, onFav, onAdded, theme, marketOpen, cache }: {
  lists: WatchList[]; favs: string[]; onFav: (s: string) => void; onAdded: () => Promise<void> | void
  theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [viewing, setViewing] = useState('')
  const [pick, setPick] = useState('') // the stock waiting for a watchlist to be chosen
  const [inWl, setInWl] = useState<Set<string>>(new Set())
  const [addErr, setAddErr] = useState('')
  useBackClose(!!pick, () => setPick(''))
  useEffect(() => { setInWl(new Set(lists.flatMap((l) => l.symbols))) }, [lists])
  const add = async (symbol: string, listId: number) => {
    setAddErr('')
    try { await api.add(symbol, listId); setInWl((c) => new Set(c).add(symbol)); setPick(''); await onAdded() } catch (e) { setAddErr((e as Error).message) }
  }
  const askAdd = (symbol: string) => { if (lists.length === 1) void add(symbol, lists[0].id); else { setAddErr(''); setPick(symbol) } }
  const [items, setItems] = useState<BrokerCall[] | null>(null)
  const [brokers, setBrokers] = useState<string[]>([])
  const [err, setErr] = useState(false)
  const [broker, setBroker] = useState('')
  const [rating, setRating] = useState<'all' | 'Buy' | 'Hold' | 'Sell' | 'Upgrade'>('all')
  const [q, setQ] = useState('')
  const [withTarget, setWithTarget] = useState(false) // only calls that quote a target price or an upside
  useEffect(() => { let off = false; api.ratings().then((r) => { if (!off) { setItems(r.items); setBrokers(r.brokers) } }).catch(() => { if (!off) setErr(true) }); return () => { off = true } }, [])
  const shown = useMemo(() => (items ?? []).filter((c) =>
    (!broker || c.broker === broker) && (!withTarget || !!c.target || c.upside !== null) && (rating === 'all' || (rating === 'Upgrade' ? c.action === 'Upgrade' : c.rating === rating)) &&
    (!q.trim() || `${c.title} ${c.symbol ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [items, broker, rating, q, withTarget])
  const active = brokers.filter((b) => items?.some((c) => c.broker === b))
  return (
    <div className="page ratingspage">
      <h2>Ratings</h2>
      <div className="muted spikenote">Brokerage calls (Buy / Hold / Sell, target price, upside) from firms such as Motilal Oswal, JM Financial, ICICI Securities, Jefferies and Nuvama. They are read from recent news headlines, so treat them as a guide and open the story to confirm.</div>
      <div className="spikedays" role="group" aria-label="Rating">
        {(['all', 'Buy', 'Hold', 'Sell', 'Upgrade'] as const).map((k) => <button key={k} className={`${k.toLowerCase()} ${rating === k ? 'on' : ''}`} aria-pressed={rating === k} onClick={() => setRating(k)}>{k === 'all' ? 'All ratings' : k === 'Upgrade' ? 'Upgrades' : k}</button>)}
      </div>
      <label className="withtarget"><input type="checkbox" checked={withTarget} onChange={(e) => setWithTarget(e.target.checked)} /> Only calls with a target or upside</label>
      <div className="brokerchips" role="group" aria-label="Brokerage">
        <button className={!broker ? 'on' : ''} onClick={() => setBroker('')}>All firms</button>
        {active.map((b) => <button key={b} className={broker === b ? 'on' : ''} aria-pressed={broker === b} onClick={() => setBroker(broker === b ? '' : b)}>{b}</button>)}
      </div>
      <input className="ratingsearch" placeholder="Search a stock or word" value={q} onChange={(e) => setQ(e.target.value)} />
      {!items && !err && <div className="muted spikenote">Reading the latest brokerage calls…</div>}
      {err && <div className="muted spikenote">Could not load the ratings right now.</div>}
      {items && shown.length === 0 && <div className="muted spikenote">No calls match this filter.</div>}
      <ul className="calls">{shown.map((c) => <CallRow key={c.link + c.broker} c={c} onOpen={setViewing} favs={favs} inWl={inWl} onFav={onFav} onAdd={askAdd} />)}</ul>
      {pick && (
        <div className="modalback" onClick={() => setPick('')}>
          <div className="modalbox pickbox" role="dialog" aria-label="Choose a watchlist" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead"><b>Add {short(pick)} to…</b><button className="iconbtn" title="Close" onClick={() => setPick('')}>✕</button></div>
            <ul className="picklist">
              {lists.map((l) => (
                <li key={l.id}><button onClick={() => add(pick, l.id)} disabled={l.symbols.includes(pick)}>{l.name}<span className="muted"> {l.symbols.length} stocks{l.symbols.includes(pick) ? ' · already here' : ''}</span></button></li>
              ))}
            </ul>
            {addErr && <div className="fielderr">{addErr}</div>}
          </div>
        </div>
      )}
      {viewing && (
        <ChartPopup symbol={viewing} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setViewing('')}
          header={<span className="muted">{items?.find((c) => c.symbol === viewing)?.name ?? ''}</span>}
          actions={<>
            <button className={`idbtn ${favs.includes(viewing) ? 'open' : ''}`} aria-pressed={favs.includes(viewing)} onClick={() => onFav(viewing)}>{favs.includes(viewing) ? '★ Favourite' : '☆ Favourite'}</button>
            {inWl.has(viewing) ? <span className="muted">✓ In watchlist</span> : <button className="idbtn" onClick={() => askAdd(viewing)}>+ Add to watchlist</button>}
          </>} />
      )}
    </div>
  )
}
