import { useBackClose } from './backNav'
import { useEffect, useState, type MutableRefObject, type ReactNode } from 'react'
import StockLogo from './StockLogo'
import type { Candles, Ipo } from './api'
import ChartPane from './ChartPane'
import type { Theme } from './theme'
import { useDrag } from './useDrag'
import { useWinMode, WinButtons } from './winMode'
import { fmt } from './util'

const SIZE_KEY = 'ls-ipocmp-size'
const startSize = (): { w: number; h: number } => {
  const max = { w: window.innerWidth * 0.98, h: window.innerHeight * 0.96 }
  const def = { w: Math.min(1300, window.innerWidth - 440), h: window.innerHeight * 0.92 }
  try {
    const v = { ...def, ...JSON.parse(localStorage.getItem(SIZE_KEY) ?? '{}') }
    return { w: Math.min(v.w, max.w), h: Math.min(v.h, max.h) }
  } catch { return def }
}
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`)
const tone = (v: number | null | undefined) => (v === null || v === undefined ? 'muted' : v >= 0 ? 'up' : 'down')
const times = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v >= 100 ? v.toFixed(0) : v.toFixed(2)}×`)
const CALL: Record<string, string> = { strong: 'Holding strong', dip: 'Pullback', below: 'Below issue price', steady: 'Steady' }

/** The index of the single best value (ties and missing values give no winner). */
function bestOf(vals: (number | null | undefined)[]): number {
  let at = -1, best = 0
  vals.forEach((v, i) => { if (v === null || v === undefined) return; if (at < 0 || v > best) { at = i; best = v } })
  return at >= 0 && vals.filter((v) => v === best).length === 1 ? at : -1
}

/** Two or three listed IPOs side by side: a line chart of each since listing, and how each did against its issue. It states facts (who is up most, who is closest to its high), it does not pick a buy. */
export default function IpoCompare({ rows, theme, marketOpen, cache, onRemove, onOpen, onClose }: {
  rows: Ipo[]; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
  onRemove: (code: string) => void; onOpen: (symbol: string) => void; onClose: () => void
}) {
  const [size] = useState(startSize)
  const win = useWinMode()
  useBackClose(true, onClose)
  const { ref, pos, handle } = useDrag('ls-ipocmp-pos', { x: Math.max(0, window.innerWidth - size.w - 8), y: Math.max(0, (window.innerHeight - size.h) / 2) })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => localStorage.setItem(SIZE_KEY, JSON.stringify({ w: el.offsetWidth, h: el.offsetHeight })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  const cols = Math.max(rows.length, 2)
  const line = (label: string, cell: (r: Ipo) => ReactNode, win?: (number | null | undefined)[]) => {
    const w = win ? bestOf(win) : -1
    return <tr key={label}><th scope="row">{label}</th>{rows.map((r, i) => <td key={r.code} className={i === w ? 'cmpbest' : ''}>{cell(r)}</td>)}</tr>
  }
  const top = (f: (r: Ipo) => number | null | undefined) => { const i = bestOf(rows.map(f)); return i >= 0 ? rows[i] : null }
  const up = top((r) => r.cur_pct), nearHigh = top((r) => r.off_high), opened = top((r) => r.list_gain)

  return (
    <div className="cmplayer">
      <div ref={ref} className={`cmpbox ${win.mode}`} style={win.style({ left: pos.x, top: pos.y, width: size.w, height: size.h })} role="dialog" aria-label="Compare IPOs">
        <div className="cmphead" {...handle} title="Drag to move; resize from the bottom-right corner">
          <b>Compare IPOs</b><span className="muted">{rows.map((r) => r.code).join(' · ')}</span>
          <span className="muted cmphint">Tick or untick listed IPOs on the page to change this (up to 3)</span>
          <div className="grow" />
          <WinButtons mode={win.mode} setMode={win.setMode} onClose={onClose} />
        </div>
        {rows.length < 2 && <div className="cmpwinner wait">{rows.length === 0 ? 'No IPOs chosen.' : `${rows[0].code} is chosen.`} Tick {rows.length === 0 ? 'two or three' : 'another'} listed IPO on the page. This window stays open while you do.</div>}
        {rows.length >= 2 && (up || nearHigh) && (
          <div className="cmpwinner good">
            {up && <div><b>Up most since issue: {up.code}</b> ({pct(up.cur_pct)}).</div>}
            {nearHigh && <div>Closest to its high: <b>{nearHigh.code}</b> ({pct(nearHigh.off_high)}).{opened && opened !== up ? <> Biggest listing gain: <b>{opened.code}</b> ({pct(opened.list_gain)}).</> : null}</div>}
          </div>
        )}
        <div className="cmpcharts" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {rows.map((r) => (
            <div key={r.code} className="cmpcell">
              <button className="iconbtn sm cmpremove" title={`Remove ${r.code} from the comparison`} onClick={() => onRemove(r.code)}>×</button>
              <div className="cmpcellhead"><StockLogo symbol={r.symbol} /><b>{r.code}</b>{r.cur ? <span>{fmt(r.cur)}</span> : null}{r.call && <span className={`ipocall ${r.call}`}>{CALL[r.call]}</span>}</div>
              <div className="cmpchart"><ChartPane symbol={r.symbol} startClean line compact theme={theme} marketOpen={marketOpen} cache={cache} defaultInterval="1d" /></div>
            </div>
          ))}
          {rows.length < 2 && <div className="cmpcell cmpempty"><span className="muted">Tick a listed IPO on the page to add it here</span></div>}
        </div>
        {rows.length > 0 && (
          <table className="grid cmptable">
            <thead><tr><th />{rows.map((r) => <th key={r.code}>{r.code}</th>)}</tr></thead>
            <tbody>
              {line('Board · type', (r) => <>{r.board}<div className="muted nm">{r.type || '–'}</div></>)}
              {line('Issue price', (r) => <b>{fmt(r.issue_price ?? undefined)}</b>)}
              {line('Subscribed (total)', (r) => <b>{times(r.sub?.total)}</b>, rows.map((r) => r.sub?.total))}
              {line('QIB · NII · Retail', (r) => r.sub && (r.sub.qib !== null || r.sub.retail !== null) ? <span>{times(r.sub.qib)} · {times(r.sub.nii)} · {times(r.sub.retail)}</span> : <span className="muted">not published</span>)}
              {line('Listed on', (r) => <>{r.listing}<div className="muted nm">{r.days_listed ?? '–'} trading days</div></>)}
              {line('Listing open', (r) => <>{fmt(r.list_open ?? undefined)} <span className={tone(r.list_gain)}>{pct(r.list_gain)}</span></>, rows.map((r) => r.list_gain))}
              {line('First-day close', (r) => <span className={tone(r.day1_pct)}>{pct(r.day1_pct)}</span>, rows.map((r) => r.day1_pct))}
              {line('Now', (r) => <>{fmt(r.cur ?? undefined)} <b className={tone(r.cur_pct)}>{pct(r.cur_pct)}</b></>, rows.map((r) => r.cur_pct))}
              {line('Since first-day close', (r) => <span className={tone(r.since_list)}>{pct(r.since_list)}</span>, rows.map((r) => r.since_list))}
              {line('Highest · lowest since', (r) => <>{fmt(r.high)} · {fmt(r.low)}</>)}
              {line('From its high', (r) => <span className={tone(r.off_high)}>{pct(r.off_high)}</span>, rows.map((r) => r.off_high))}
              {line('Read', (r) => r.call ? <span className={`ipocall ${r.call}`}>{CALL[r.call]}</span> : '–')}
              <tr><th scope="row" />{rows.map((r) => <td key={r.code}><button className="idview" onClick={() => { onClose(); onOpen(r.symbol) }}>Open chart</button></td>)}</tr>
            </tbody>
          </table>
        )}
        <div className="muted cmpnote">The highlighted cell is the best in that row. Past figures from the issue and listing, not advice: a recent IPO has a short price history, so its swings are wide and a good first month does not promise the next.</div>
      </div>
    </div>
  )
}
