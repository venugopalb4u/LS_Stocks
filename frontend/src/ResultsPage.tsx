import { useEffect, useMemo, useState, type MutableRefObject } from 'react'
import { api, type Candles, type Quote, type ResultRow, type ResultsResp } from './api'
import ChartPopup from './ChartPopup'
import ComparePopup from './ComparePopup'
import StockLogo from './StockLogo'
import ResultsFilters, { DEFAULT_RESULTS_FILTER, activeResultLabels, loadResultsFilter, passesResult, saveResultsFilter, type ResultsFilter } from './ResultsFilters'
import { CALL_SHORT, STRUCT_CHIPS, callClass, type StructCall } from './structure'
import type { Theme } from './theme'
import { useStructures } from './useStructures'
import { fmt } from './util'

type Sort = 'date' | 'az' | 'eps_hi' | 'yield_hi'
const SORTS: [Sort, string][] = [['date', 'Date (default)'], ['az', 'A to Z'], ['eps_hi', 'Expected EPS, high to low'], ['yield_hi', 'Dividend yield, high to low']]
const PAGE = 120

const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
const dayLabel = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const mondayOf = (s: string) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const weekLabel = (mon: string) => { const a = new Date(`${mon}T00:00:00`), b = new Date(a); b.setDate(a.getDate() + 6); return `${dayLabel(mon)} – ${dayLabel(`${b.getFullYear()}-${String(b.getMonth() + 1).padStart(2, '0')}-${String(b.getDate()).padStart(2, '0')}`)}` }
const when = (days: number) => (days < 0 ? `${-days} day${days === -1 ? '' : 's'} ago` : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`)
const eps = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `₹${v.toFixed(2)}`)
const cr = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `₹${Math.round(v).toLocaleString('en-IN')} Cr`)

type Props = { onAdded: () => Promise<void> | void; onOpen: (s: string) => void; onBuy: (symbol: string, price?: number) => void; onFilters?: (open: boolean) => void
  listId?: number; listName?: string; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>> }

/** Quarterly results due this month and next, week by week: the announcement date, what analysts expect and the dividend picture. */
export default function ResultsPage({ onAdded, onOpen, onBuy, onFilters, listId, listName, theme, marketOpen, cache }: Props) {
  const now = new Date()
  const months = [ym(now), ym(new Date(now.getFullYear(), now.getMonth() + 1, 1))]
  const [month, setMonth] = useState(months[0])
  const [data, setData] = useState<ResultsResp | null>(null)
  const [err, setErr] = useState('')
  const [f, setF] = useState<ResultsFilter>(loadResultsFilter)
  const [fOpen, setFOpen] = useState(false)
  const [aOpen, setAOpen] = useState(false)
  const [aStruct, setAStruct] = useState<StructCall[]>([])
  const [aSort, setASort] = useState<Sort>('date')
  const [cmpMode, setCmpMode] = useState(false)
  const [cmpSel, setCmpSel] = useState<string[]>([])
  const [cmpOpen, setCmpOpen] = useState(false)
  const [viewing, setViewing] = useState('')
  const [busy, setBusy] = useState('')
  const [added, setAdded] = useState<string[]>([])
  const [rowErr, setRowErr] = useState<Record<string, string>>({})
  const [shown, setShown] = useState(PAGE)
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  const set = (x: Partial<ResultsFilter>) => setF((c) => { const nf = { ...c, ...x }; saveResultsFilter(nf); return nf })
  const resetFilters = () => { setF(DEFAULT_RESULTS_FILTER); saveResultsFilter(DEFAULT_RESULTS_FILTER); setAStruct([]); setASort('date') }
  const toggleCmp = (s: string) => setCmpSel((c) => (c.includes(s) ? c.filter((x) => x !== s) : c.length < 3 ? [...c, s] : c))
  const stopCmp = () => { setCmpMode(false); setCmpSel([]); setCmpOpen(false) }
  useEffect(() => { onFilters?.(fOpen); return () => onFilters?.(false) }, [fOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  // the list is asked for again every few seconds while Yahoo expectations are still being looked up
  useEffect(() => {
    let off = false, t = 0
    setData(null); setErr(''); setShown(PAGE)
    const load = () => api.results(month).then((x) => { if (off) return; setData(x); setErr(''); t = window.setTimeout(load, x.pending > 0 ? 6000 : 600000) })
      .catch((e: Error) => { if (off) return; setErr(e.message); t = window.setTimeout(load, 60000) })
    load()
    return () => { off = true; window.clearTimeout(t) }
  }, [month])

  const rows = useMemo(() => data?.rows ?? [], [data])
  const structs = useStructures(aOpen || aStruct.length ? rows.filter((r) => r.nifty200).map((r) => r.symbol) : [])
  const passA = (r: ResultRow) => !aStruct.length || (!!structs[r.symbol] && aStruct.includes(structs[r.symbol]!.call))
  const countWith = (x: Partial<ResultsFilter>) => rows.filter((r) => passesResult(r, { ...f, ...x }) && passA(r)).length
  const sectors = Array.from(new Set(rows.filter((r) => r.sector && (f.group === 'all' || r.nifty200)).map((r) => r.sector))).sort()
  const byKey: Record<Sort, (a: ResultRow, b: ResultRow) => number> = {
    date: (a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code), az: (a, b) => a.code.localeCompare(b.code),
    eps_hi: (a, b) => (b.eps?.avg ?? -1e9) - (a.eps?.avg ?? -1e9), yield_hi: (a, b) => (b.dividend.yield_pct ?? -1) - (a.dividend.yield_pct ?? -1),
  }
  const list = rows.filter((r) => passesResult(r, f) && passA(r)).sort(byKey[aSort])
  const aCount = aStruct.length + (aSort !== 'date' ? 1 : 0)
  const labels = activeResultLabels(f)
  const visible = list.slice(0, shown)

  // prices for the rows on screen, 40 at a time
  useEffect(() => {
    const need = visible.map((r) => r.symbol).filter((s) => !(s in quotes))
    if (!need.length) return
    let off = false
    ;(async () => {
      for (let i = 0; i < need.length; i += 40) {
        try { const r = await api.quotes(need.slice(i, i + 40)); if (off) return; setQuotes((q) => ({ ...q, ...Object.fromEntries(r.quotes.map((x) => [x.symbol, x])) })) } catch { /* prices are optional */ }
      }
    })()
    return () => { off = true }
  }, [visible.map((r) => r.symbol).join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const weeks = useMemo(() => {
    if (aSort !== 'date') return [{ key: '', label: '', rows: visible }]
    const m = new Map<string, ResultRow[]>()
    visible.forEach((r) => { const k = mondayOf(r.date); m.set(k, [...(m.get(k) ?? []), r]) })
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, rs]) => ({ key, label: weekLabel(key), rows: rs }))
  }, [visible, aSort])

  const viewed = rows.find((r) => r.symbol === viewing)
  const addLabel = `+ Add to ${listName ?? 'watchlist'}`
  async function add(r: ResultRow) {
    setBusy(r.symbol); setRowErr((e) => ({ ...e, [r.symbol]: '' }))
    try { await api.add(r.symbol, listId); setAdded((a) => [...a, r.symbol]); await onAdded() }
    catch (ex) { setRowErr((e) => ({ ...e, [r.symbol]: (ex as Error).message })) } finally { setBusy('') }
  }
  const nConfirmed = rows.filter((r) => r.status === 'confirmed').length

  return (
    <div className="page ideas ipopage">
      <h2>Results</h2>
      <div className="muted">Quarterly results due in the month, week by week: the announcement date, what analysts expect, and the dividend picture. Dates NSE has published are <b>Confirmed</b>; the rest are <b>Tentative</b>.</div>
      <div className="ipoperiod" role="group" aria-label="Month">
        {months.map((m, i) => <button key={m} className={month === m ? 'on' : ''} aria-pressed={month === m} onClick={() => setMonth(m)}>{i === 0 ? 'This month' : 'Next month'} · {monthName(m)}</button>)}
      </div>
      <div className="ideatabs">
        <button className="on" style={{ cursor: 'default' }}>{monthName(month)} ({data ? list.length : '…'})</button>
        <button className={`idfilterbtn anbtn ${aOpen ? 'on' : ''}`} aria-pressed={aOpen} onClick={() => setAOpen(!aOpen)} title="Analysis filter: sort, and the structure call (HH / HL on the 6-month chart), the same as in your watchlist">
          ▾ Analysis filter{aCount ? ` (${aCount})` : ''}
        </button>
        <button className={`idfilterbtn cmpbtn ${cmpMode ? 'on' : ''}`} onClick={() => (cmpMode ? stopCmp() : setCmpMode(true))} title={cmpMode ? 'Stop comparing' : 'Tick 2 or 3 companies and compare them side by side'}>{cmpMode ? 'Cancel compare' : 'Compare'}</button>
        <button className={`idfilterbtn ${fOpen ? 'on' : ''}`} onClick={() => setFOpen(!fOpen)} title="Open the filters window: confirmed or tentative, Nifty 200 or all, dividend, sector">
          ☰ Adv filter{labels.length ? ` (${labels.length})` : ''}
        </button>
      </div>
      {aOpen && (
        <div className="wfpanel idanalysis">
          <label>Sort by
            <select value={aSort} onChange={(e) => { setASort(e.target.value as Sort); setShown(PAGE) }}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <div className="wfsigs"><span title="Read from the 6-month daily chart: HH / HL / LH / LL swings and the channel. Nifty 200 companies only.">Structure</span>
            {STRUCT_CHIPS.map(([k, l]) => {
              const c = rows.filter((r) => structs[r.symbol]?.call === k).length
              return <button key={k} className={`wfchip st-${callClass(k)} ${aStruct.includes(k) ? 'on' : ''}`} aria-pressed={aStruct.includes(k)}
                onClick={() => setAStruct((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}{c ? ` (${c})` : ''}</button>
            })}
          </div>
          {aStruct.length > 0 && rows.some((r) => r.nifty200 && !(r.symbol in structs)) && <div className="muted">Reading the charts… the counts fill in over a few seconds.</div>}
        </div>
      )}
      {cmpMode && (
        <div className="cmpbar idcmpbar">
          <span className="muted">{cmpSel.length < 2 ? `Tick 2 or 3 companies (${cmpSel.length} chosen)` : `${cmpSel.length} chosen${cmpSel.length === 3 ? ' (the most)' : ''}`}.</span>
          <button className="primary" disabled={cmpSel.length < 2} onClick={() => setCmpOpen(true)}>{cmpOpen ? 'Showing' : 'Compare'} {cmpSel.length >= 2 ? cmpSel.length : ''}</button>
        </div>
      )}
      {(labels.length > 0 || aCount > 0) && (
        <div className="idactive">
          {labels.map((l) => <span key={l} className="idsec">{l}</span>)}
          {aStruct.map((k) => <span key={k} className="idsec">Structure: {STRUCT_CHIPS.find(([x]) => x === k)?.[1]}</span>)}
          <button className="linklike" onClick={resetFilters}>Clear filters</button>
        </div>
      )}
      {data && <div className="muted idhelp">{rows.length} results found for {monthName(month)}: {nConfirmed} with a date confirmed to NSE, {rows.length - nConfirmed} tentative. NSE lists a board meeting only once the company announces it (usually about a week or two ahead), so a later month fills in as the month comes closer; the tentative dates come from Yahoo and can move.</div>}
      {err && <div className="banner">{err}</div>}
      {data?.error && <div className="banner">NSE did not answer ({data.error}); only tentative dates are shown.</div>}
      {data && data.pending > 0 && <div className="muted">Looking up analyst expectations for {data.pending} companies… they fill in over a minute.</div>}
      {!data && !err && <div className="muted pad">Loading the results calendar…</div>}
      {data && list.length === 0 && <div className="muted pad">No results {labels.length || aCount ? 'match the filters' : 'found for this month yet'}.{(labels.length > 0 || aCount > 0) && <> <button className="linklike" onClick={resetFilters}>Clear filters</button></>}</div>}
      {weeks.map((w) => (
        <div key={w.key || 'all'}>
          {w.label && <h3 className="reswk">Week of {w.label}<span className="muted"> · {w.rows.length} result{w.rows.length === 1 ? '' : 's'}</span></h3>}
          <div className="idgrid">
            {w.rows.map((r) => {
              const q = quotes[r.symbol], struct = structs[r.symbol]
              const up = (q?.change_pct ?? 0) >= 0
              const hasEst = r.eps?.avg != null || r.revenue_cr?.avg != null
              return (
                <div key={r.symbol} className={`idcard ipocard ${cmpSel.includes(r.symbol) ? 'cmpsel' : ''}`}
                  onClick={cmpMode ? (e) => { if (!(e.target as HTMLElement).closest('button, a, input')) toggleCmp(r.symbol) } : undefined}>
                  <div className="idtop">
                    <span>{cmpMode && <input type="checkbox" className="cmpcheck" aria-label={`Compare ${r.code}`} checked={cmpSel.includes(r.symbol)} disabled={!cmpSel.includes(r.symbol) && cmpSel.length >= 3}
                      title={!cmpSel.includes(r.symbol) && cmpSel.length >= 3 ? 'Three is the most: untick one first' : ''} onChange={() => toggleCmp(r.symbol)} />}
                      {r.weekday}, {dayLabel(r.date)} · {when(r.days)}</span>
                    <span className={`badge ${r.status === 'confirmed' ? 'buy' : 'watch'}`} title={r.status === 'confirmed' ? 'The company has told NSE the board-meeting date' : 'A date from Yahoo: the company has not confirmed it to NSE yet'}>{r.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE'}</span>
                  </div>
                  <div className="idname">
                    <div><StockLogo symbol={r.symbol} /><b>{r.code}</b><div className="muted nm">{r.name}</div>
                      {r.sector && <span className="idsec">{r.sector}</span>}<span className="idsec" title={r.quarter.span}>{r.quarter.label}</span>
                      {r.dividend_flag && <span className="idsec" title="The board meeting agenda lists a dividend">Dividend on agenda</span>}
                      {struct && <span className={`badge struct ${callClass(struct.call)}`} title={`Structure call (HH / HL): ${struct.headline}`}>{CALL_SHORT[struct.call]}</span>}</div>
                    <div className="idprice">{q?.price !== undefined ? <><b className={up ? 'up' : 'down'}>{fmt(q.price)}</b><div className={`nm ${up ? 'up' : 'down'}`}>{up ? '+' : ''}{(q.change_pct ?? 0).toFixed(2)}%</div></> : <b className="muted">–</b>}</div>
                  </div>
                  <div className="idlevels">
                    <div title="Analysts' average estimate of earnings per share for the quarter, with the lowest and highest estimate"><span>Expected EPS</span><b>{eps(r.eps?.avg)}</b>{r.eps?.low != null && r.eps?.high != null && r.eps.low !== r.eps.high && <small>{eps(r.eps.low)} – {eps(r.eps.high)}</small>}</div>
                    <div title="Analysts' average estimate of sales for the quarter"><span>Expected sales</span><b>{cr(r.revenue_cr?.avg)}</b></div>
                    <div title="Dividend per share in the last year, and the yield on today's price"><span>Dividend / yield</span><b>{r.dividend.rate ? `₹${r.dividend.rate}` : '–'}</b>{r.dividend.yield_pct ? <small>{r.dividend.yield_pct}% yield</small> : null}</div>
                  </div>
                  {!hasEst && <ul className="idwhy"><li>{r.nifty200 ? (r.loaded ? 'Analysts have published no estimate for this quarter.' : 'Looking up expectations…') : 'No analyst expectation for this company (only Nifty 200 companies are covered).'}</li></ul>}
                  {r.dividend.ex_date && <ul className="idwhy"><li>Last ex-dividend date {dayLabel(r.dividend.ex_date)}.</li></ul>}
                  <div className="idbottom">
                    <div className="idpot"><b>{dayLabel(r.date)}</b><span>Result date</span><small>{r.quarter.span}</small></div>
                    <div className="idactions">
                      <button className="idview" onClick={() => setViewing(r.symbol)} title="See the price chart before the result">View chart</button>
                      <button className="idbtn" disabled={busy === r.symbol || added.includes(r.symbol)} onClick={() => void add(r)}>{added.includes(r.symbol) ? '✓ Added' : busy === r.symbol ? 'Adding…' : addLabel}</button>
                    </div>
                  </div>
                  {rowErr[r.symbol] && <div className="down nm">{rowErr[r.symbol]}</div>}
                </div>
              )
            })}
          </div>
        </div>
      ))}
      {list.length > shown && <div className="ipomore"><button onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more ({list.length - shown} left)</button></div>}
      {cmpOpen && <ComparePopup symbols={cmpSel} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setCmpOpen(false)} onRemove={toggleCmp}
        onOpen={(s) => { stopCmp(); onOpen(s) }} onBuy={(symbol, price) => { stopCmp(); onBuy(symbol, price) }} />}
      {fOpen && <ResultsFilters f={f} set={set} reset={resetFilters} count={countWith} sectors={sectors} matches={list.length} total={rows.length} onClose={() => setFOpen(false)} />}
      {viewed && (
        <ChartPopup symbol={viewed.symbol} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setViewing('')}
          actions={<button className="idbtn" disabled={busy === viewed.symbol || added.includes(viewed.symbol)} onClick={() => void add(viewed)}>{added.includes(viewed.symbol) ? '✓ Added' : busy === viewed.symbol ? 'Adding…' : addLabel}</button>} />
      )}
      <div className="muted foot2">Source: NSE board-meeting calendar for confirmed dates; Yahoo for tentative dates, analyst expectations and dividends (Nifty 200 only). Expectations are estimates and often miss; a result date can move. Not advice.</div>
    </div>
  )
}
