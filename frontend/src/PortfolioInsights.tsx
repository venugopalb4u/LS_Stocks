import { useEffect, useState } from 'react'
import StockLogo from './StockLogo'
import { api, type PlanRow } from './api'
import { fmt, short } from './util'

export interface Slice { symbol: string; value: number; gain: number; gainPct: number }
const ACTION: Record<string, { label: string; badge: string }> = {
  EXIT: { label: 'Exit / reduce', badge: 'sell' }, ACCUMULATE: { label: 'Accumulate', badge: 'buy' }, HOLD: { label: 'Hold', badge: 'watch' },
}
const money = (v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)} K` : v.toFixed(0))

/** Donut of up to 6 sectors (the rest folded into "Other"), every slice named with its share in the legend. */
function Donut({ data }: { data: { name: string; value: number }[] }) {
  const sorted = [...data].sort((a, b) => b.value - a.value)
  const top = sorted.length > 6 ? [...sorted.slice(0, 5), { name: 'Other', value: sorted.slice(5).reduce((a, x) => a + x.value, 0) }] : sorted
  const total = top.reduce((a, x) => a + x.value, 0) || 1
  let at = -Math.PI / 2
  const P = (r: number, t: number) => `${70 + r * Math.cos(t)},${70 + r * Math.sin(t)}`
  return (
    <div className="donutwrap">
      <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Share of portfolio by sector">
        {top.map((x, i) => {
          const a = at, b = at + Math.min((x.value / total) * Math.PI * 2, Math.PI * 1.9999)
          at = b
          const big = b - a > Math.PI ? 1 : 0
          return (
            <path key={x.name} className={`slice c${x.name === 'Other' ? 'x' : i + 1}`}
              d={`M${P(66, a)} A66,66 0 ${big} 1 ${P(66, b)} L${P(40, b)} A40,40 0 ${big} 0 ${P(40, a)} Z`}>
              <title>{`${x.name}: ${money(x.value)} (${((x.value / total) * 100).toFixed(1)}%)`}</title>
            </path>
          )
        })}
      </svg>
      <ul className="chartlegend">
        {top.map((x, i) => <li key={x.name}><i className={`c${x.name === 'Other' ? 'x' : i + 1}`} />{x.name}<b>{((x.value / total) * 100).toFixed(1)}%</b></li>)}
      </ul>
    </div>
  )
}

/** Horizontal bars. `signed` draws gains to the right and losses to the left of a zero line. */
function Bars({ data, signed }: { data: { name: string; value: number; label: string }[]; signed?: boolean }) {
  const max = Math.max(1, ...data.map((d) => Math.abs(d.value)))
  const hasGain = data.some((d) => d.value > 0), hasLoss = data.some((d) => d.value < 0)
  const zero = !signed ? 0 : hasGain && hasLoss ? 50 : hasLoss ? 100 : 0
  const span = hasGain && hasLoss && signed ? 50 : 100
  return (
    <div className="hbars">
      {data.map((d) => {
        const w = (Math.abs(d.value) / max) * span
        return (
          <div key={d.name} className="hbar" title={`${d.name}: ${d.label}`}>
            <span className="hname">{d.name}</span>
            <span className="htrack">
              <span className={`hfill ${!signed ? 'one' : d.value >= 0 ? 'gain' : 'loss'}`} style={{ left: `${d.value < 0 ? zero - w : zero}%`, width: `${w}%` }} />
            </span>
            <span className="hval">{d.label}</span>
          </div>
        )
      })}
    </div>
  )
}

export default function PortfolioInsights({ slices, onOpen }: { slices: Slice[]; onOpen: (s: string) => void }) {
  const [plan, setPlan] = useState<PlanRow[] | null>(null)
  const [err, setErr] = useState('')
  const key = slices.map((s) => `${s.symbol}:${Math.round(s.value - s.gain)}`).sort().join() // changes when a buy is added, edited or removed
  useEffect(() => {
    let off = false
    const load = () => api.portfolioPlan().then((p) => { if (!off) { setPlan(p); setErr('') } }).catch((e) => { if (!off) setErr((e as Error).message) })
    load()
    const t = window.setInterval(load, 300000)
    return () => { off = true; window.clearInterval(t) }
  }, [key])

  const total = slices.reduce((a, s) => a + s.value, 0) || 1
  const sectors = Object.entries((plan ?? []).reduce<Record<string, number>>((m, p) => {
    const v = slices.find((s) => s.symbol === p.symbol)?.value ?? 0
    m[p.sector] = (m[p.sector] ?? 0) + v
    return m
  }, {})).map(([name, value]) => ({ name, value }))
  const count = (a: string) => (plan ?? []).filter((p) => p.action === a).length

  return (
    <div className="insights">
      <h3>What to do</h3>
      <div className="muted">Fixed rules on the long-term signal and recent price levels. They are not advice, and they ignore your tax position and goals. Check the chart before you trade.</div>
      {err && <div className="banner">{err}</div>}
      {!plan && !err && <div className="muted pad">Working out levels for your stocks…</div>}
      {plan && (
        <>
          <div className="plancount">
            {Object.entries(ACTION).map(([k, a]) => <span key={k} className={`badge ${a.badge}`}>{a.label}: {count(k)}</span>)}
          </div>
          <table className="grid rank plan">
            <thead><tr><th>Stock</th><th>Suggestion</th><th>Quantity</th><th>At price</th><th>Exit / stop below</th><th>Why</th></tr></thead>
            <tbody>
              {plan.map((p) => p.error || !p.action ? (
                <tr key={p.symbol}><td><StockLogo symbol={p.symbol} /><b>{short(p.symbol)}</b></td><td colSpan={5} className="down">{p.error}</td></tr>
              ) : (
                <tr key={p.symbol} onClick={() => onOpen(p.symbol)} title="Open the chart">
                  <td><StockLogo symbol={p.symbol} /><b>{short(p.symbol)}</b><div className="muted nm">{p.weight_pct}% of portfolio</div></td>
                  <td><span className={`badge ${ACTION[p.action].badge}`}>{ACTION[p.action].label}</span></td>
                  <td>{p.sell_qty ? <><b className="down">Sell {p.sell_qty}</b><div className="muted nm">of {p.qty}</div></> : p.buy_qty ? <><b className="up">Buy {p.buy_qty}</b><div className="muted nm">about {money(p.buy_qty * (p.buy_high ?? 0))}</div></> : <span className="muted">No change</span>}</td>
                  <td>{p.action === 'EXIT' ? fmt(p.sell_at ?? undefined) : p.buy_qty ? `${fmt(p.buy_low ?? undefined)} – ${fmt(p.buy_high ?? undefined)}` : '–'}</td>
                  <td>{fmt((p.exit_below ?? p.stop) ?? undefined)}</td>
                  <td className="why">{p.note}<div className="muted nm">{p.reasons?.join(' · ')}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3>Portfolio charts</h3>
      <div className="chartgrid">
        <div className="chartcard">
          <b>Money in each stock</b>
          <Bars data={[...slices].sort((a, b) => b.value - a.value).map((s) => ({ name: short(s.symbol), value: s.value, label: `${money(s.value)} · ${((s.value / total) * 100).toFixed(1)}%` }))} />
        </div>
        <div className="chartcard">
          <b>By sector</b>
          {sectors.length ? <Donut data={sectors} /> : <div className="muted pad">Loading sectors…</div>}
        </div>
        <div className="chartcard">
          <b>Profit / loss by stock</b>
          <Bars signed data={[...slices].sort((a, b) => a.gain - b.gain).map((s) => ({ name: short(s.symbol), value: s.gain, label: `${s.gain >= 0 ? '+' : ''}${money(s.gain)} (${s.gainPct.toFixed(1)}%)` }))} />
          <div className="muted nm">Red bars are losses, green bars are gains.</div>
        </div>
      </div>
      <div className="muted foot2">Rules: exit when the long-term trend is broken (sell half on a bounce, the rest below the 20-day low); accumulate only on a positive long-term signal, adding at most 25% of the holding and never taking a stock past 20% of the portfolio; otherwise hold.</div>
    </div>
  )
}
