import { useBackClose } from './backNav'
import { useEffect, useState, type MutableRefObject, type ReactNode } from 'react'
import StockLogo from './StockLogo'
import { api, type Candles, type StockCheck } from './api'
import ChartPane from './ChartPane'
import type { Theme } from './theme'
import { useDrag } from './useDrag'
import { useWinMode, WinButtons } from './winMode'
import { fmt, short } from './util'

const SIZE_KEY = 'ls-cmp-size2'
const startSize = (): { w: number; h: number } => {
  const max = { w: window.innerWidth * 0.98, h: window.innerHeight * 0.96 }
  const def = { w: Math.min(1400, window.innerWidth - 440), h: window.innerHeight * 0.94 } // leaves the watchlist (left) visible
  try {
    const v = { ...def, ...JSON.parse(localStorage.getItem(SIZE_KEY) ?? '{}') }
    return { w: Math.min(v.w, max.w), h: Math.min(v.h, max.h) }
  } catch { return def }
}

type Row = Partial<StockCheck>
const ORDER = { good: 2, wait: 1, avoid: 0 } as const
const VERDICT = { good: 'Setup lines up', wait: 'Wait or buy small', avoid: 'Not a good buy now' } as const
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`)
const buyRatio = (r: Row) => r.vol_q?.buy?.ratio ?? 0
const sellRatio = (r: Row) => r.vol_q?.sell?.ratio ?? 0

/** The index of the best value (ties and missing values give no winner). */
function bestOf(vals: (number | null | undefined)[], higher: boolean): number {
  let at = -1, best = 0
  vals.forEach((v, i) => { if (v === null || v === undefined) return; if (at < 0 || (higher ? v > best : v < best)) { at = i; best = v } })
  return at >= 0 && vals.filter((v) => v === best).length === 1 ? at : -1
}

/** Which stock is the best buy: a better verdict first, then the higher score. Returns its position and the reasons. */
function pickBest(syms: string[], rows: Record<string, Row>) {
  const ok = syms.map((s, i) => ({ s, i, r: rows[s] })).filter((x) => x.r && x.r.check)
  if (ok.length < 2) return null
  const top = [...ok].sort((a, b) => ORDER[b.r.check!.verdict] - ORDER[a.r.check!.verdict] || (b.r.score ?? 0) - (a.r.score ?? 0))[0]
  const others = ok.filter((x) => x !== top)
  const w = top.r, why: string[] = []
  const beats = (f: (r: Row) => number | null | undefined, higher: boolean) => others.every((o) => { const a = f(w), b = f(o.r); return a !== null && a !== undefined && (b === null || b === undefined || (higher ? a > b : a < b)) })
  if (beats((r) => r.score, true)) why.push(`the highest score (${w.score} against ${others.map((o) => o.r.score).join(' and ')})`)
  if (w.uptrend && others.some((o) => !o.r.uptrend)) why.push('in a confirmed uptrend while another is not')
  if (w.rr && beats((r) => r.rr, true)) why.push(`the best reward against risk (${w.rr}:1)`)
  if (w.channel && w.channel.pos <= 45 && beats((r) => r.channel?.pos, false)) why.push(`the cheapest place in its channel (${w.channel.pos}% up)`)
  if (buyRatio(w) >= 2 && others.every((o) => buyRatio(w) > buyRatio(o.r))) why.push(`the strongest buying volume (${buyRatio(w)}× the usual)`)
  if (w.delivery && w.delivery.latest >= 50 && beats((r) => r.delivery?.latest, true)) why.push(`the highest delivery % (${w.delivery.latest}%)`)
  const bads = w.check!.checks.filter((c) => c.status === 'bad').map((c) => c.title.toLowerCase())
  return { i: top.i, sym: top.s, verdict: w.check!.verdict, why, bads }
}

/** Two or three watchlist stocks side by side: a line chart of each (last 6 months), the checklist numbers in a table below, and a pick for the best buy.
 *  It does not block the page: the watchlist behind it stays clickable, and the stocks shown follow the ticks there (× in a column removes one). */
export default function ComparePopup({ symbols, theme, marketOpen, cache, onBuy, onOpen, onRemove, onClose }: {
  symbols: string[]; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
  onBuy: (symbol: string, price?: number) => void; onOpen: (symbol: string) => void; onRemove: (symbol: string) => void; onClose: () => void
}) {
  const [rows, setRows] = useState<Record<string, Row>>({}) // what has been loaded so far, kept while stocks come and go
  const [err, setErr] = useState('')
  const [size] = useState(startSize)
  const win = useWinMode()
  useBackClose(true, onClose)
  const { ref, pos, handle } = useDrag('ls-cmp-pos2', { x: Math.max(0, window.innerWidth - size.w - 8), y: Math.max(0, (window.innerHeight - size.h) / 2) })
  // remember the size after the corner is dragged
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => localStorage.setItem(SIZE_KEY, JSON.stringify({ w: el.offsetWidth, h: el.offsetHeight })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  const symKey = symbols.join(',')
  useEffect(() => {
    const missing = symKey.split(',').filter((s) => s && !(s in rows))
    if (!missing.length) return
    let off = false
    setErr('')
    api.stockCheck(missing).then((r) => { if (!off) setRows((cur) => ({ ...cur, ...r })) }).catch((e) => { if (!off) setErr((e as Error).message) })
    return () => { off = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symKey])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  const r = (s: string): Row => rows[s] ?? {}
  const best = pickBest(symbols, rows)
  const cols = Math.max(symbols.length, 2)

  // one table row: a label, a cell per stock, and (optionally) which stock wins it
  const line = (label: string, cell: (x: Row, s: string) => ReactNode, win?: (number | null | undefined)[]) => {
    const w = win ? bestOf(win, true) : -1
    return (
      <tr key={label}>
        <th scope="row">{label}</th>
        {symbols.map((s, i) => <td key={s} className={i === w ? 'cmpbest' : ''}>{s in rows ? cell(r(s), s) : <span className="muted">…</span>}</td>)}
      </tr>
    )
  }
  const lowWin = (f: (x: Row) => number | null | undefined) => symbols.map((s) => { const v = f(r(s)); return v === null || v === undefined ? null : -v }) // lower is better: flip the sign

  return (
    <div className="cmplayer">
      <div ref={ref} className={`cmpbox ${win.mode}`} style={win.style({ left: pos.x, top: pos.y, width: size.w, height: size.h })} role="dialog" aria-label="Compare stocks">
        <div className="cmphead" {...handle} title="Drag to move; resize from the bottom-right corner">
          <b>Compare</b><span className="muted">{symbols.map(short).join(' · ')}</span>
          <span className="muted cmphint">Tick or untick stocks in the watchlist to change this (up to 3)</span>
          <div className="grow" />
          <WinButtons mode={win.mode} setMode={win.setMode} onClose={onClose} />
        </div>
        {err && <div className="fielderr">{err}</div>}

        {symbols.length < 2 && <div className="cmpwinner wait">{symbols.length === 0 ? 'No stocks chosen.' : `${short(symbols[0])} is chosen.`} Tick {symbols.length === 0 ? 'two or three' : 'another'} in the watchlist on the left to compare. This window stays open while you do.</div>}
        {best && symbols.length >= 2 && (
          <div className={`cmpwinner ${best.verdict}`}>
            <b>{best.verdict === 'avoid' ? `None looks good to buy right now. Closest: ${short(best.sym)}` : `Best to buy: ${short(best.sym)}`}</b>
            {best.why.length > 0 && <div>{best.verdict === 'avoid' ? 'It scores best of the three, but ' : 'Because it has '}{best.why.join(', ')}.{best.verdict === 'avoid' ? ' Its checklist still has failures.' : ''}</div>}
            {best.bads.length > 0 && best.verdict !== 'avoid' && <div className="cmpcaution">Watch out: {best.bads.join(', ')}.</div>}
          </div>
        )}

        <div className="cmpcharts" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {symbols.map((s, i) => (
            <div key={s} className={`cmpcell ${symbols.length >= 2 && best?.i === i ? 'win' : ''}`}>
              <button className="iconbtn sm cmpremove" title={`Remove ${short(s)} from the comparison (you can then tick another in the watchlist)`} onClick={() => onRemove(s)}>×</button>
              <div className="cmpcellhead">
                <StockLogo symbol={s} /><b>{short(s)}</b>
                {r(s).price !== undefined && <span>{fmt(r(s).price)}</span>}
                {r(s).check && <span className={`cmpverdict ${r(s).check!.verdict}`}>{VERDICT[r(s).check!.verdict]}</span>}
                {symbols.length >= 2 && best?.i === i && <span className="cmpstar" title="Best to buy of these">★ best</span>}
              </div>
              <div className="cmpchart">
                <ChartPane symbol={s} startClean line compact theme={theme} marketOpen={marketOpen} cache={cache} defaultInterval="1d" />
              </div>
            </div>
          ))}
          {symbols.length < 2 && <div className="cmpcell cmpempty"><span className="muted">Tick a stock in the watchlist to add it here</span></div>}
        </div>

        {symbols.length > 0 && <table className="grid cmptable">
          <thead><tr><th />{symbols.map((s) => <th key={s}>{short(s)}</th>)}</tr></thead>
          <tbody>
            {line('Verdict', (x) => x.check ? <span className={`cmpverdict ${x.check.verdict}`}>{VERDICT[x.check.verdict]}</span> : '–')}
            {line('Score (0 to 100)', (x) => <b>{x.score ?? '–'}</b>, symbols.map((s) => r(s).score))}
            {line('Uptrend', (x) => x.uptrend ? <span className="up">✓ rising channel, HH then HL</span> : <span className="down">✕ not an uptrend</span>)}
            {line('Place in channel', (x) => x.channel ? <>{x.channel.pos}% <span className="muted">({fmt(x.channel.lower)} to {fmt(x.channel.upper)})</span></> : '–', lowWin((x) => x.channel?.pos))}
            {line('Reward : risk', (x) => x.rr ? <><b>{x.rr >= 10 ? '10+' : x.rr}:1</b><div className="muted nm">stop {fmt(x.stop ?? undefined)} · target {fmt(x.target ?? undefined)}</div></> : '–', symbols.map((s) => r(s).rr))}
            {line('Heaviest buying (10 days)', (x) => x.vol_q?.buy ? <><b className="up">{x.vol_q.buy.ratio}×</b> <span className="muted">{x.vol_q.buy.days_ago === 0 ? 'today' : `${x.vol_q.buy.days_ago} days ago`}{x.vol_q.buy.at_low ? ', at the swing low' : ''}</span></> : '–', symbols.map((s) => buyRatio(r(s))))}
            {line('Heaviest selling (10 days)', (x) => x.vol_q?.sell ? <><b className="down">{x.vol_q.sell.ratio}×</b> <span className="muted">{x.vol_q.sell.days_ago === 0 ? 'today' : `${x.vol_q.sell.days_ago} days ago`}</span></> : <span className="muted">none</span>, lowWin((x) => sellRatio(x)))}
            {line('Delivery %', (x) => x.delivery ? <>{x.delivery.latest}% <span className="muted">(avg {x.delivery.avg}%)</span></> : <span className="muted">n/a</span>, symbols.map((s) => r(s).delivery?.latest))}
            {line('RSI', (x) => x.rsi !== undefined ? <>{x.rsi.toFixed(0)} <span className={x.rsi > (x.rsi_prev ?? 0) ? 'up' : 'down'}>{x.rsi > (x.rsi_prev ?? 0) ? '↑' : '↓'}</span></> : '–')}
            {line('MACD', (x) => x.macd !== undefined ? <span className={x.macd > (x.macd_signal ?? 0) ? 'up' : (x.macd_hist ?? 0) > (x.macd_hist_prev ?? 0) ? '' : 'down'}>{x.macd > (x.macd_signal ?? 0) ? 'above signal' : (x.macd_hist ?? 0) > (x.macd_hist_prev ?? 0) ? 'rising' : 'falling'}</span> : '–')}
            {line('Return 1M · 3M · 6M', (x) => x.ret ? <span>{[x.ret.m1, x.ret.m3, x.ret.m6].map((v, i) => <span key={i} className={v === null ? 'muted' : v >= 0 ? 'up' : 'down'}>{i > 0 && ' · '}{pct(v)}</span>)}</span> : '–')}
            {line('Results', (x) => x.results ? <span className={x.results.days <= 14 ? 'down' : ''}>{x.results.date} <span className="muted">(in {x.results.days} days)</span></span> : <span className="muted">not known</span>)}
            {line('Sell triggers', (x) => (x.sell ?? []).length ? <span className="down" title={(x.sell ?? []).map((t) => t.text).join('\n')}>⚠ {(x.sell ?? []).length} active</span> : <span className="muted">none</span>)}
            {line('Checklist', (x) => {
              const c = x.check?.checks ?? []
              const bad = c.filter((k) => k.status === 'bad')
              return <><span className="up">✓ {c.filter((k) => k.status === 'good').length}</span> <span className="cmpwarn">! {c.filter((k) => k.status === 'warn').length}</span> <span className="down">✕ {bad.length}</span>
                {bad.length > 0 && <div className="muted nm">{bad.map((k) => k.title).join(', ')}</div>}</>
            })}
            <tr><th scope="row" /> {symbols.map((s) => (
              <td key={s}><button className="idbtn buy" title="See the buy checklist, then record the buy" onClick={() => { onClose(); onBuy(s, r(s).price) }}>Buy…</button>{' '}
                <button className="idview" onClick={() => { onClose(); onOpen(s) }}>Open chart</button></td>
            ))}</tr>
          </tbody>
        </table>}
        <div className="muted cmpnote">The highlighted cell wins that row. A comparison of the numbers on screen, not advice: a higher score means more things line up for a buy, not a guaranteed gain. The list of failed checks is the part to read.</div>
      </div>
    </div>
  )
}
