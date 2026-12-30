import { useEffect, useState } from 'react'
import { api, type FlowDay, type Pulse } from './api'
import { fmt } from './util'

const d = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
const cr = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : '−'}₹${Math.abs(Math.round(v)).toLocaleString('en-IN')} Cr`)
const tone = (v: number | null | undefined) => ((v ?? 0) >= 0 ? 'up' : 'down')

function Flow({ title, who, f }: { title: string; who: string; f: Pulse['fii'] }) {
  const n = f.days.length
  return (
    <div className="pulsecard" title={`${who}: money put in (buying) minus money taken out (selling) in the cash market, in crore rupees`}>
      <div className="pulsehead"><b>{title}</b><span className="muted">last {f.wanted} days</span></div>
      <div className={`pulsetotal ${tone(f.total)}`}>{n ? cr(f.total) : '–'}<small>{n ? (f.total >= 0 ? 'net buying' : 'net selling') : ''}{n && n < f.wanted ? ` · ${n} of ${f.wanted} days so far` : ''}</small></div>
      <ul className="pulsedays">
        {f.days.map((x: FlowDay) => <li key={x.date}><span>{d(x.date)}</span><b className={tone(x.net)}>{cr(x.net)}</b><small className="muted">bought ₹{Math.round(x.buy ?? 0).toLocaleString('en-IN')} · sold ₹{Math.round(x.sell ?? 0).toLocaleString('en-IN')}</small></li>)}
      </ul>
    </div>
  )
}

/** Home strip: market open tomorrow?, the last two Nifty sessions, and FII / DII net buying or selling by day. */
export default function PulseStrip() {
  const [p, setP] = useState<Pulse | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let off = false
    const load = () => api.pulse().then((x) => { if (!off) { setP(x); setErr('') } }).catch((e: Error) => { if (!off) setErr(e.message) })
    load()
    const t = window.setInterval(load, 600000)
    return () => { off = true; window.clearInterval(t) }
  }, [])
  if (err && !p) return <section className="homegroup"><h3>Market pulse</h3><div className="muted">{err}</div></section>
  if (!p) return null
  const s = p.session
  return (
    <section className="homegroup">
      <h3>Market pulse<span className="muted"> · tomorrow, the last two Nifty sessions, FII and DII flows</span></h3>
      <div className="pulsegrid">
        <div className={`pulsecard session ${s.open ? 'open' : 'shut'}`}>
          <div className="pulsehead"><b>Tomorrow · {d(s.tomorrow)}</b></div>
          <div className={`pulsetotal ${s.open ? 'up' : 'down'}`}>{s.open ? 'Market open' : 'Market closed'}<small>{s.open ? 'NSE trades 9:15 am to 3:30 pm' : `${s.reason}. Opens again ${s.next_open_weekday}, ${d(s.next_open)}`}</small></div>
        </div>
        <div className="pulsecard">
          <div className="pulsehead"><b>Nifty 50</b><span className="muted">last two sessions</span></div>
          <ul className="pulsedays">
            {[...p.nifty].reverse().map((x) => (
              <li key={x.date}><span>{d(x.date)}</span><b>{fmt(x.close)}</b>
                <small className={tone(x.change)}>{x.change === null ? '' : `${x.change >= 0 ? '▲ +' : '▼ −'}${fmt(Math.abs(x.change))} (${x.change_pct! >= 0 ? '+' : ''}${x.change_pct}%)`}</small>
                <small className="muted">open {fmt(x.open)} · high {fmt(x.high)} · low {fmt(x.low)}</small></li>
            ))}
          </ul>
        </div>
        <Flow title="FII / FPI" who="Foreign investors" f={p.fii} />
        <Flow title="DII" who="Indian funds, insurers and banks" f={p.dii} />
      </div>
      <div className="muted nm">FII and DII figures are NSE's provisional cash-market totals, published after the close. NSE gives only the latest day, so the days build up here day by day.</div>
    </section>
  )
}
