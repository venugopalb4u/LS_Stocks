import { useEffect, useState, type MutableRefObject } from 'react'
import StockLogo from './StockLogo'
import { api, FieldErrors, type Candles, type Holding, type SellTrigger, type StockHit } from './api'
import ChartPopup from './ChartPopup'
import PortfolioInsights from './PortfolioInsights'
import BrokerPortfolio from './BrokerPortfolio'
import { access } from './auth'
import type { Theme } from './theme'
import { cls, fmt, short } from './util'

const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10) // IST
const blank = (symbol = '', price = '') => ({ symbol, qty: '', price, bought_on: today() })
export interface BuyPrefill { symbol: string; price?: number; at?: number }

type SortKey = 'symbol' | 'qty' | 'avg' | 'price' | 'cost' | 'value' | 'day' | 'gain' | 'trend'
const COLUMNS: [SortKey, string][] = [['symbol', 'Stock'], ['qty', 'Qty'], ['avg', 'Buy price'], ['price', 'Now'], ['cost', 'Invested'], ['value', 'Value'], ['day', 'Today'], ['gain', 'Profit / loss'], ['trend', 'Trend']]
const TREND_RANK: Record<string, number> = { Down: 0, Sideways: 1, Up: 2 }
const savedSort = (): { key: SortKey; dir: 1 | -1 } | null => {
  try {
    const s = JSON.parse(localStorage.getItem('ls-pf-sort') ?? 'null')
    return s && COLUMNS.some(([k]) => k === s.key) ? s : null
  } catch { return null }
}

/** Record what you bought (nothing is ordered with the broker) and follow each stock's profit and trend. */
export default function PortfolioPage({ prefill, onOpen, onCheck, theme, marketOpen, cache }: {
  prefill: BuyPrefill | null; onOpen: (s: string) => void; onCheck: (symbol: string, price?: number) => void // opens the pre-buy checklist
  theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [open, setOpen] = useState<string[]>([]) // stocks whose individual buys are shown (ⓘ)
  const toggle = (s: string) => setOpen((o) => (o.includes(s) ? o.filter((x) => x !== s) : [...o, s]))
  const [viewing, setViewing] = useState('') // symbol whose chart window is open
  const [rows, setRows] = useState<Holding[] | null>(null)
  const [form, setForm] = useState(() => blank(prefill?.symbol, prefill?.price ? String(prefill.price) : ''))
  const [editId, setEditId] = useState<number | null>(null)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [formErr, setFormErr] = useState('')
  const [hits, setHits] = useState<StockHit[]>([])
  const [typing, setTyping] = useState(false)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [sort, setSort] = useState(savedSort)
  // first click: names A to Z, numbers largest first; the next click reverses
  const sortBy = (key: SortKey) => {
    const next = { key, dir: (sort?.key === key ? -sort.dir : key === 'symbol' ? 1 : -1) as 1 | -1 }
    setSort(next)
    localStorage.setItem('ls-pf-sort', JSON.stringify(next))
  }

  const load = () => api.portfolio().then((r) => { setRows(r); setFormErr('') }).catch((e) => setFormErr((e as Error).message))
  useEffect(() => { load(); const t = window.setInterval(load, 60000); return () => window.clearInterval(t) }, [])

  useEffect(() => {
    const q = form.symbol.trim()
    if (!typing || !q) { setHits([]); return }
    const t = window.setTimeout(() => api.searchStocks(q).then(setHits).catch(() => setHits([])), 200)
    return () => window.clearTimeout(t)
  }, [form.symbol, typing])

  const set = (k: keyof ReturnType<typeof blank>, v: string) => { setForm((f) => ({ ...f, [k]: v })); setErrs((e) => ({ ...e, [k]: '' })) }
  const reset = () => { setForm(blank()); setEditId(null); setErrs({}); setFormErr(''); setTyping(false) }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setFormErr('')
    try {
      if (editId === null) await api.addBuy(form)
      else await api.updateBuy(editId, form)
      reset(); await load()
    } catch (ex) {
      if (ex instanceof FieldErrors) setErrs(ex.errors)
      else setFormErr((ex as Error).message)
    } finally { setBusy(false) }
  }
  async function remove(id: number) {
    if (confirm !== id) { setConfirm(id); return }
    try { await api.deleteBuy(id); setConfirm(null); if (editId === id) reset(); await load() } catch (e) { setFormErr((e as Error).message) }
  }

  // one block per stock: the total and average price, then each buy
  const groups = Object.entries((rows ?? []).reduce<Record<string, Holding[]>>((m, r) => { (m[r.symbol] ??= []).push(r); return m }, {}))
    .map(([symbol, lots]) => {
      const qty = lots.reduce((a, l) => a + l.qty, 0), cost = lots.reduce((a, l) => a + l.qty * l.price, 0)
      const price = lots[0].price_now
      const prev = lots[0].prev_close
      const day = price === null || prev === null ? null : (price - prev) * qty // today's change on everything you hold
      return { symbol, lots, qty, cost, avg: cost / qty, price, prev, day, trend: lots[0].trend, value: price === null ? null : price * qty }
    })
  if (sort) {
    const at = (g: (typeof groups)[number]) =>
      sort.key === 'symbol' ? short(g.symbol)
        : sort.key === 'gain' ? (g.value === null ? null : g.value - g.cost)
          : sort.key === 'trend' ? TREND_RANK[g.trend ?? ''] ?? null
            : g[sort.key]
    groups.sort((a, b) => {
      const x = at(a), y = at(b)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1 // missing values stay at the bottom
      return (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)) * sort.dir
    })
  }
  // sell triggers (top of the channel, heavy red volume, overbought RSI turning down, a broken higher low) for every stock you hold
  const [sells, setSells] = useState<Record<string, SellTrigger[]>>({})
  const heldKey = Array.from(new Set((rows ?? []).map((r) => r.symbol))).sort().join(',')
  useEffect(() => {
    if (!heldKey || access.edu) return
    let off = false
    const go = () => api.stockCheck(heldKey.split(',')).then((r) => { if (!off) setSells(Object.fromEntries(Object.entries(r).map(([s, a]) => [s, a.sell ?? []]))) }).catch(() => {})
    go()
    const t = window.setInterval(go, 300000)
    return () => { off = true; window.clearInterval(t) }
  }, [heldKey])
  const alerting = groups.filter((g) => (sells[g.symbol] ?? []).length > 0)
  const priced = groups.filter((g) => g.value !== null)
  const invested = priced.reduce((a, g) => a + g.cost, 0), value = priced.reduce((a, g) => a + (g.value ?? 0), 0)
  const today_ = priced.reduce((a, g) => a + (g.day ?? 0), 0), before = value - today_ // value at the previous close
  const pl = (v: number, base: number) => `${v >= 0 ? '+' : ''}${fmt(v)} (${v >= 0 ? '+' : ''}${((v / base) * 100).toFixed(2)}%)`
  const field = (k: 'qty' | 'price' | 'bought_on', label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">
      <span className="flabel">{label}</span>
      <input {...props} className={errs[k] ? 'bad' : ''} value={form[k]} onChange={(e) => set(k, e.target.value)} />
      {errs[k] && <span className="fielderr">{errs[k]}</span>}
    </label>
  )

  const shown = groups.find((g) => g.symbol === viewing)

  return (
    <div className="page portfolio">
      <h2>Portfolio</h2>
      <div className="muted">Record the shares you bought. Your average buy price is drawn as a line on each stock's chart. This does not place any order with your broker.</div>

      <form className="pfform" onSubmit={save} noValidate>
        <label className="field pfsym">
          <span className="flabel">Stock</span>
          <input className={errs.symbol ? 'bad' : ''} value={short(form.symbol)} placeholder="e.g. KEI" disabled={editId !== null} autoComplete="off"
            onChange={(e) => { setTyping(true); set('symbol', e.target.value) }} onBlur={() => window.setTimeout(() => setTyping(false), 200)} />
          {typing && hits.length > 0 && (
            <ul className="suggest pfsuggest">
              {hits.filter((h) => h.kind !== 'index').slice(0, 6).map((h) => (
                <li key={h.symbol} onMouseDown={() => { set('symbol', h.symbol); setTyping(false) }}><span className="sugtext"><span className="sugsym"><b>{short(h.symbol)}</b>{h.exch && <span className="exch">{h.exch}</span>}</span><span className="muted sname">{h.name}</span></span></li>
              ))}
            </ul>
          )}
          {errs.symbol && <span className="fielderr">{errs.symbol}</span>}
        </label>
        {field('qty', 'Quantity (shares)', { inputMode: 'numeric' })}
        {field('price', 'Buy price per share', { inputMode: 'decimal' })}
        {field('bought_on', 'Buy date', { type: 'date', max: today() })}
        <div className="pfbtns">
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : editId === null ? 'Add to portfolio' : 'Save changes'}</button>
          {(editId !== null || form.symbol) && <button type="button" onClick={reset}>Cancel</button>}
        </div>
      </form>
      {formErr && <div className="fielderr">{formErr}</div>}

      {!rows && !formErr && <div className="muted pad">Loading your portfolio…</div>}
      {rows && groups.length === 0 && <div className="muted pad">Nothing in your portfolio yet. Add one above, or use “+ Add” above any chart.</div>}
      {alerting.length > 0 && (
        <div className="sellbanner" role="alert">
          <b>Sell triggers</b> <span className="muted">reasons to think about booking profit or protecting what you have. Click a stock to see its chart.</span>
          <ul>
            {alerting.map((g) => (
              <li key={g.symbol}>
                <button className="linklike" onClick={() => onOpen(g.symbol)}><b>{short(g.symbol)}</b></button>
                {g.value !== null && <span className={cls(g.value - g.cost)}> {pl(g.value - g.cost, g.cost)}</span>}
                {sells[g.symbol].map((t) => <div key={t.key} className={`sellitem ${t.level}`}>{t.level === 'danger' ? '⛔' : '⚠'} {t.text}</div>)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {groups.length > 0 && (
        <>
          <div className="stats">
            <div><span className="muted">Invested</span><b>{fmt(invested)}</b></div>
            <div><span className="muted">Current value</span><b>{fmt(value)}</b></div>
            <div><span className="muted">Profit / loss</span><b className={cls(value - invested)}>{invested ? pl(value - invested, invested) : '–'}</b></div>
            <div title="Change since the previous day's close"><span className="muted">{today_ >= 0 ? "Today's gain" : "Today's loss"}</span><b className={cls(today_)}>{before ? pl(today_, before) : '–'}</b></div>
          </div>
          <table className="grid rank">
            <thead><tr>
              {COLUMNS.map(([key, label]) => (
                <th key={key} aria-sort={sort?.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className={`thsort ${sort?.key === key ? 'on' : ''}`} title={`Sort by ${label}`} onClick={() => sortBy(key)}>
                    {label}<span aria-hidden="true">{sort?.key === key ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span>
                  </button>
                </th>
              ))}
              <th />
            </tr></thead>
            {groups.map((g) => (
              <tbody key={g.symbol}>
                <tr className="pfstock" onClick={() => onOpen(g.symbol)} title="Open the chart with your buy price">
                  <td className="pfname"><StockLogo symbol={g.symbol} /><b>{short(g.symbol)}</b>{' '}
                    <button className={`pfinfo ${open.includes(g.symbol) ? 'on' : ''}`} aria-expanded={open.includes(g.symbol)} title={`${open.includes(g.symbol) ? 'Hide' : 'Show'} buy details, edit and delete (${g.lots.length} ${g.lots.length === 1 ? 'buy' : 'buys'})`}
                      onClick={(e) => { e.stopPropagation(); toggle(g.symbol); setConfirm(null) }}>ⓘ</button> <button className="pfchart" title="Clean chart with your buy price" onClick={(e) => { e.stopPropagation(); setViewing(g.symbol) }}>📈 Chart</button>
                    {(sells[g.symbol] ?? []).length > 0 && (() => { const s = sells[g.symbol], danger = s.some((t) => t.level === 'danger'); return <span className={`sellbadge ${danger ? 'danger' : 'warn'}`} title={s.map((t) => t.text).join('\n')}>{danger ? '⛔ Trend broken' : '⚠ Book profit?'}</span> })()}</td><td><b>{g.qty}</b></td>
                  <td><b>{fmt(g.avg)}</b>{g.lots.length > 1 && <div className="muted nm">average</div>}</td>
                  <td>{fmt(g.price ?? undefined)}</td><td>{fmt(g.cost)}</td><td>{fmt(g.value ?? undefined)}</td>
                  <td className={g.day === null ? '' : cls(g.day)}>{g.day === null || g.prev === null ? '–' : pl(g.day, g.prev * g.qty)}</td>
                  <td className={g.value === null ? '' : cls(g.value - g.cost)}>{g.value === null ? '–' : pl(g.value - g.cost, g.cost)}</td>
                  <td className={g.trend === 'Up' ? 'up' : g.trend === 'Down' ? 'down' : 'muted'} title="Price against its 20 and 50 day averages">{g.trend === 'Up' ? '▲ Up' : g.trend === 'Down' ? '▼ Down' : g.trend ?? '–'}</td>
                  <td><button title="Add more of this stock to your portfolio" onClick={(e) => { e.stopPropagation(); onCheck(g.symbol, g.price ?? undefined) }}>Add more</button></td>
                </tr>
                {open.includes(g.symbol) && g.lots.map((l) => (
                  <tr key={l.id} className="pflot">
                    <td className="muted">bought {l.bought_on}</td><td>{l.qty}</td><td>{fmt(l.price)}</td><td /><td>{fmt(l.qty * l.price)}</td><td /><td />
                    <td className={g.price === null ? '' : cls(g.price - l.price)}>{g.price === null ? '' : pl((g.price - l.price) * l.qty, l.price * l.qty)}</td><td />
                    <td>
                      <button onClick={() => { setEditId(l.id); setForm({ symbol: l.symbol, qty: String(l.qty), price: String(l.price), bought_on: l.bought_on }); setErrs({}) }}>Edit</button>{' '}
                      <button onClick={() => remove(l.id)}>{confirm === l.id ? 'Confirm delete' : 'Delete'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          {!access.edu && <PortfolioInsights onOpen={onOpen} slices={priced.map((g) => ({ symbol: g.symbol, value: g.value ?? 0, gain: (g.value ?? 0) - g.cost, gainPct: (((g.value ?? 0) - g.cost) / g.cost) * 100 }))} />}
        </>
      )}
      {shown && (
        <ChartPopup symbol={shown.symbol} startClean theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setViewing('')}
          header={<>
            <span className="muted">Bought {shown.qty} @ {fmt(shown.avg)}</span>
            {shown.value !== null && <span className={cls(shown.value - shown.cost)}>{pl(shown.value - shown.cost, shown.cost)}</span>}
          </>}
          actions={<button className="idbtn open" onClick={() => onOpen(shown.symbol)}>Open full chart</button>} />
      )}
      {!access.edu && <BrokerPortfolio onOpen={onOpen} />}
    </div>
  )
}
