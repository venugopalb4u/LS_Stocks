import { access } from './auth'
import { useEffect, useState, type MutableRefObject } from 'react'
import { useStructures } from './useStructures'
import { STRUCT_CHIPS, callClass, type StructCall } from './structure'
import StockLogo from './StockLogo'
import { api, type Candles, type OppRow, type OptionSummary, type SectorOverview, type SectorStocks } from './api'
import ChartPopup from './ChartPopup'
import ComparePopup from './ComparePopup'
import IdeaFilters, { DEFAULT_FILTER, activeLabels, loadFilter, passesIdea, saveFilter, swingTags, type IdeaFilter } from './IdeaFilters'
import type { Theme } from './theme'
import Badge from './Badge'
import { cls, fmt, pct, short } from './util'

type RankSort = 'default' | 'az' | 'score_hi' | 'conf_hi' | 'rr_hi'
const RANK_SORTS: [RankSort, string][] = [['default', 'Ranked (default)'], ['score_hi', 'Swing score, strongest first'], ['conf_hi', 'Signals agreeing, most first'], ['rr_hi', 'Reward : risk, best first'], ['az', 'A to Z']]
const RANK_SIGS: [string, string][] = [['BUY', 'Buy'], ['SELL', 'Sell'], ['WATCH', 'Watch'], ['ACCUMULATE', 'Accumulate']]

export function Opportunities({ onOpen }: { onOpen: (s: string) => void }) {
  const [rows, setRows] = useState<OppRow[] | null>(null)
  // Analysis filter: the same sort, signal and structure (HH / HL) chips as the watchlist and Trade ideas
  const [aOpen, setAOpen] = useState(false)
  const [aSort, setASort] = useState<RankSort>('default')
  const [aSig, setASig] = useState<string[]>([])
  const [aStruct, setAStruct] = useState<StructCall[]>([])
  const structs = useStructures(aOpen || aStruct.length ? (rows ?? []).map((r) => r.symbol) : [])
  const [err, setErr] = useState('')
  const [opt, setOpt] = useState<{ connected: boolean; items: Record<string, OptionSummary | null> } | null>(null)
  useEffect(() => {
    let off = false
    api.optionSignals().then((x) => !off && setOpt(x)).catch(() => {})
    const load = () => api.opportunities().then((r) => !off && (setRows(r), setErr(''))).catch((e) => !off && setErr(e.message))
    load()
    const t = window.setInterval(load, 120000)
    return () => { off = true; window.clearInterval(t) }
  }, [])
  const sigOk = (r: OppRow) => !aSig.length || aSig.some((k) => (k === 'ACCUMULATE' ? `${r.long_term?.label ?? ''} ${r.long_term?.action ?? ''}`.toUpperCase().includes('ACCUMULATE') : r.swing?.action === k))
  const structOk = (r: OppRow) => !aStruct.length || (!!structs[r.symbol] && aStruct.includes(structs[r.symbol]!.call))
  const pass = (r: OppRow) => sigOk(r) && structOk(r) && (!(aSig.length || aStruct.length) || !r.error)
  const bySort: Record<RankSort, ((a: OppRow, b: OppRow) => number) | null> = {
    default: null, az: (a, b) => short(a.symbol).localeCompare(short(b.symbol)),
    score_hi: (a, b) => (b.swing?.score ?? -9) - (a.swing?.score ?? -9), conf_hi: (a, b) => (b.swing?.confidence ?? -1) - (a.swing?.confidence ?? -1),
    rr_hi: (a, b) => (b.swing?.levels?.rr ?? -1) - (a.swing?.levels?.rr ?? -1),
  }
  const shown = (rows ?? []).filter(pass)
  if (bySort[aSort]) shown.sort(bySort[aSort]!)
  const aCount = aSig.length + aStruct.length + (aSort !== 'default' ? 1 : 0)
  const clearA = () => { setASig([]); setAStruct([]); setASort('default') }
  return (
    <div className="page">
      <h2>Opportunities this week</h2>
      <div className="muted">Your watchlist ranked by swing-signal strength. Click a stock to see the chart and the reasons.</div>
      <div className="ideatabs">
        <button className={`idfilterbtn anbtn ${aOpen ? 'on' : ''}`} aria-pressed={aOpen} onClick={() => setAOpen(!aOpen)} title="Analysis filter: sort, the swing signal, and the structure call (HH / HL on the 6-month chart), the same as in your watchlist">
          ▾ Analysis filter{aCount ? ` (${aCount})` : ''}
        </button>
      </div>
      {aOpen && (
        <div className="wfpanel idanalysis">
          <label>Sort by
            <select value={aSort} onChange={(e) => setASort(e.target.value as RankSort)}>{RANK_SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <div className="wfsigs"><span>Signal</span>
            {RANK_SIGS.map(([k, l]) => {
              const n = (rows ?? []).filter((r) => (k === 'ACCUMULATE' ? `${r.long_term?.label ?? ''} ${r.long_term?.action ?? ''}`.toUpperCase().includes('ACCUMULATE') : r.swing?.action === k)).length
              return <button key={k} className={`wfchip ${k.toLowerCase()} ${aSig.includes(k) ? 'on' : ''}`} aria-pressed={aSig.includes(k)}
                onClick={() => setASig((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}{n ? ` (${n})` : ''}</button>
            })}
          </div>
          <div className="wfsigs"><span title="Read from the 6-month daily chart: HH / HL / LH / LL swings and the channel">Structure</span>
            {STRUCT_CHIPS.map(([k, l]) => {
              const n = (rows ?? []).filter((r) => structs[r.symbol]?.call === k).length
              return <button key={k} className={`wfchip st-${callClass(k)} ${aStruct.includes(k) ? 'on' : ''}`} aria-pressed={aStruct.includes(k)}
                onClick={() => setAStruct((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}{n ? ` (${n})` : ''}</button>
            })}
          </div>
          {aStruct.length > 0 && (rows ?? []).some((r) => !(r.symbol in structs)) && <div className="muted">Reading the charts… the counts fill in over a few seconds.</div>}
        </div>
      )}
      {aCount > 0 && (
        <div className="idactive">
          {aSig.map((k) => <span key={k} className="idsec">Signal: {RANK_SIGS.find(([x]) => x === k)?.[1]}</span>)}
          {aStruct.map((k) => <span key={k} className="idsec">Structure: {STRUCT_CHIPS.find(([x]) => x === k)?.[1]}</span>)}
          {aSort !== 'default' && <span className="idsec">Sort: {RANK_SORTS.find(([x]) => x === aSort)?.[1]}</span>}
          {rows && <span className="muted">{shown.length} of {rows.length}</span>}
          <button className="linklike" onClick={clearA}>Clear filters</button>
        </div>
      )}
      {err && <div className="banner">{err}</div>}
      {!rows && !err && <div className="muted pad">Analysing your watchlist…</div>}
      {rows && aCount > 0 && shown.length === 0 && <div className="muted pad">No stock in your watchlist matches the filters. <button className="linklike" onClick={clearA}>Clear filters</button></div>}
      {rows && shown.length > 0 && (
        <table className="grid rank">
          <thead><tr><th>Stock</th><th>Swing</th><th>Score</th><th>Entry</th><th>Stop</th><th>Target</th><th>R:R</th><th>Long-term</th><th>Options OI</th><th>Sector</th><th>News</th><th>Next event</th></tr></thead>
          <tbody>
            {shown.map((r) => r.error || !r.swing || !r.long_term ? (
              <tr key={r.symbol}><td>{short(r.symbol)}</td><td colSpan={11} className="down">{r.error}</td></tr>
            ) : (
              <tr key={r.symbol} onClick={() => onOpen(r.symbol)}>
                <td><StockLogo symbol={r.symbol} /><b>{short(r.symbol)}</b><div className="muted nm">{r.name}</div></td>
                <td><Badge s={r.swing} /></td>
                <td className={cls(r.swing.score)}>{r.swing.score > 0 ? '+' : ''}{r.swing.score}<div className="muted nm">{r.swing.confidence}% agree</div></td>
                <td>{fmt(r.swing.levels?.entry)}</td>
                <td className="down">{fmt(r.swing.levels?.stop)}</td>
                <td className="up">{fmt(r.swing.levels?.target)}</td>
                <td>{r.swing.levels?.rr ?? '–'}</td>
                <td><Badge s={r.long_term} long /></td>
                <td>{(() => {
                  const x = opt?.items[r.symbol]
                  if (!opt) return <span className="muted">…</span>
                  if (!opt.connected) return <span className="muted" title={access.admin ? 'Log in with Upstox in Settings' : undefined}>{access.admin ? 'Needs Upstox' : 'Not available'}</span>
                  if (!x) return <span className="muted">No options</span>
                  return <><span className={`badge ${x.label === 'BULLISH' ? 'buy' : x.label === 'BEARISH' ? 'sell' : 'watch'}`}>{x.label}</span><div className="muted nm">PCR {x.pcr ?? '–'} · S {x.support} · R {x.resistance}</div></>
                })()}</td>
                <td>{r.sector}</td>
                <td className={cls(r.news?.score)}>{r.news?.label}</td>
                <td>{r.next_event ? <>{r.next_event.title}<div className="muted nm">{r.next_event.date} ({r.next_event.days_until}d)</div></> : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="muted foot2">Swing BUY needs a score of +0.30 or more and reward:risk of 1.5 or better. Signals are decision support, not advice.</div>
    </div>
  )
}

type SectorSort = 'default' | 'loss' | 'az' | 'price_lo' | 'price_hi'
const SECTOR_SORTS: [SectorSort, string][] = [['default', 'Highest gain first (default)'], ['loss', 'Biggest fall first'], ['az', 'A to Z'], ['price_lo', 'Price, low to high'], ['price_hi', 'Price, high to low']]

export function Sectors({ onOpen, onBuy, onFilters, theme, marketOpen, cache }: {
  onFilters?: (open: boolean) => void // told when the filter window opens or closes, so the app can fold the watchlist
  onBuy: (symbol: string, price?: number) => void // opens the pre-buy checklist
  onOpen: (s: string) => void; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [d, setD] = useState<SectorOverview | null>(null)
  const [sel, setSel] = useState<string | null>(null) // the sector tile that was clicked
  const [stocks, setStocks] = useState<SectorStocks | null>(null)
  const [err, setErr] = useState('')
  const [viewing, setViewing] = useState('')
  const [f, setF] = useState<IdeaFilter>(() => loadFilter('sector')) // the same filters as Trade ideas, applied to the stocks of the chosen sector
  const [fOpen, setFOpen] = useState(false)
  // Analysis filter: sort and the structure call (HH / HL), the same as in the watchlist, Trade ideas and Ranking
  const [aOpen, setAOpen] = useState(false)
  const [aSort, setASort] = useState<SectorSort>('default')
  const [aStruct, setAStruct] = useState<StructCall[]>([])
  const [cmpMode, setCmpMode] = useState(false) // tick boxes on the stock rows: pick 2 or 3 stocks to compare
  const [cmpSel, setCmpSel] = useState<string[]>([])
  const [cmpOpen, setCmpOpen] = useState(false)
  const toggleCmp = (s: string) => setCmpSel((c) => (c.includes(s) ? c.filter((x) => x !== s) : c.length < 3 ? [...c, s] : c))
  const stopCmp = () => { setCmpMode(false); setCmpSel([]); setCmpOpen(false) }
  useEffect(() => { onFilters?.(fOpen); return () => onFilters?.(false) }, [fOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<IdeaFilter>) => setF((cur) => { const n = { ...cur, ...p }; saveFilter(n, 'sector'); return n })
  const resetFilters = () => { setF(DEFAULT_FILTER); saveFilter(DEFAULT_FILTER, 'sector'); setAStruct([]); setASort('default') }
  const structs = useStructures(sel && (aOpen || aStruct.length) ? (stocks?.stocks ?? []).map((x) => x.symbol) : [])
  useEffect(() => { api.sectors().then(setD).catch(() => {}) }, [])
  // the stocks of the chosen sector, refreshed every 20 seconds
  useEffect(() => {
    if (!sel) return
    let off = false
    setStocks(null); setErr('')
    const load = () => api.sectorStocks(sel).then((r) => { if (!off) { setStocks(r); setErr('') } }).catch((e) => { if (!off) setErr((e as Error).message) })
    load()
    const t = window.setInterval(load, 20000)
    return () => { off = true; window.clearInterval(t) }
  }, [sel])
  if (!d) return <div className="page muted">Loading sectors…</div>
  const tile = (v: number | null) => {
    const a = Math.min(1, Math.abs(v ?? 0) / 4)
    return { background: v === null ? 'var(--panel2)' : v >= 0 ? `rgba(30,158,98,${0.08 + a * 0.4})` : `rgba(229,72,77,${0.08 + a * 0.4})` }
  }
  const sector = d.sectors.find((s) => s.index === sel)
  const all = stocks?.stocks ?? []
  type Stock = (typeof all)[number]
  const passA = (x: Stock) => !aStruct.length || (!!structs[x.symbol] && aStruct.includes(structs[x.symbol]!.call))
  const sorters: Record<SectorSort, ((a: Stock, b: Stock) => number) | null> = {
    default: null, loss: (a, b) => (a.change_pct ?? Infinity) - (b.change_pct ?? Infinity), az: (a, b) => short(a.symbol).localeCompare(short(b.symbol)),
    price_lo: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity), price_hi: (a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity),
  }
  const shown = all.filter((x) => passesIdea(x, f) && passA(x))
  if (sorters[aSort]) shown.sort(sorters[aSort]!)
  const aCount = aStruct.length + (aSort !== 'default' ? 1 : 0)
  const countWith = (p: Partial<IdeaFilter>) => all.filter((x) => passesIdea(x, { ...f, ...p }) && passA(x)).length
  const up = shown.filter((x) => (x.change_pct ?? 0) > 0).length
  const down = shown.filter((x) => (x.change_pct ?? 0) < 0).length
  const labels = activeLabels(f)
  return (
    <div className="page">
      <div className="pagehead">
        <h2>Sector performance</h2>
        <span className="pageheadbtns">
          <button className={`idfilterbtn ${aOpen ? 'on' : ''}`} aria-pressed={aOpen} onClick={() => setAOpen(!aOpen)} title="Analysis filter: sort, and the structure call (HH / HL on the 6-month chart), the same as in your watchlist. Applied to the stocks of the sector you picked">
            ▾ Analysis filter{aCount ? ` (${aCount})` : ''}
          </button>
          <button className={`idfilterbtn cmpbtn ${cmpMode ? 'on' : ''}`} onClick={() => (cmpMode ? stopCmp() : setCmpMode(true))} title={cmpMode ? 'Stop comparing' : 'Tick 2 or 3 stocks of the sector and compare which is the best to buy'}>{cmpMode ? 'Cancel compare' : 'Compare'}</button>
          <button className={`idfilterbtn ${fOpen ? 'on' : ''}`} onClick={() => setFOpen(!fOpen)} title="Open the filters window: setup (pullback, at HH, at HL), trend, volume, RSI / MACD and more, applied to the stocks of the sector you picked">
            ☰ Adv filter{labels.length ? ` (${labels.length})` : ''}
          </button>
        </span>
      </div>
      <div className="muted">Nifty 50: 1W {pct(d.benchmark.returns['1w'])} · 1M {pct(d.benchmark.returns['1m'])} · 3M {pct(d.benchmark.returns['3m'])}. Click a sector to see its stocks below.</div>
      <div className="heat">
        {d.sectors.map((s) => (
          <button key={s.index} type="button" className={`tile ${sel === s.index ? 'sel' : ''}`} style={tile(s.returns['1w'])} aria-pressed={sel === s.index}
            title={`Show the stocks in ${s.name}`} onClick={() => setSel(sel === s.index ? null : s.index)}>
            <b>{s.name}</b>
            <div className="big2">{pct(s.returns['1w'])}</div>
            <div className="muted">1W · vs Nifty {pct(s.vs_nifty['1w'])}</div>
            <div className="small">1M {pct(s.returns['1m'])} · 3M {pct(s.returns['3m'])}</div>
          </button>
        ))}
      </div>
      {aOpen && (
        <div className="wfpanel idanalysis">
          <label>Sort by
            <select value={aSort} onChange={(e) => setASort(e.target.value as SectorSort)}>{SECTOR_SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <div className="wfsigs"><span title="Read from the 6-month daily chart: HH / HL / LH / LL swings and the channel">Structure</span>
            {STRUCT_CHIPS.map(([k, l]) => {
              const n = all.filter((x) => structs[x.symbol]?.call === k).length
              return <button key={k} className={`wfchip st-${callClass(k)} ${aStruct.includes(k) ? 'on' : ''}`} aria-pressed={aStruct.includes(k)}
                onClick={() => setAStruct((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}{n ? ` (${n})` : ''}</button>
            })}
          </div>
          {!sel && <div className="muted">Pick a sector tile first: the filter applies to its stocks.</div>}
          {sel && aStruct.length > 0 && all.some((x) => !(x.symbol in structs)) && <div className="muted">Reading the charts… the counts fill in over a few seconds.</div>}
        </div>
      )}
      {cmpMode && (
        <div className="cmpbar idcmpbar">
          <span className="muted">{!sel ? 'Pick a sector tile, then tick 2 or 3 of its stocks.' : cmpSel.length < 2 ? `Tick 2 or 3 stocks (${cmpSel.length} chosen)` : `${cmpSel.length} chosen${cmpSel.length === 3 ? ' (the most)' : ''}`}. Ticks stay when you pick another sector.</span>
          <button className="primary" disabled={cmpSel.length < 2} onClick={() => setCmpOpen(true)}>{cmpOpen ? 'Showing' : 'Compare'} {cmpSel.length >= 2 ? cmpSel.length : ''}</button>
        </div>
      )}
      {(labels.length > 0 || aCount > 0) && (
        <div className="idactive">
          {labels.map((l) => <span key={l} className="idsec">{l}</span>)}
          {aStruct.map((k) => <span key={k} className="idsec">Structure: {STRUCT_CHIPS.find(([x]) => x === k)?.[1]}</span>)}
          {aSort !== 'default' && <span className="idsec">Sort: {SECTOR_SORTS.find(([x]) => x === aSort)?.[1]}</span>}
          <button className="linklike" onClick={resetFilters}>Clear filters</button>
        </div>
      )}
      {sel && (
        <div className="sectorstocks">
          <h3>{sector?.name} stocks <span className="muted">today, {aSort === 'default' ? 'highest gain first' : 'in the order chosen'}{stocks ? ` · ${labels.length || aStruct.length ? `${shown.length} of ${all.length}` : all.length} stocks · ` : ''}{stocks && <><span className="up">{up} up</span> · <span className="down">{down} down</span></>}</span></h3>
          {err && <div className="banner">{err}</div>}
          {!stocks && !err && <div className="muted pad">Loading the stocks…</div>}
          {stocks && all.length === 0 && <div className="muted pad">No stock list is available for this sector right now.</div>}
          {stocks && all.length > 0 && shown.length === 0 && <div className="muted pad">No stock in this sector matches the filters. <button className="linklike" onClick={resetFilters}>Clear filters</button></div>}
          {stocks && shown.length > 0 && (
            <table className="grid rank">
              <thead><tr><th>#</th><th>Stock</th><th>Price</th><th>Today</th><th>Change</th><th /></tr></thead>
              <tbody>
                {shown.map((x, i) => {
                  const c = x.change_pct
                  return (
                    <tr key={x.symbol} className={cmpSel.includes(x.symbol) ? 'cmpsel' : ''} onClick={() => (cmpMode ? toggleCmp(x.symbol) : setViewing(x.symbol))} title={cmpMode ? 'Tick to compare' : 'View the chart'}>
                      <td className="muted">{cmpMode ? <input type="checkbox" className="cmpcheck" aria-label={`Compare ${short(x.symbol)}`} checked={cmpSel.includes(x.symbol)} disabled={!cmpSel.includes(x.symbol) && cmpSel.length >= 3}
                        title={!cmpSel.includes(x.symbol) && cmpSel.length >= 3 ? 'Three is the most: untick one first' : ''} onClick={(e) => e.stopPropagation()} onChange={() => toggleCmp(x.symbol)} /> : i + 1}</td>
                      <td className="pfname"><StockLogo symbol={x.symbol} /><b>{short(x.symbol)}</b><div className="muted nm">{x.name}</div>{swingTags(x, f.near).map((t) => <span key={t} className="notag">{t}</span>)}</td>
                      <td><b>{x.price === null ? '–' : fmt(x.price)}</b></td>
                      <td className={c === null ? 'muted' : cls(c)}>{x.change === null ? '–' : `${x.change >= 0 ? '+' : ''}${fmt(x.change)}`}</td>
                      <td className={c === null ? 'muted' : cls(c)}><b>{c === null ? '–' : `${c >= 0 ? '+' : ''}${c.toFixed(2)}%`}</b></td>
                      <td onClick={(e) => e.stopPropagation()}><button className="idview" onClick={() => setViewing(x.symbol)}>View chart</button> <button className="idview" onClick={() => onOpen(x.symbol)}>Open full chart</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <div className="muted foot2">Prices are live when a broker is connected, otherwise about 15 minutes delayed. The stock lists are the Nifty sector indices' constituents from NSE.</div>
        </div>
      )}
      {fOpen && <IdeaFilters f={f} set={set} reset={resetFilters} count={countWith} sectors={[]} caps={[]} matches={shown.length} total={all.length} storeId="sector" title="Adv filter" onClose={() => setFOpen(false)}
        note="Applied to the stocks of the sector you picked. Pick a sector tile first. The counts show the matches in that sector." />}
      {cmpOpen && (
        <ComparePopup symbols={cmpSel} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setCmpOpen(false)} onRemove={toggleCmp}
          onOpen={(s) => { stopCmp(); onOpen(s) }} onBuy={(symbol, price) => { stopCmp(); onBuy(symbol, price) }} />
      )}
      {viewing && <ChartPopup symbol={viewing} startClean theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setViewing('')}
        actions={<button className="idbtn open" onClick={() => onOpen(viewing)}>Open full chart</button>} />}
    </div>
  )
}
