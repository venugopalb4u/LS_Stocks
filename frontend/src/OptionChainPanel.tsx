import { access } from './auth'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, type OptionChain } from './api'
import Icon from './Icon'
import { cls, fmt, pct, short } from './util'

const compact = (n: number) =>
  Math.abs(n) >= 1e7 ? (n / 1e7).toFixed(2) + ' Cr' : Math.abs(n) >= 1e5 ? (n / 1e5).toFixed(2) + ' L' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n))
const signed = (n: number) => (n > 0 ? '+' : '') + compact(n)
const labelClass = (l: string) => (l === 'BULLISH' ? 'buy' : l === 'BEARISH' ? 'sell' : 'watch')
const buildupClass = (b?: string | null) => (b === 'Long buildup' || b === 'Short covering' ? 'up' : b ? 'down' : '')

export default function OptionChainPanel({ symbol, onSettings, variant = 'page' }: { symbol: string; onSettings: () => void; variant?: 'page' | 'popup' }) {
  const popup = variant === 'popup'
  const scroller = useRef<HTMLDivElement>(null)
  const bandRow = useRef<HTMLTableRowElement>(null)
  const centred = useRef('')
  const [more, setMore] = useState(false) // popup: show the full signal cards above the table
  const [expiries, setExpiries] = useState<string[]>([])
  const [expiry, setExpiry] = useState('')
  const [mode, setMode] = useState<'ltp' | 'oi' | 'greeks'>('oi')
  const [d, setD] = useState<OptionChain | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setExpiries([]); setExpiry(''); setD(null); setErr(''); setLoading(true)
    let off = false
    api.optionExpiries(symbol).then((e) => { if (!off) { setExpiries(e); setExpiry(e[0]) } })
      .catch((e) => { if (!off) { setErr(e.message); setLoading(false) } })
    return () => { off = true }
  }, [symbol])

  useEffect(() => {
    if (!expiry) return
    let off = false
    const load = () => api.optionChain(symbol, expiry)
      .then((x) => { if (!off) { setD(x); setErr(''); setLoading(false) } })
      .catch((e) => { if (!off) { setErr(e.message); setLoading(false) } })
    load()
    const t = window.setInterval(load, 15000)
    return () => { off = true; window.clearInterval(t) }
  }, [symbol, expiry])

  // put the current price in the middle of the list (once per stock/expiry, not on every 15 s refresh)
  const center = () => {
    const sc = scroller.current, band = bandRow.current
    if (sc && band) sc.scrollTop = band.offsetTop - sc.clientHeight / 2 + band.offsetHeight / 2
  }
  useLayoutEffect(() => {
    const k = `${symbol}|${expiry}`
    if (d && centred.current !== k) { center(); centred.current = k }
  })

  if (err) {
    return (
      <div className="infobox">
        <b>Option chain unavailable</b>
        <div>{access.admin ? err : 'Option data is not available right now.'}</div>
        {access.admin && /Upstox/i.test(err) && <button onClick={onSettings}>Open Settings</button>}
      </div>
    )
  }
  if (loading || !d) return <div className="muted pad">Loading option chain…</div>

  const a = d.analysis
  const maxOi = Math.max(1, ...d.rows.flatMap((r) => [r.call.oi, r.put.oi]))
  const lastBelow = [...d.rows].reverse().find((r) => r.strike <= a.spot)?.strike
  const band = (
    <tr className="spotband" key="spot" ref={bandRow}>
      <td colSpan={5}>
        <b className={buildupClass(a.buildup)}>{a.buildup ?? 'Spot'}</b> {fmt(a.spot)}
      </td>
    </tr>
  )

  return (
    <div className={`optwrap ${popup ? 'inpop' : ''}`}>
      {popup && (
        <div className="popsummary">
          {a.signal && <span className={`badge ${labelClass(a.signal.label)}`}>{a.signal.label}</span>}
          <span>PCR <b>{a.pcr ?? '–'}</b></span>
          <span>Max pain <b>{fmt(a.max_pain)}</b></span>
          <span className="up">S <b>{fmt(a.support)}</b></span>
          <span className="down">R <b>{fmt(a.resistance)}</b></span>
        </div>
      )}
      {(!popup || more) && <div className={`optsummary ${popup ? 'inpopsum' : ''}`}>
        <div className="card">
          {a.signal ? <div className="cardhead"><b>OI signal</b> <span className={`badge ${labelClass(a.signal.label)}`}>{a.signal.label}</span>
            <span className="muted">score {a.signal.score > 0 ? '+' : ''}{a.signal.score}</span></div>
            : <div className="cardhead"><b>Open interest</b></div>}
          <div className="lvls">
            <span>PCR <b>{a.pcr ?? '–'}</b></span>
            <span>Max pain <b>{fmt(a.max_pain)}</b></span>
            <span className="up">Support <b>{fmt(a.support)}</b></span>
            <span className="down">Resistance <b>{fmt(a.resistance)}</b></span>
          </div>
          {a.signal && <table className="factors"><tbody>
              {a.signal.factors.map((f) => (
                <tr key={f.name}><td className="fname">{f.name.replace('_', ' ')}</td>
                  <td className="fbar"><span className={`bar ${f.score >= 0 ? 'pos' : 'neg'}`} style={{ width: `${Math.abs(f.score) * 50}%`, [f.score >= 0 ? 'left' : 'right']: '50%' }} /></td>
                  <td className="ftext">{f.text}</td></tr>
              ))}
            </tbody></table>}
          <div className="muted hint">Total OI: calls {compact(a.totals.call_oi)} ({signed(a.totals.call_oi_change)} today), puts {compact(a.totals.put_oi)} ({signed(a.totals.put_oi_change)} today)</div>
        </div>
        <div className="card">
          <div className="cardhead"><b>Biggest OI moves</b></div>
          <table className="factors"><tbody>
            {a.key_strikes.length === 0 && <tr><td className="muted">No OI change data yet today.</td></tr>}
            {a.key_strikes.map((k) => (
              <tr key={k.type + k.strike}>
                <td className="fname">{short(symbol)} {fmt(k.strike).replace('.00', '')} {k.type}</td>
                <td className={buildupClass(k.buildup)}><b>{k.buildup}</b></td>
                <td className="ftext">OI {signed(k.oi_change)} ({pct(k.oi_change_pct)}), premium {pct(k.ltp_change_pct)}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
      </div>}

      <div className="chainbar">
        <div className="seg">
          {(['ltp', 'oi', 'greeks'] as const).map((m) => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m === 'ltp' ? 'LTP' : m === 'oi' ? 'OI' : 'Greeks'}</button>)}
        </div>
        <label className="row muted">Expiry
          <select value={expiry} onChange={(e) => setExpiry(e.target.value)}>
            {expiries.map((x) => <option key={x} value={x}>{new Date(x).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</option>)}
          </select>
        </label>
        {popup && <button className="iconbtn sm" title="Scroll to the current price" onClick={center}>◎</button>}
        {popup && <button className={more ? 'on' : ''} title="Show the full OI signal breakdown" onClick={() => setMore(!more)}>Details</button>}
      </div>

      <div className="chainscroll" ref={scroller}>
      <table className="chain">
        <thead><tr>
          <th>{mode === 'greeks' ? 'IV' : 'OI'}</th><th>{mode === 'greeks' ? 'Delta' : 'Call LTP'}</th><th>Strike</th>
          <th>{mode === 'greeks' ? 'Delta' : 'Put LTP'}</th><th>{mode === 'greeks' ? 'IV' : 'OI'}</th>
        </tr></thead>
        <tbody>
          {d.rows.flatMap((r) => {
            // calls are in the money below the spot, puts above it (the shaded cells)
            const callItm = !r.atm && r.strike < a.spot, putItm = !r.atm && r.strike > a.spot
            const row = (
              <tr key={r.strike} className={r.atm ? 'atm' : ''}>
                <td className={`oicell call ${callItm ? 'itm' : ''}`} title={r.atm ? 'ATM: at the money' : callItm ? 'Call is ITM (in the money)' : 'Call is OTM (out of the money)'}>
                  {mode === 'greeks' ? (r.call.iv?.toFixed(1) ?? '–') : <>
                    <span className="oibar" style={{ width: `${(r.call.oi / maxOi) * 100}%` }} />
                    <span className="oitxt">{compact(r.call.oi)}<small className={cls(r.call.oi_change)}>{pct(r.call.oi_change_pct)}</small></span></>}
                </td>
                <td>{mode === 'greeks' ? (r.call.delta?.toFixed(2) ?? '–') : <>{fmt(r.call.ltp)}<small className={cls(r.call.ltp_change_pct)}>{pct(r.call.ltp_change_pct)}</small></>}</td>
                <td className="strike"><b>{fmt(r.strike).replace('.00', '')}</b><small>{r.atm ? 'ATM · ' : ''}PCR {r.pcr ?? '–'}</small></td>
                <td>{mode === 'greeks' ? (r.put.delta?.toFixed(2) ?? '–') : <>{fmt(r.put.ltp)}<small className={cls(r.put.ltp_change_pct)}>{pct(r.put.ltp_change_pct)}</small></>}</td>
                <td className={`oicell put ${putItm ? 'itm' : ''}`} title={r.atm ? 'ATM: at the money' : putItm ? 'Put is ITM (in the money)' : 'Put is OTM (out of the money)'}>
                  {mode === 'greeks' ? (r.put.iv?.toFixed(1) ?? '–') : <>
                    <span className="oibar" style={{ width: `${(r.put.oi / maxOi) * 100}%` }} />
                    <span className="oitxt">{compact(r.put.oi)}<small className={cls(r.put.oi_change)}>{pct(r.put.oi_change_pct)}</small></span></>}
                </td>
              </tr>
            )
            return r.strike === lastBelow ? [row, band] : [row]
          })}
        </tbody>
      </table>
      </div>
      <div className="moneylegend"><span className="sw itm" /> ITM (in the money) <span className="sw atm" /> ATM (at the money, nearest the price) <span className="sw" /> OTM (out of the money)</div>
      {!popup && <div className="muted hint"><Icon name="search" size={12} /> Refreshes every 15 s. OI change is versus the previous day. Support/resistance come from where option writers hold the most open interest.</div>}
    </div>
  )
}
