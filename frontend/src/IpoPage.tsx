import { useEffect, useMemo, useState, type MutableRefObject } from 'react'
import { api, type Candles, type Ipo, type IpoCall, type IpoResp, type IpoStatus } from './api'
import { access, getProfile, isSubscriber } from './auth'
import ChartPopup from './ChartPopup'
import StockLogo from './StockLogo'
import IpoCompare from './IpoCompare'
import IpoFilters, { PERIODS, DEFAULT_IPO_FILTER, activeIpoLabels, inPeriod, loadIpoFilter, passesIpo, saveIpoFilter, type IpoFilter, type Period } from './IpoFilters'
import { CALL_SHORT, STRUCT_CHIPS, callClass, type StructCall } from './structure'
import type { Theme } from './theme'
import { useStructures } from './useStructures'
import { fmt } from './util'

const TABS: [IpoStatus, string][] = [['open', 'Open now'], ['upcoming', 'Upcoming'], ['closed', 'Listing soon'], ['listed', 'Listed']]
const TAB_HELP: Record<IpoStatus, string> = {
  open: 'You can apply today. Subscription is updated through the day: the figures that count are the final-day ones, and retail bids often arrive last.',
  upcoming: 'Announced by NSE but not open yet. Dates and the price band are set by the company and can still change.',
  closed: 'Bidding is over and the shares are not trading yet. Allotment comes first; listing is usually the third working day after the close.',
  listed: 'Trading on NSE. Listing gain is the opening price against the issue price; Now is the latest price against it. Use Compare to put two or three side by side.',
}
const CALLS: [IpoCall, string, string][] = [
  ['strong', 'Holding strong', 'At least 15% over the issue price and within 6% of its high since listing.'],
  ['dip', 'Pullback', '12% or more under its high since listing, still above the issue price, or just under it.'],
  ['below', 'Below issue', 'Trading under the issue price: an applicant is at a loss. These are the ones to study for a recovery, or to avoid.'],
  ['steady', 'Steady', 'Above the issue price without a big run or a big fall.'],
]
const CALL_NAME = Object.fromEntries(CALLS.map(([k, l]) => [k, l])) as Record<IpoCall, string>
type Sort = 'default' | 'gain' | 'ret' | 'pull' | 'sub' | 'az' | 'price_lo' | 'price_hi'
const SORTS: [Sort, string][] = [['default', 'Newest first (default)'], ['gain', 'Listing gain, high to low'], ['ret', 'Now vs issue, high to low'], ['pull', 'Deepest pullback first'],
  ['sub', 'Subscription, high to low'], ['az', 'A to Z'], ['price_lo', 'Issue price, low to high'], ['price_hi', 'Issue price, high to low']]
const PAGE = 60

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const day = (s: string | null) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '–')
const daysFrom = (s: string | null) => (s ? Math.round((new Date(`${s}T00:00:00`).getTime() - new Date(`${iso(new Date())}T00:00:00`).getTime()) / 86400000) : 0)
const pct = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(d)}%`)
const tone = (v: number | null | undefined) => (v === null || v === undefined ? '' : v >= 0 ? 'up' : 'down')
const times = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v >= 100 ? v.toFixed(0) : v.toFixed(2)}×`)
const rs = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `₹${Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toFixed(2)}`)
const n = (v: number | null | undefined) => (v === null || v === undefined ? -Infinity : v)
const hasPrices = (r: Ipo) => r.cur_pct !== undefined && r.cur_pct !== null

/** Times-subscribed as a bar: log-scaled, so 1× and 100× both read (full width is about 100×). Green when the part offered was covered. */
function SubBars({ sub, sme }: { sub: NonNullable<Ipo['sub']>; sme: boolean }) {
  const rows: [string, number | null][] = [['Total', sub.total], ...(sme ? [] : [['QIB', sub.qib], ['NII', sub.nii], ['Retail', sub.retail]] as [string, number | null][])].filter(([, v]) => v !== null) as [string, number | null][]
  if (!rows.length) return null
  return (
    <div className="iposub" title="Times the shares on offer were bid for. QIB: institutions. NII: wealthy individuals and firms. Retail: small investors.">
      {rows.map(([l, v]) => (
        <div key={l}><span>{l}</span><i><b className={(v ?? 0) >= 1 ? 'ok' : 'low'} style={{ width: `${Math.max(3, Math.min(100, (Math.log10((v ?? 0) + 1) / 2) * 100))}%` }} /></i><em>{times(v)}</em></div>
      ))}
    </div>
  )
}

/** Locked page for an account without a paid plan. */
function Locked({ onSettings, onUnlocked }: { onSettings: () => void; onUnlocked: () => void }) {
  const [checking, setChecking] = useState(false)
  const [msg, setMsg] = useState('')
  async function check() {
    setChecking(true); setMsg('')
    const p = await getProfile()
    setChecking(false)
    if (p && isSubscriber(p)) { access.sub = true; onUnlocked() } else setMsg('Your plan has not changed yet. If you have just paid, the admin may still be starting it.')
  }
  return (
    <div className="page ideas">
      <h2>IPOs</h2>
      <div className="iplock">
        <b>The IPO page is for subscribers</b>
        <div className="muted">Open and upcoming IPOs, how recent listings did (listing gain, price now against the issue price, pullbacks), and a side-by-side compare, with the same filters as Trade ideas. It opens with a 1, 3 or 6 month plan.</div>
        <div className="iplockbtns">
          <button className="primary" onClick={onSettings}>See plans in Settings</button>
          <button disabled={checking} onClick={() => void check()}>{checking ? 'Checking…' : 'I have subscribed: check again'}</button>
        </div>
        {msg && <div className="muted">{msg}</div>}
      </div>
    </div>
  )
}

type Props = { onAdded: () => Promise<void> | void; onSettings: () => void; listId?: number; listName?: string; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>> }

export default function IpoPage(p: Props) {
  const [ok, setOk] = useState(access.sub)
  if (!ok) return <Locked onSettings={p.onSettings} onUnlocked={() => setOk(true)} />
  return <IpoList {...p} />
}

function IpoList({ onAdded, listId, listName, theme, marketOpen, cache }: Props) {
  const [data, setData] = useState<IpoResp | null>(null)
  const [err, setErr] = useState('')
  const [period, setPeriodState] = useState<Period>(() => (localStorage.getItem('ls-ipo-period') as Period) || '3m')
  const setPeriod = (v: Period) => { setPeriodState(v); localStorage.setItem('ls-ipo-period', v); setShown(PAGE) }
  const [tab, setTab] = useState<IpoStatus | null>(null)
  const [f, setF] = useState<IpoFilter>(loadIpoFilter)
  const [fOpen, setFOpen] = useState(false)
  const [aOpen, setAOpen] = useState(false)
  const [aStruct, setAStruct] = useState<StructCall[]>([])
  const [aCall, setACall] = useState<IpoCall[]>([])
  const [aSort, setASort] = useState<Sort>('default')
  const [cmpMode, setCmpMode] = useState(false)
  const [cmpSel, setCmpSel] = useState<string[]>([])
  const [cmpOpen, setCmpOpen] = useState(false)
  const [viewing, setViewing] = useState('')
  const [busy, setBusy] = useState('')
  const [added, setAdded] = useState<string[]>([])
  const [rowErr, setRowErr] = useState<Record<string, string>>({})
  const [shown, setShown] = useState(PAGE)
  const set = (x: Partial<IpoFilter>) => setF((c) => { const nf = { ...c, ...x }; saveIpoFilter(nf); return nf })
  const resetFilters = () => { setF(DEFAULT_IPO_FILTER); saveIpoFilter(DEFAULT_IPO_FILTER); setAStruct([]); setACall([]); setASort('default') }
  const toggleCmp = (c: string) => setCmpSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : s.length < 3 ? [...s, c] : s))
  const stopCmp = () => { setCmpMode(false); setCmpSel([]); setCmpOpen(false) }

  // the list refreshes every 5 minutes; while prices of newly seen IPOs are still being looked up it asks again every few seconds
  useEffect(() => {
    let off = false, t = 0
    const load = () => api.ipos().then((x) => { if (off) return; setData(x); setErr(''); t = window.setTimeout(load, x.pending > 0 ? 5000 : 300000) })
      .catch((e: Error) => { if (off) return; setErr(e.message); t = window.setTimeout(load, 60000) })
    load()
    return () => { off = true; window.clearTimeout(t) }
  }, [])

  const rows = useMemo(() => data?.rows ?? [], [data])
  const base = useMemo(() => rows.filter((r) => inPeriod(r, period)), [rows, period])
  const structs = useStructures(aOpen || aStruct.length ? base.filter((r) => r.status === 'listed' && hasPrices(r)).map((r) => r.symbol) : [])
  const passA = (r: Ipo) => (!aCall.length || (!!r.call && aCall.includes(r.call))) && (!aStruct.length || (!!structs[r.symbol] && aStruct.includes(structs[r.symbol]!.call)))
  const inStatus = (s: IpoStatus) => base.filter((r) => r.status === s)
  const count = (s: IpoStatus) => inStatus(s).filter((r) => passesIpo(r, f) && passA(r)).length
  const active: IpoStatus = tab ?? (TABS.map(([k]) => k).find((k) => count(k) > 0) ?? 'listed')
  const inTab = inStatus(active)
  const countWith = (x: Partial<IpoFilter>) => inTab.filter((r) => passesIpo(r, { ...f, ...x }) && passA(r)).length
  const sorts: Record<Sort, (a: Ipo, b: Ipo) => number> = {
    default: (a, b) => (active === 'listed' || active === 'closed' ? (b.listing ?? b.close ?? '').localeCompare(a.listing ?? a.close ?? '') : (a.close ?? '').localeCompare(b.close ?? '')),
    gain: (a, b) => n(b.list_gain) - n(a.list_gain), ret: (a, b) => n(b.cur_pct) - n(a.cur_pct),
    pull: (a, b) => (a.off_high ?? 1e9) - (b.off_high ?? 1e9), // most negative first; no figure last
    sub: (a, b) => n(b.sub?.total) - n(a.sub?.total), az: (a, b) => a.name.localeCompare(b.name),
    price_lo: (a, b) => (a.issue_price ?? 1e9) - (b.issue_price ?? 1e9), price_hi: (a, b) => n(b.issue_price) - n(a.issue_price),
  }
  const list = inTab.filter((r) => passesIpo(r, f) && passA(r)).sort(sorts[aSort])
  const aCount = aStruct.length + aCall.length + (aSort !== 'default' ? 1 : 0)
  const labels = activeIpoLabels(f)

  // how recent listings did, by board: the read for any IPO still to come
  const peers = useMemo(() => {
    const by = (board: Ipo['board']) => {
      const L = base.filter((r) => r.status === 'listed' && r.board === board)
      const P = L.filter((r) => r.list_gain !== undefined && r.list_gain !== null)
      const avg = (g: (r: Ipo) => number | null | undefined) => { const v = P.map(g).filter((x): x is number => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
      return { total: L.length, n: P.length, gain: avg((r) => r.list_gain), now: avg((r) => r.cur_pct), above: P.filter((r) => (r.list_gain ?? 0) > 0).length, below: P.filter((r) => (r.cur_pct ?? 0) < 0).length }
    }
    return { Mainboard: by('Mainboard'), SME: by('SME') }
  }, [base])

  const period_label = PERIODS.find(([k]) => k === period)![1].toLowerCase()
  const viewed = rows.find((r) => r.symbol === viewing)
  const cmpRows = cmpSel.map((c) => rows.find((r) => r.code === c)).filter((r): r is Ipo => !!r)
  const addLabel = `+ Add to ${listName ?? 'watchlist'}`

  async function add(r: Ipo) {
    setBusy(r.code); setRowErr((e) => ({ ...e, [r.code]: '' }))
    try { await api.add(r.symbol, listId); setAdded((a) => [...a, r.code]); await onAdded() }
    catch (ex) { setRowErr((e) => ({ ...e, [r.code]: (ex as Error).message })) } finally { setBusy('') }
  }

  const peerLine = (r: Ipo) => {
    const s = peers[r.board]
    if (s.n === 0) return r.board === 'SME' ? `SME listings in ${period_label}: ${s.total}. This data source has no prices for them, so there is no listing record to compare.` : null
    return `${r.board} IPOs listed in ${period_label}: ${s.n}. Average listing gain ${pct(s.gain)}, ${s.above} of ${s.n} opened above issue, average now ${pct(s.now)}, ${s.below} below issue price.`
  }

  return (
    <div className="page ideas ipopage">
      <h2>IPOs</h2>
      <div className="muted">Issues open now, announced, closed and waiting to list, and listed ones with how they have done since. Study how recent listings behaved before an issue opens, and look for the ones that listed well and pulled back, or that trade under their issue price.</div>
      <div className="ipoperiod" role="group" aria-label="Period">
        {PERIODS.map(([k, l]) => <button key={k} className={period === k ? 'on' : ''} aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
      </div>
      <div className="ideatabs">
        {TABS.map(([k, l]) => <button key={k} className={active === k ? 'on' : ''} onClick={() => { setTab(k); setShown(PAGE) }}>{l} ({data ? count(k) : '…'})</button>)}
        <button className={`idfilterbtn anbtn ${aOpen ? 'on' : ''}`} aria-pressed={aOpen} onClick={() => setAOpen(!aOpen)} title="Analysis filter: sort, the read of a listed IPO (holding strong, pullback, below issue) and the structure call (HH / HL on the chart)">
          ▾ Analysis filter{aCount ? ` (${aCount})` : ''}
        </button>
        <button className={`idfilterbtn cmpbtn ${cmpMode ? 'on' : ''}`} onClick={() => { if (cmpMode) stopCmp(); else { setCmpMode(true); setTab('listed') } }}
          title={cmpMode ? 'Stop comparing' : 'Tick 2 or 3 listed IPOs and compare them side by side (an IPO that has not listed has no price record yet)'}>{cmpMode ? 'Cancel compare' : 'Compare'}</button>
        <button className={`idfilterbtn ${fOpen ? 'on' : ''}`} onClick={() => setFOpen(!fOpen)} title="Open the filters window: board, issue type, price, subscription, listing gain, return since issue, pullback">
          ☰ Adv filter{labels.length ? ` (${labels.length})` : ''}
        </button>
      </div>
      {aOpen && (
        <div className="wfpanel idanalysis">
          <label>Sort by
            <select value={aSort} onChange={(e) => setASort(e.target.value as Sort)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <div className="wfsigs"><span title="A read of a listed IPO from its price since listing">IPO read</span>
            {CALLS.map(([k, l, tip]) => {
              const c = inTab.filter((r) => r.call === k).length
              return <button key={k} title={tip} className={`wfchip ipo-${k} ${aCall.includes(k) ? 'on' : ''}`} aria-pressed={aCall.includes(k)}
                onClick={() => setACall((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}{c ? ` (${c})` : ''}</button>
            })}
          </div>
          <div className="wfsigs"><span title="Read from the daily chart: HH / HL / LH / LL swings and the channel. A new listing needs a few weeks of trading before this can be read.">Structure</span>
            {STRUCT_CHIPS.map(([k, l]) => {
              const c = inTab.filter((r) => structs[r.symbol]?.call === k).length
              return <button key={k} className={`wfchip st-${callClass(k)} ${aStruct.includes(k) ? 'on' : ''}`} aria-pressed={aStruct.includes(k)}
                onClick={() => setAStruct((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}{c ? ` (${c})` : ''}</button>
            })}
          </div>
          {aStruct.length > 0 && inTab.some((r) => hasPrices(r) && !(r.symbol in structs)) && <div className="muted">Reading the charts… the counts fill in over a few seconds.</div>}
        </div>
      )}
      {cmpMode && (
        <div className="cmpbar idcmpbar">
          <span className="muted">{cmpSel.length < 2 ? `Tick 2 or 3 listed IPOs (${cmpSel.length} chosen)` : `${cmpSel.length} chosen${cmpSel.length === 3 ? ' (the most)' : ''}`}. Only listed IPOs with a price record can be compared.</span>
          <button className="primary" disabled={cmpSel.length < 2} onClick={() => setCmpOpen(true)}>{cmpOpen ? 'Showing' : 'Compare'} {cmpSel.length >= 2 ? cmpSel.length : ''}</button>
        </div>
      )}
      {(labels.length > 0 || aCount > 0) && (
        <div className="idactive">
          {labels.map((l) => <span key={l} className="idsec">{l}</span>)}
          {aCall.map((k) => <span key={k} className="idsec">Read: {CALL_NAME[k]}</span>)}
          {aStruct.map((k) => <span key={k} className="idsec">Structure: {STRUCT_CHIPS.find(([x]) => x === k)?.[1]}</span>)}
          <button className="linklike" onClick={resetFilters}>Clear filters</button>
        </div>
      )}
      {data && (peers.Mainboard.n > 0 || peers.SME.total > 0) && (
        <div className="ipostrip" title="Every listed IPO in the chosen period that has a price record">
          <b>Listed in {period_label}</b>
          {peers.Mainboard.n > 0 && <span><em>Mainboard</em> {peers.Mainboard.n} · avg listing gain <b className={tone(peers.Mainboard.gain)}>{pct(peers.Mainboard.gain)}</b> · <b>{Math.round((peers.Mainboard.above / peers.Mainboard.n) * 100)}%</b> opened above issue · avg now <b className={tone(peers.Mainboard.now)}>{pct(peers.Mainboard.now)}</b> · <b className={peers.Mainboard.below ? 'down' : ''}>{peers.Mainboard.below}</b> below issue</span>}
          {peers.SME.total > 0 && <span><em>SME</em> {peers.SME.total} listed{peers.SME.n === 0 ? ' (no prices from our data source)' : ` · avg listing gain ${pct(peers.SME.gain)}`}</span>}
        </div>
      )}
      <div className="muted idhelp">{TAB_HELP[active]}</div>
      {err && <div className="banner">{err}</div>}
      {data && data.pending > 0 && <div className="muted">Looking up prices and subscription for {data.pending} IPO{data.pending === 1 ? '' : 's'}… they fill in over a minute.</div>}
      {!data && !err && <div className="muted pad">Loading IPOs from NSE…</div>}
      {data && period === 'next' && base.every((r) => r.status === 'listed') && <div className="muted">NSE has not announced any IPO for next month yet. Issues appear here once NSE lists them, usually a few days before they open; the ones that close this month and list next month show under Listing soon.</div>}
      {data && list.length === 0 && (
        <div className="muted pad">No {TABS.find(([k]) => k === active)![1].toLowerCase()} IPOs {labels.length || aCount ? 'match the filters' : `in ${period_label}`}.
          {(labels.length > 0 || aCount > 0) && <> <button className="linklike" onClick={resetFilters}>Clear filters</button></>}
          {labels.length === 0 && aCount === 0 && (period === 'month' || period === 'next') && <> <button className="linklike" onClick={() => setPeriod('3m')}>Show the last 3 months</button></>}
        </div>
      )}
      <div className="idgrid">
        {list.slice(0, shown).map((r) => {
          const prices = hasPrices(r), canCmp = r.status === 'listed' && prices, struct = structs[r.symbol]
          const left = daysFrom(r.close)
          const when = r.status === 'open' ? `Closes ${day(r.close)} · ${left <= 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}`
            : r.status === 'upcoming' ? `Opens ${day(r.open)}${daysFrom(r.open) > 0 ? ` · in ${daysFrom(r.open)} day${daysFrom(r.open) === 1 ? '' : 's'}` : ''}`
            : r.status === 'closed' ? `Closed ${day(r.close)} · lists about ${day(r.listing_est)}` : `Listed ${day(r.listing)}${r.days_listed ? ` · ${r.days_listed} trading day${r.days_listed === 1 ? '' : 's'}` : ''}`
          const peer = r.status !== 'listed' ? peerLine(r) : null
          return (
            <div key={`${r.code}-${r.open}`} className={`idcard ipocard ${cmpSel.includes(r.code) ? 'cmpsel' : ''}`}
              onClick={cmpMode && canCmp ? (e) => { if (!(e.target as HTMLElement).closest('button, a, input')) toggleCmp(r.code) } : undefined}>
              <div className="idtop">
                <span>{cmpMode && canCmp && <input type="checkbox" className="cmpcheck" aria-label={`Compare ${r.code}`} checked={cmpSel.includes(r.code)} disabled={!cmpSel.includes(r.code) && cmpSel.length >= 3}
                  title={!cmpSel.includes(r.code) && cmpSel.length >= 3 ? 'Three is the most: untick one first' : ''} onChange={() => toggleCmp(r.code)} />}{when}</span>
                <span className={`badge ipo-${r.status}`}>{r.status === 'open' ? 'OPEN' : r.status === 'upcoming' ? 'UPCOMING' : r.status === 'closed' ? 'LISTING SOON' : 'LISTED'}</span>
              </div>
              <div className="idname">
                <div><StockLogo symbol={r.symbol} /><b>{r.code}</b><div className="muted nm">{r.name}</div>
                  <span className="idsec">{r.board}</span>{r.type && <span className="idsec">{r.type}</span>}{r.size_cr ? <span className="idsec" title="Issue size: shares offered at the top of the band">₹{Math.round(r.size_cr).toLocaleString('en-IN')} Cr</span> : null}
                  {r.call && <span className={`ipocall ${r.call}`} title={CALLS.find(([k]) => k === r.call)![2]}>{CALL_NAME[r.call]}</span>}
                  {struct && <span className={`badge struct ${callClass(struct.call)}`} title={`Structure call (HH / HL): ${struct.headline}`}>{CALL_SHORT[struct.call]}</span>}</div>
                <div className="idprice">
                  {prices ? <><b className={tone(r.day_pct)}>{fmt(r.cur ?? undefined)}</b><div className={`nm ${tone(r.day_pct)}`}>{pct(r.day_pct, 2)} today</div></>
                    : <><b>{r.status === 'listed' ? rs(r.issue_price) : r.price_low && r.price_high && r.price_low !== r.price_high ?`${rs(r.price_low)} – ${rs(r.price_high)}` : rs(r.price_high)}</b><div className="nm muted">{r.status === 'listed' ? 'issue price' : 'price band'}</div></>}
                </div>
              </div>
              {r.status === 'listed' && prices ? (
                <div className="idlevels">
                  <div><span>Issue price</span><b>{fmt(r.issue_price ?? undefined)}</b></div>
                  <div><span>Listed at</span><b>{r.list_open ? fmt(r.list_open) : '–'}</b><small className={tone(r.list_gain)}>{pct(r.list_gain)}</small></div>
                  <div><span>Now</span><b>{fmt(r.cur ?? undefined)}</b><small className={tone(r.cur_pct)}>{pct(r.cur_pct)}</small></div>
                </div>
              ) : (
                <div className="idlevels">
                  <div><span>{r.status === 'listed' ? 'Issue price' : 'Band low'}</span><b>{fmt((r.status === 'listed' ? r.issue_price : r.price_low) ?? undefined)}</b></div>
                  <div><span>{r.status === 'listed' ? 'Listed' : 'Band high'}</span><b>{r.status === 'listed' ? day(r.listing) : fmt(r.price_high ?? undefined)}</b></div>
                  <div><span>Subscribed</span><b>{r.sub?.total !== null && r.sub?.total !== undefined ? times(r.sub.total) : '–'}</b></div>
                </div>
              )}
              {r.sub && <SubBars sub={r.sub} sme={r.board === 'SME'} />}
              {r.status === 'listed' && prices && (
                <ul className="idwhy">
                  <li>First-day close {pct(r.day1_pct)} against the issue price; since that close {pct(r.since_list)}.</li>
                  <li>High {fmt(r.high)} · low {fmt(r.low)} since listing; now <span className={tone(r.off_high)}>{pct(r.off_high)}</span> from the high.</li>
                </ul>
              )}
              {r.status === 'listed' && !prices && <ul className="idwhy"><li>{r.board === 'SME' ? 'No price record for this SME issue in our data source.' : 'Price record not available yet.'}</li></ul>}
              {peer && <div className="ipopeer">{peer}</div>}
              <div className="idbottom">
                <div className="idpot">
                  {r.status === 'listed' && prices ? <><b className={tone(r.cur_pct)}>{pct(r.cur_pct, 2)}</b><span>Since issue</span><small>Listing {pct(r.list_gain)}</small></>
                    : r.sub?.total !== null && r.sub?.total !== undefined ? <><b className={r.sub.total >= 1 ? 'up' : 'down'}>{times(r.sub.total)}</b><span>Subscribed</span><small>{r.sub.total >= 1 ? 'Fully covered' : 'Not yet fully covered'}</small></>
                    : <><b className="muted">–</b><span>Subscription</span><small>not published yet</small></>}
                </div>
                <div className="idactions">
                  {r.status === 'listed' && prices ? <>
                    <button className="idview" onClick={() => setViewing(r.symbol)} title="See the chart since listing before adding it">View chart</button>
                    <button className="idbtn" disabled={busy === r.code || added.includes(r.code)} onClick={() => void add(r)}>{added.includes(r.code) ? '✓ Added' : busy === r.code ? 'Adding…' : addLabel}</button>
                  </> : <span className="muted nm">{r.status === 'listed' ? 'No chart data' : 'Chart after listing'}</span>}
                </div>
              </div>
              {rowErr[r.code] && <div className="down nm">{rowErr[r.code]}</div>}
            </div>
          )
        })}
      </div>
      {list.length > shown && <div className="ipomore"><button onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more ({list.length - shown} left)</button></div>}
      {cmpOpen && <IpoCompare rows={cmpRows} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setCmpOpen(false)} onRemove={toggleCmp} onOpen={(s) => { stopCmp(); setViewing(s) }} />}
      {fOpen && <IpoFilters f={f} set={set} reset={resetFilters} count={countWith} matches={list.length} total={inTab.length} status={active} onClose={() => setFOpen(false)} />}
      {viewed && (
        <ChartPopup symbol={viewed.symbol} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setViewing('')}
          actions={<button className="idbtn" disabled={busy === viewed.code || added.includes(viewed.code)} onClick={() => void add(viewed)}>{added.includes(viewed.code) ? '✓ Added' : busy === viewed.code ? 'Adding…' : addLabel}</button>} />
      )}
      <div className="muted foot2">Source: NSE for the issues, subscription and dates; Yahoo for prices after listing (most SME issues are not on it). Grey-market premium is not available. Past listings do not predict the next one: read the offer document and the company before applying.</div>
    </div>
  )
}
