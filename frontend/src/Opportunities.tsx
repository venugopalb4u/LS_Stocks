import { useEffect, useState } from 'react'
import StockLogo from './StockLogo'
import { api, type OppRow, type OptionSummary, type SectorOverview } from './api'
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
                  if (!opt.connected) return <span className="muted" title="Log in with Upstox in Settings">Needs Upstox</span>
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

export function Sectors() {
  const [d, setD] = useState<SectorOverview | null>(null)
  useEffect(() => { api.sectors().then(setD).catch(() => {}) }, [])
  if (!d) return <div className="page muted">Loading sectors…</div>
  const tile = (v: number | null) => {
    const a = Math.min(1, Math.abs(v ?? 0) / 4)
    return { background: v === null ? 'var(--panel2)' : v >= 0 ? `rgba(30,158,98,${0.08 + a * 0.4})` : `rgba(229,72,77,${0.08 + a * 0.4})` }
  }
  return (
    <div className="page">
      <h2>Sector performance</h2>
      <div className="muted">Nifty 50: 1W {pct(d.benchmark.returns['1w'])} · 1M {pct(d.benchmark.returns['1m'])} · 3M {pct(d.benchmark.returns['3m'])}</div>
      <div className="heat">
        {d.sectors.map((s) => (
          <div key={s.index} className="tile" style={tile(s.returns['1w'])}>
            <b>{s.name}</b>
            <div className="big2">{pct(s.returns['1w'])}</div>
            <div className="muted">1W · vs Nifty {pct(s.vs_nifty['1w'])}</div>
            <div className="small">1M {pct(s.returns['1m'])} · 3M {pct(s.returns['3m'])}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
