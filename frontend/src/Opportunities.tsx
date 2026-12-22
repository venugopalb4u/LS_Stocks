import { access } from './auth'
import { useEffect, useState, type MutableRefObject } from 'react'
import StockLogo from './StockLogo'
import { api, type Candles, type OppRow, type OptionSummary, type SectorOverview, type SectorStocks } from './api'
import ChartPopup from './ChartPopup'
import IdeaFilters, { DEFAULT_FILTER, activeLabels, loadFilter, passesIdea, saveFilter, swingTags, type IdeaFilter } from './IdeaFilters'
import type { Theme } from './theme'
import Badge from './Badge'
import { cls, fmt, pct, short } from './util'

export function Opportunities({ onOpen }: { onOpen: (s: string) => void }) {
  const [rows, setRows] = useState<OppRow[] | null>(null)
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
  return (
    <div className="page">
      <h2>Opportunities this week</h2>
      <div className="muted">Your watchlist ranked by swing-signal strength. Click a stock to see the chart and the reasons.</div>
      {err && <div className="banner">{err}</div>}
      {!rows && !err && <div className="muted pad">Analysing your watchlist…</div>}
      {rows && (
        <table className="grid rank">
          <thead><tr><th>Stock</th><th>Swing</th><th>Score</th><th>Entry</th><th>Stop</th><th>Target</th><th>R:R</th><th>Long-term</th><th>Options OI</th><th>Sector</th><th>News</th><th>Next event</th></tr></thead>
          <tbody>
            {rows.map((r) => r.error || !r.swing || !r.long_term ? (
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

export function Sectors({ onOpen, onFilters, theme, marketOpen, cache }: {
  onFilters?: (open: boolean) => void // told when the filter window opens or closes, so the app can fold the watchlist
  onOpen: (s: string) => void; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [d, setD] = useState<SectorOverview | null>(null)
  const [sel, setSel] = useState<string | null>(null) // the sector tile that was clicked
  const [stocks, setStocks] = useState<SectorStocks | null>(null)
  const [err, setErr] = useState('')
  const [viewing, setViewing] = useState('')
  const [f, setF] = useState<IdeaFilter>(() => loadFilter('sector')) // the same filters as Trade ideas, applied to the stocks of the chosen sector
  const [fOpen, setFOpen] = useState(false)
  useEffect(() => { onFilters?.(fOpen); return () => onFilters?.(false) }, [fOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<IdeaFilter>) => setF((cur) => { const n = { ...cur, ...p }; saveFilter(n, 'sector'); return n })
  const resetFilters = () => { setF(DEFAULT_FILTER); saveFilter(DEFAULT_FILTER, 'sector') }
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
  const shown = all.filter((x) => passesIdea(x, f))
  const countWith = (p: Partial<IdeaFilter>) => all.filter((x) => passesIdea(x, { ...f, ...p })).length
  const up = shown.filter((x) => (x.change_pct ?? 0) > 0).length
  const down = shown.filter((x) => (x.change_pct ?? 0) < 0).length
  const labels = activeLabels(f)
  return (
    <div className="page">
      <div className="pagehead">
        <h2>Sector performance</h2>
        <button className={`idfilterbtn ${fOpen ? 'on' : ''}`} onClick={() => setFOpen(!fOpen)} title="Open the filters window: setup (pullback, at HH, at HL), trend, volume, RSI / MACD and more, applied to the stocks of the sector you picked">
          ☰ Filters{labels.length ? ` (${labels.length})` : ''}
        </button>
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
      {labels.length > 0 && (
        <div className="idactive">
          {labels.map((l) => <span key={l} className="idsec">{l}</span>)}
          <button className="linklike" onClick={resetFilters}>Clear filters</button>
        </div>
      )}
      {sel && (
        <div className="sectorstocks">
          <h3>{sector?.name} stocks <span className="muted">today, highest gain first{stocks ? ` · ${labels.length ? `${shown.length} of ${all.length}` : all.length} stocks · ` : ''}{stocks && <><span className="up">{up} up</span> · <span className="down">{down} down</span></>}</span></h3>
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
                    <tr key={x.symbol} onClick={() => setViewing(x.symbol)} title="View the chart">
                      <td className="muted">{i + 1}</td>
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
      {fOpen && <IdeaFilters f={f} set={set} reset={resetFilters} count={countWith} sectors={[]} caps={[]} matches={shown.length} total={all.length} storeId="sector" onClose={() => setFOpen(false)}
        note="Applied to the stocks of the sector you picked. Pick a sector tile first. The counts show the matches in that sector." />}
      {viewing && <ChartPopup symbol={viewing} startClean theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setViewing('')}
        actions={<button className="idbtn open" onClick={() => onOpen(viewing)}>Open full chart</button>} />}
    </div>
  )
}
