import { access } from './auth'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type OptionChain } from './api'
import { oiSummary } from './oiLevels'
import { short } from './util'

type Mode = 'oi' | 'chg' | 'pcr' | 'pain'
const compact = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? '-' : ''
  return a >= 1e7 ? `${s}${(a / 1e7).toFixed(1)} Cr` : a >= 1e5 ? `${s}${(a / 1e5).toFixed(1)} L` : a >= 1e3 ? `${s}${(a / 1e3).toFixed(0)} K` : `${s}${Math.round(a)}`
}
/** round tick steps (1, 2, 5 x 10^n) so the grid lines land on clean numbers */
function ticks(lo: number, hi: number, want = 4): number[] {
  const span = hi - lo || 1, raw = span / want, p = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.001; v += step) out.push(v)
  return out
}

/** OI analysis under the chart: Call / Put open interest per strike with the spot price marked; OI, change in OI, PCR and max pain views. */
export default function OiAnalysis({ symbol, onClose, onSettings, onHelp }: { symbol: string; onClose: () => void; onSettings: () => void; onHelp?: () => void }) {
  const [expiries, setExpiries] = useState<string[]>([])
  const [expiry, setExpiry] = useState('')
  const [mode, setMode] = useState<Mode>('oi')
  const [d, setD] = useState<OptionChain | null>(null)
  const [err, setErr] = useState('')
  const [stamp, setStamp] = useState<Date | null>(null)
  const [w, setW] = useState(800)
  const [chartH, setChartH] = useState(262)
  // the whole panel's height, set by dragging its top edge
  const limit = (h: number) => Math.min(Math.max(h, 220), Math.max(220, window.innerHeight * 0.8))
  const [panelH, setPanelH] = useState(() => limit(Number(localStorage.getItem('ls-oi-h')) || 340))
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    const y0 = e.clientY, h0 = panelH
    let h = h0
    const move = (ev: PointerEvent) => { h = limit(h0 + (y0 - ev.clientY)); setPanelH(h) }
    const up = () => { localStorage.setItem('ls-oi-h', String(h)); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const wrap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setExpiries([]); setExpiry(''); setD(null); setErr('')
    let off = false
    api.optionExpiries(symbol).then((e) => { if (!off) { setExpiries(e); setExpiry(e[0]) } }).catch((e) => { if (!off) setErr(e.message) })
    return () => { off = true }
  }, [symbol])

  const load = useCallback(() => {
    if (!expiry) return
    api.optionChain(symbol, expiry).then((x) => { setD(x); setErr(''); setStamp(new Date()) }).catch((e) => setErr(e.message))
  }, [symbol, expiry])
  useEffect(() => { load(); const t = window.setInterval(load, 15000); return () => window.clearInterval(t) }, [load])

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => { setW(el.clientWidth); setChartH(el.clientHeight) }
    const ro = new ResizeObserver(measure)
    ro.observe(el); measure()
    return () => ro.disconnect()
  }, [err])

  const rows = d?.rows ?? []
  const spot = d?.analysis.spot
  // series per mode: two bars per strike (call, put), or one for PCR / max pain
  const painAt = (k: number) => rows.reduce((a, r) => a + Math.max(0, k - r.strike) * r.call.oi + Math.max(0, r.strike - k) * r.put.oi, 0)
  const series = rows.map((r) =>
    mode === 'oi' ? [r.call.oi, r.put.oi]
    : mode === 'chg' ? [r.call.oi_change, r.put.oi_change]
    : mode === 'pcr' ? [r.pcr ?? 0]
    : [painAt(r.strike)])
  const flat = series.flat()
  const hi = Math.max(0, ...flat), lo = Math.min(0, ...flat)
  const H = Math.max(120, chartH), pl = 56, pr = 8, pt = 26, pb = 58
  const ts = ticks(lo, hi || 1)
  const top = Math.max(ts[ts.length - 1], hi), bot = Math.min(ts[0], lo)
  const y = (v: number) => pt + ((top - v) / (top - bot || 1)) * (H - pt - pb)
  const n = rows.length, bw = n ? (w - pl - pr) / n : 0
  const cx = (i: number) => pl + (i + 0.5) * bw
  let spotX: number | null = null
  if (spot !== undefined && n > 1) {
    const j = rows.findIndex((r, i) => r.strike <= spot && (rows[i + 1]?.strike ?? Infinity) > spot)
    if (j >= 0) spotX = j === n - 1 ? cx(j) : cx(j) + ((spot - rows[j].strike) / (rows[j + 1].strike - rows[j].strike)) * bw
  }
  // ITM / ATM / OTM bands under the strikes. Calls are in the money below the spot, puts above it.
  const atmI = rows.findIndex((r) => r.atm)
  const zones = n > 2 && atmI >= 0 ? [
    { label: 'Calls ITM · Puts OTM', short: 'ITM', x0: pl, x1: cx(atmI) - bw / 2, fill: 'rgba(47,111,207,.16)', tip: 'Strikes below the spot: call options are In The Money (already have value), put options are Out of The Money.' },
    { label: 'ATM', short: 'ATM', x0: cx(atmI) - bw / 2, x1: cx(atmI) + bw / 2, fill: 'rgba(255,152,0,.32)', tip: 'At The Money: the strike closest to the current price.' },
    { label: 'Calls OTM · Puts ITM', short: 'OTM', x0: cx(atmI) + bw / 2, x1: w - pr, fill: 'rgba(130,130,150,.18)', tip: 'Strikes above the spot: call options are Out of The Money (no value yet), put options are In The Money.' },
  ] : []
  // what the strike is for a call and for a put: calls are ITM below the spot, puts above it
  const money = (i: number, k: number) => {
    const r = rows[i]
    if (r.atm) return 'ATM (at the money)'
    const below = spot !== undefined && r.strike < spot
    const callSide = below ? 'ITM (in the money)' : 'OTM (out of the money)', putSide = below ? 'OTM (out of the money)' : 'ITM (in the money)'
    return mode === 'oi' || mode === 'chg' ? (k === 0 ? 'Call ' + callSide : 'Put ' + putSide) : `Calls ${below ? 'ITM' : 'OTM'}, puts ${below ? 'OTM' : 'ITM'}`
  }
  const fmtTick = (v: number) => (mode === 'pcr' ? v.toFixed(1) : compact(v))
  const colors = mode === 'pcr' ? ['#7b5cd6'] : mode === 'pain' ? ['#ff9800'] : ['#d0302a', '#2e9e5b']
  const painMin = mode === 'pain' && n ? series.reduce((bi, s, i) => (s[0] < series[bi][0] ? i : bi), 0) : -1
  const MODES: [Mode, string][] = [['oi', 'OI'], ['chg', 'Chg. OI'], ['pcr', 'PCR'], ['pain', 'Max pain']]

  return (
    <div className="oipanel" style={{ height: panelH }}>
      <div className="oigrip" onPointerDown={startResize} onDoubleClick={() => { setPanelH(limit(340)); localStorage.removeItem('ls-oi-h') }} title="Drag up or down to resize (double-click for the default height)" />
      <div className="oihead">
        <b>OI analysis</b>
        <span className="oisym">{short(symbol)}</span>
        {expiries.length > 0 && <select value={expiry} onChange={(e) => setExpiry(e.target.value)}>{expiries.map((x) => <option key={x}>{x}</option>)}</select>}
        <div className="oimodes">{MODES.map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>
        {d && <span className="muted oikpi">PCR {d.analysis.pcr ?? '–'} · Max pain {d.analysis.max_pain} · Support {d.analysis.support} · Resistance {d.analysis.resistance}</span>}
        <div className="grow" />
        {onHelp && <button className="iconbtn sm" title="Open the guide: how to read OI analysis" onClick={onHelp}>?</button>}
        <button className="iconbtn sm" title="Close OI analysis" onClick={onClose}>×</button>
      </div>
      {err ? (
        <div className="infobox"><b>OI analysis unavailable</b><div>{access.admin ? err : 'Option data is not available right now.'}</div>{access.admin && /Upstox/i.test(err) && <button onClick={onSettings}>Open Settings</button>}</div>
      ) : (
        <div ref={wrap} className="oichart">
          {!d ? <div className="muted oiload">Loading option data…</div> : (
            <svg width={w} height={H}>
              {ts.map((v) => (
                <g key={v}><line x1={pl} x2={w - pr} y1={y(v)} y2={y(v)} className="oigrid" /><text x={pl - 6} y={y(v) + 4} textAnchor="end" className="oitick">{fmtTick(v)}</text></g>
              ))}
              {mode === 'pcr' && <line x1={pl} x2={w - pr} y1={y(1)} y2={y(1)} className="oiref" />}
              {series.map((s, i) => s.map((v, k) => {
                const sw = Math.min(14, bw / (s.length + 1)), x = cx(i) + (k - (s.length - 1) / 2) * (sw + 1) - sw / 2
                const y0 = y(0), y1 = y(v)
                return <rect key={`${i}-${k}`} x={x} y={Math.min(y0, y1)} width={sw} height={Math.max(1, Math.abs(y1 - y0))} fill={i === painMin ? '#2e9e5b' : colors[k]}><title>{`${rows[i].strike} · ${money(i, k)}\n${mode === 'pcr' ? 'PCR ' + v.toFixed(2) : mode === 'pain' ? 'Payout ' + compact(v) : (k === 0 ? 'Call ' : 'Put ') + (mode === 'chg' ? 'change in OI ' : 'OI ') + compact(v)}`}</title></rect>
              }))}
              {rows.map((r, i) => (i % Math.ceil(n / Math.max(1, Math.floor((w - pl) / 56))) === 0 ? <text key={r.strike} x={cx(i)} y={H - pb + 15} textAnchor="middle" className="oitick">{r.strike}</text> : null))}
              {zones.map((z) => (
                <g key={z.label}>
                  <rect x={z.x0} y={H - pb + 24} width={Math.max(0, z.x1 - z.x0)} height={22} rx={3} fill={z.fill}><title>{z.tip}</title></rect>
                  <text x={(z.x0 + z.x1) / 2} y={H - pb + 39} textAnchor="middle" className="oizone">{z.x1 - z.x0 > z.label.length * 6.4 ? z.label : z.short}</text>
                </g>
              ))}
              {spotX !== null && (
                <g><line x1={spotX} x2={spotX} y1={pt - 4} y2={H - pb} className="oispot" /><text x={spotX} y={pt - 10} textAnchor="middle" className="oitick">Spot price: {spot?.toFixed(2)}</text></g>
              )}
            </svg>
          )}
        </div>
      )}
      {d && (() => {
        const s = oiSummary(d)
        return s && (
          <div className="oilevels">
            <span className="down" title="Strike above the price with the most Call OI. Option sellers defend it, so price often stalls there.">Resistance <b>{s.resistance}</b> <small>(avg {s.resistanceAvg.toFixed(1)})</small></span>
            <span className="up" title="Strike below the price with the most Put OI. Option sellers defend it, so price often bounces there.">Support <b>{s.support}</b> <small>(avg {s.supportAvg.toFixed(1)})</small></span>
            <span className="muted">Buy near support with a stop just below it; book profit or sell near resistance. A close beyond a level means option sellers are giving way. Show them on the chart from Indicators ▾ → OI support / resistance. A guide, not advice.</span>
          </div>
        )
      })()}
      <div className="muted oiexplain">
        <b>ITM</b> (in the money): the option already has value if exercised now, calls at strikes below the price and puts above it. <b>ATM</b> (at the money): the strike nearest the price.
        <b> OTM</b> (out of the money): no value yet, calls above the price and puts below it. Most OI piles up at OTM strikes, which become the support and resistance levels.
      </div>
      <div className="oifoot">
        {mode === 'pcr' || mode === 'pain' ? (
          <span className="legend"><i style={{ background: colors[0] }} />{mode === 'pcr' ? 'Put / Call OI ratio per strike (dashed line = 1)' : 'Total payout to option buyers if expiry is at this strike (green = max pain)'}</span>
        ) : (
          <span className="legend"><i style={{ background: colors[0] }} />Call {mode === 'chg' ? 'change in OI' : 'OI'} <i style={{ background: colors[1], marginLeft: 12 }} />Put {mode === 'chg' ? 'change in OI' : 'OI'}</span>
        )}
        <div className="grow" />
        {expiry && <span className="muted">Expiry {expiry}</span>}
        {stamp && <span className="muted">Last updated {stamp.toLocaleString()} <button className="iconbtn sm" title="Refresh now" onClick={load}>↻</button></span>}
      </div>
    </div>
  )
}
