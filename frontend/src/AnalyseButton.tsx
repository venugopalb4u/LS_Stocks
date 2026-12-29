import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type Analysis } from './api'
import { useBackClose } from './backNav'
import Icon from './Icon'
import { compare, readStructure, type StructCall, type Structure } from './structure'
import { isUs, short } from './util'

type Tab = 'summary' | 'swing' | 'structure'
const f2 = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const CALL: Record<StructCall, { text: string; cls: string }> = {
  BUY_PULLBACK: { text: 'BUY ON PULL-BACK', cls: 'buy' }, BOUNCE: { text: 'BOUNCE AT SUPPORT', cls: 'watch' }, HOLD: { text: 'HOLD / ADD ON DIPS', cls: 'buy' },
  WAIT: { text: 'WAIT', cls: 'watch' }, AVOID: { text: 'AVOID', cls: 'sell' }, SELL: { text: 'SELL', cls: 'sell' },
}

/** "Analyse": a written report on the stock, from the 6-month daily chart (channel and HH / HL / LH / LL swings) and from the indicator signals, side by side. */
export default function AnalyseButton({ symbol, className = 'tbtn' }: { symbol: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('summary')
  const [st, setSt] = useState<Structure | null | undefined>() // undefined: loading
  const [an, setAn] = useState<Analysis | null | undefined>()
  const [err, setErr] = useState('')
  useBackClose(open, () => setOpen(false))
  useEffect(() => { setOpen(false) }, [symbol])
  useEffect(() => {
    if (!open) return
    setTab('summary'); setSt(undefined); setAn(undefined); setErr('')
    let live = true
    api.candles(symbol, '1d').then((c) => { if (live) setSt(readStructure(c, Number(localStorage.getItem('ls-zz-mult')) || 2.5)) }).catch((e) => { if (live) { setSt(null); setErr((e as Error).message) } })
    api.analysis(symbol).then((r) => { if (live) setAn(r) }).catch(() => { if (live) setAn(null) })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('keydown', key, true)
    return () => { live = false; document.removeEventListener('keydown', key, true) }
  }, [open, symbol])

  const cur = isUs(symbol) ? '$' : '₹'
  const sw = an?.swing
  const swCls = sw ? (sw.action === 'BUY' ? 'buy' : sw.action === 'SELL' ? 'sell' : 'watch') : 'watch'
  const sCall = st ? CALL[st.call] : null
  const notes = st ? compare(st, an ?? null) : []
  const factors = sw ? [...sw.factors].sort((a, b) => Math.abs(b.weight * b.score) - Math.abs(a.weight * a.score)) : []

  const structureView = st && (
    <>
      <div className="anhead"><span className={`anbadge ${sCall!.cls}`}>{sCall!.text}</span><b>{st.headline}</b></div>
      <ul className="anlist">{st.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
      {st.plan ? (
        <div className="anplan">
          <b>Plan if you take the entry</b>
          <div>Entry zone {cur}{f2(st.plan.entryLow)} to {cur}{f2(st.plan.entryHigh)} · Stop {cur}{f2(st.plan.stop)} (below the support) · Target {cur}{f2(st.plan.target)} (the recent swing high)</div>
          <div>Risk about {st.plan.riskPct.toFixed(1)}% for a reward of about {st.plan.rewardPct.toFixed(1)}%: {st.plan.rr.toFixed(1)} to 1.
            {st.plan.confirm && st.price < st.plan.confirm ? ` Safer, later entry: wait for a daily close above the 20-day average ${cur}${f2(st.plan.confirm)}.` : ''}</div>
        </div>
      ) : st.trend === 'up' ? <div className="muted">No entry plan: the higher low has already been lost.</div> : null}
    </>
  )

  const swingView = an === undefined ? <div className="muted">Loading the indicator signals…</div> : !sw ? <div className="muted">The indicator signals are not available for this stock{err ? '' : ' (or for your account)'}.</div> : (
    <>
      <div className="anhead"><span className={`anbadge ${swCls}`}>{sw.action}</span><b>Swing call (indicators), {sw.horizon}</b><span className="muted"> score {sw.score >= 0 ? '+' : ''}{sw.score.toFixed(2)} · {sw.confidence}% agree</span></div>
      <div className="muted">Built from seven measurements. Note: the <b>trend</b> factor is read from the 20, 50 and 100-day moving averages only, not from the swing highs and lows.</div>
      <table className="antable"><tbody>
        {factors.map((f) => (
          <tr key={f.name}><td>{f.name}</td><td className="muted">{Math.round(f.weight * 100)}%</td><td className={f.score > 0.15 ? 'up' : f.score < -0.15 ? 'down' : 'muted'}>{f.score >= 0 ? '+' : ''}{f.score.toFixed(2)}</td><td>{f.text}</td></tr>
        ))}
      </tbody></table>
      {sw.levels && <div className="muted">Levels from the indicators: entry {cur}{f2(sw.levels.entry)}{sw.levels.stop ? `, stop ${cur}${f2(sw.levels.stop)}` : ''}, target {cur}{f2(sw.levels.target)}{sw.levels.rr ? ` (reward to risk ${sw.levels.rr})` : ''}.</div>}
      {sw.warnings.map((w) => <div key={w} className="muted">{w}</div>)}
      <div className="anhead"><span className={`anbadge ${an!.long_term.action === 'BUY' ? 'buy' : an!.long_term.action === 'SELL' ? 'sell' : 'watch'}`}>{an!.long_term.label ?? an!.long_term.action}</span><b>Long-term call, {an!.long_term.horizon}</b></div>
    </>
  )

  return (
    <>
      <button className={`${className} analbtn`} onClick={() => setOpen(true)} title="Analyse this stock: a written report from the 6-month chart (channel and HH / HL / LH / LL) and from the indicators">
        <Icon name="spike" size={15} /><span className="tbl show">Analyse</span>
      </button>
      {open && createPortal(
        <div className="modalback" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setOpen(false) }}>
          <div className="modalbox anbox" role="dialog" aria-label="Analysis" onPointerDown={(e) => e.stopPropagation()}>
            <div className="modalhead"><b>Analysis · {short(symbol)}{st ? ` · ${cur}${f2(st.price)}` : ''}</b><button className="iconbtn sm" title="Close" onClick={() => setOpen(false)}>×</button></div>
            <div className="anbody">
              <div className="antabs" role="tablist" aria-label="Which call to show">
                {([['summary', 'Summary'], ['swing', 'Swing call (indicators)'], ['structure', 'Structure call (HH / HL)']] as const).map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
                ))}
              </div>
              {st === undefined && <div className="muted">Reading the chart…</div>}
              {st === null && <div className="fielderr">{err || 'Not enough daily history to read the chart (about 6 months are needed).'}</div>}
              {st && tab === 'summary' && (
                <>
                  <div className="ancards">
                    <button className="ancard" onClick={() => setTab('swing')}>
                      <span className="muted">Swing call · indicators</span>
                      {sw ? <><span className={`anbadge ${swCls}`}>{sw.action}</span><span className="muted">{sw.factors.length ? `trend: ${sw.factors.find((f) => f.name === 'trend')?.text ?? ''}` : ''}</span></> : <span className="muted">{an === undefined ? 'Loading…' : 'Not available'}</span>}
                    </button>
                    <button className="ancard" onClick={() => setTab('structure')}>
                      <span className="muted">Structure call · HH / HL on the 6-month chart</span>
                      <span className={`anbadge ${sCall!.cls}`}>{sCall!.text}</span><span className="muted">{st.headline}</span>
                    </button>
                  </div>
                  {notes.map((n, i) => <p key={i} className="annote">{n}</p>)}
                  {structureView}
                </>
              )}
              {st && tab === 'swing' && swingView}
              {st && tab === 'structure' && structureView}
              <div className="muted anfoot">Analysis from the daily chart ({st?.bars ?? 126} bars since {st?.from ?? '…'}) with your ZigZag setting. A guide to the chart, not financial advice.</div>
            </div>
          </div>
        </div>, document.body)}
    </>
  )
}
