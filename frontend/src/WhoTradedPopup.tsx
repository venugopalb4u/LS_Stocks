import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type WhoTraded } from './api'
import { useBackClose } from './backNav'
import { short } from './util'

const KIND: Record<WhoTraded['clients'][number]['kind'], string> = { fii: 'Foreign fund', dii: 'Indian fund / insurer', trading: 'Trading firm', other: 'Other client' }
const LEAN_CLS: Record<WhoTraded['lean'], string> = { churn: 'watch', buying: 'buy', selling: 'sell', transfer: 'watch', mixed: 'watch', none: 'watch' }
const n0 = (n: number) => n.toLocaleString('en-IN')
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const cr = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}₹${Math.abs(v).toFixed(Math.abs(v) >= 10 ? 1 : 2)} Cr`

/** "Who traded": opened from a big-volume tag on the chart. Names the clients NSE lists in bulk and block deals that day, with the delivery % and company news,
 *  and says plainly when the volume cannot be traced to a named buyer. */
export default function WhoTradedPopup({ symbol, date, ratio, onClose }: { symbol: string; date: string; ratio: number; onClose: () => void }) {
  const [d, setD] = useState<WhoTraded | null | undefined>() // undefined: loading
  const [err, setErr] = useState('')
  const closeRef = useRef(onClose)
  closeRef.current = onClose // the chart re-renders on every price tick with a new onClose; read it here so that never reloads the popup
  const close = useCallback(() => closeRef.current(), [])
  useBackClose(true, close)
  useEffect(() => {
    let live = true
    setD(undefined); setErr('')
    api.whoTraded(symbol, date).then((r) => { if (live) setD(r) }).catch((e) => { if (live) { setD(null); setErr((e as Error).message) } })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    document.addEventListener('keydown', key, true)
    return () => { live = false; document.removeEventListener('keydown', key, true) }
  }, [symbol, date, close])

  const f = d?.facts
  return createPortal(
    <div className="modalback" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) close() }}>
      <div className="modalbox anbox whobox" role="dialog" aria-label="Who traded" onPointerDown={(e) => e.stopPropagation()}>
        <div className="modalhead"><b>Who traded · {short(symbol)} · {day(date)}</b><button className="iconbtn sm" title="Close" onClick={close}>×</button></div>
        <div className="anbody">
          {d === undefined && <div className="muted">Asking NSE for that day's deals, delivery and news…</div>}
          {d === null && <div className="fielderr">{err || 'Could not read the deals for that day.'}</div>}
          {d && f && (
            <>
              <div className="whofacts">
                <div><span>Volume</span><b>{f.volume ? `${(f.volume / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 })} lakh` : '–'}</b><small>{(f.ratio ?? ratio).toFixed(1)}× the usual</small></div>
                <div><span>Price that day</span><b className={(f.change_pct ?? 0) >= 0 ? 'up' : 'down'}>{f.change_pct === null ? '–' : `${f.change_pct >= 0 ? '+' : ''}${f.change_pct.toFixed(1)}%`}</b>{f.close !== null && <small>closed {f.close.toLocaleString('en-IN')}</small>}</div>
                <div title="The share of the day's traded shares that were actually taken home. A low figure means most of the volume was bought and sold again the same day."><span>Delivery</span><b className={f.deliv_pct === null ? '' : f.deliv_pct < 25 ? 'down' : f.deliv_pct >= 50 ? 'up' : ''}>{f.deliv_pct === null ? '–' : `${f.deliv_pct.toFixed(1)}%`}</b><small>{f.deliv_pct === null ? 'not published yet' : 'taken home'}</small></div>
                <div><span>Trades</span><b>{f.trades ? `${(f.trades / 1e5).toFixed(2)} lakh` : '–'}</b><small>{f.volume && f.trades ? `${Math.round(f.volume / f.trades)} shares each` : ''}</small></div>
              </div>
              {d.via_nse && <div className="muted">BSE chart: showing the NSE listing ({short(d.via_nse)}), where the public deal list is published. The volume here is NSE's.</div>}
              <div className="anhead"><span className={`anbadge ${LEAN_CLS[d.lean]}`}>{d.lean_text.toUpperCase()}</span></div>
              <ul className="anlist">{d.notes.map((t, i) => <li key={i}>{t}</li>)}</ul>

              {d.clients.length > 0 && (
                <>
                  <h4 className="whohead">Clients NSE named that day</h4>
                  <div className="whotable">
                    <table className="antable">
                      <thead><tr><th>Client</th><th>Bought</th><th>Sold</th><th>Net</th></tr></thead>
                      <tbody>
                        {d.clients.map((c) => (
                          <tr key={c.client}>
                            <td><b>{c.client}</b><div><span className={`whokind ${c.kind}`}>{KIND[c.kind]}</span>{c.churn && <span className="whokind churn" title="It bought and sold almost the same number of shares: it ended the day with about what it started with">round trip</span>}<span className="muted"> {c.deal} deal</span></div></td>
                            <td>{c.buy_qty ? <>{n0(c.buy_qty)}<div className="muted nm">@ {c.buy_avg}</div></> : <span className="muted">–</span>}</td>
                            <td>{c.sell_qty ? <>{n0(c.sell_qty)}<div className="muted nm">@ {c.sell_avg}</div></> : <span className="muted">–</span>}</td>
                            <td className={c.churn ? 'muted' : c.net_cr >= 0 ? 'up' : 'down'}><b>{cr(c.net_cr)}</b><div className="muted nm">{c.net_qty >= 0 ? '+' : ''}{n0(c.net_qty)} shares</div></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {d.news.length > 0 && (
                <>
                  <h4 className="whohead">Company announcements around the day</h4>
                  <ul className="anlist">{d.news.map((x, i) => <li key={i}><b>{x.title}</b> <span className="muted">{x.date}</span>{x.text && <div className="muted nm">{x.text}</div>}</li>)}</ul>
                </>
              )}
              {d.holding && <div className="muted">Promoter holding {d.holding.promoter.toFixed(2)}%{d.holding.promoter_change ? ` (${d.holding.promoter_change > 0 ? '+' : ''}${d.holding.promoter_change.toFixed(2)} on the quarter before)` : ', unchanged on the quarter before'}, public {d.holding.public?.toFixed(2) ?? '–'}% at {day(d.holding.quarter)}.</div>}
              <div className="muted anfoot">NSE names a client only in bulk deals (a day's trades of 0.5% of the company's shares or more) and block deals, published after the close. It does not say who made up the rest of the volume, and mutual fund holdings are in the fund houses' own monthly reports. A reading of public data, not advice.</div>
            </>
          )}
        </div>
      </div>
    </div>, document.body)
}
