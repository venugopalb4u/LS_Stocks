import { useEffect, useState } from 'react'
import { api, type BrokerHoldings, type MyBroker } from './api'
import { cls, fmt } from './util'

const KEY = 'ls-pf-broker'
const money = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `₹${fmt(v)}`)
const signed = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : '−'}₹${fmt(Math.abs(v))}`)

/** The holdings your own broker reports, read-only and kept apart from the portfolio you record in the app. An on / off switch hides it. */
export default function BrokerPortfolio({ onOpen }: { onOpen: (s: string) => void }) {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) !== '0')
  const [d, setD] = useState<BrokerHoldings | null>(null)
  const [err, setErr] = useState('')
  const [me, setMe] = useState<MyBroker | null>(null)
  useEffect(() => { api.myBroker().then(setMe).catch(() => {}) }, [])
  async function connect() {
    try { window.location.href = (await api.myBrokerLogin()).url } catch (e) { setErr((e as Error).message) }
  }
  const flip = () => { const n = !on; setOn(n); localStorage.setItem(KEY, n ? '1' : '0') }
  useEffect(() => {
    if (!on) return
    let off = false
    const load = () => api.brokerHoldings().then((x) => { if (!off) { setD(x); setErr('') } }).catch((e: Error) => { if (!off) setErr(e.message) })
    load()
    const t = window.setInterval(load, 60000)
    return () => { off = true; window.clearInterval(t) }
  }, [on])

  return (
    <section className="box brokerpf">
      <div className="brokerpfhead">
        <h3>From your broker <span className="idsec" title="Read from your own Upstox account. Nothing here is stored in the app's portfolio, and nothing can be bought or sold from here.">Upstox · read-only</span></h3>
        <button type="button" role="switch" aria-checked={on} className={`noswitch ${on ? 'on' : ''}`} onClick={flip} title="Show or hide your broker's holdings. They are never mixed with the portfolio above.">
          <span className="track"><span className="knob" /></span><span className="nolabel">{on ? 'On' : 'Off'}</span>
        </button>
      </div>
      {!on && <div className="muted">Hidden. Switch on to see the holdings in your broker account, shown separately from the portfolio above.</div>}
      {on && err && <div className="banner">{err}</div>}
      {on && !d && !err && <div className="muted">Reading your broker account…</div>}
      {on && d && !d.connected && (
        <div className="muted">{d.error || 'Your broker is not connected.'}{' '}
          {me?.allowed && me.configured ? <button className="primary" onClick={() => void connect()}>{me.expired ? 'Reconnect Upstox' : 'Connect Upstox'}</button>
            : me && !me.allowed ? 'Connecting your own broker is for subscribers.' : 'Connect Upstox in Settings (Your broker) once it is set up on the server.'}
        </div>
      )}
      {on && d?.connected && d.rows.length === 0 && <div className="muted">Your broker account shows no delivery holdings.</div>}
      {on && d?.connected && d.rows.length > 0 && (
        <>
          {d.totals && (
            <div className="pfsummary">
              <span>Invested <b>{money(d.totals.invested)}</b></span><span>Value <b>{money(d.totals.value)}</b></span>
              <span>Profit / loss <b className={cls(d.totals.pnl)}>{signed(d.totals.pnl)}{d.totals.pnl_pct !== null ? ` (${d.totals.pnl_pct >= 0 ? '+' : ''}${d.totals.pnl_pct}%)` : ''}</b></span>
            </div>
          )}
          <div className="tblwrap">
            <table className="grid rank">
              <thead><tr><th>Stock</th><th>Qty</th><th>Buy price</th><th>Now</th><th>Invested</th><th>Value</th><th>Today</th><th>Profit / loss</th></tr></thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.symbol}>
                    <td><button className="linklike" onClick={() => onOpen(r.symbol)} title={`Open the ${r.code} chart`}><b>{r.code}</b></button><div className="muted nm">{r.name}</div></td>
                    <td>{r.qty}</td><td>{money(r.avg_price)}</td><td>{money(r.ltp)}</td><td>{money(r.invested)}</td><td>{money(r.value)}</td>
                    <td className={cls(r.day_change)}>{r.day_change_pct === null ? '–' : `${r.day_change_pct >= 0 ? '+' : ''}${r.day_change_pct}%`}</td>
                    <td className={cls(r.pnl)}>{signed(r.pnl)}{r.pnl_pct !== null ? <small> ({r.pnl_pct >= 0 ? '+' : ''}{r.pnl_pct}%)</small> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
