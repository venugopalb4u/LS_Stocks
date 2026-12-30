import { useEffect, useState } from 'react'
import { useBackClose } from './backNav'
import type { ResultRow } from './api'
import { Chips } from './FilterUi'
import { useDrag } from './useDrag'
import { scale, useWinMode, WinButtons } from './winMode'

export interface ResultsFilter { status: 'any' | 'confirmed' | 'tentative'; group: 'n200' | 'all'; div: 'any' | 'flag' | 'payer'; expect: 'any' | 'has'; sector: string }
export const DEFAULT_RESULTS_FILTER: ResultsFilter = { status: 'any', group: 'all', div: 'any', expect: 'any', sector: '' }
const KEY = 'ls-results-filter2'
export const loadResultsFilter = (): ResultsFilter => { try { return { ...DEFAULT_RESULTS_FILTER, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULT_RESULTS_FILTER } }
export const saveResultsFilter = (f: ResultsFilter) => localStorage.setItem(KEY, JSON.stringify(f))

export const passesResult = (r: ResultRow, f: ResultsFilter) =>
  (f.status === 'any' || r.status === f.status) && (f.group === 'all' || r.nifty200)
  && (f.div === 'any' || (f.div === 'flag' ? r.dividend_flag : (r.dividend.rate ?? 0) > 0))
  && (f.expect === 'any' || r.eps?.avg != null || r.revenue_cr?.avg != null) && (!f.sector || r.sector === f.sector)

export function activeResultLabels(f: ResultsFilter): string[] {
  const o: string[] = []
  if (f.status !== 'any') o.push(f.status === 'confirmed' ? 'Confirmed dates only' : 'Tentative dates only')
  if (f.group === 'n200') o.push('Nifty 200 only')
  if (f.div !== 'any') o.push(f.div === 'flag' ? 'Dividend on the agenda' : 'Pays a dividend')
  if (f.expect === 'has') o.push('Has an expectation')
  if (f.sector) o.push(f.sector)
  return o
}

const startSize = () => {
  const k = scale(), max = { w: (window.innerWidth / k) * 0.96, h: (window.innerHeight / k) * 0.94 }
  return { w: Math.min(400, max.w), h: Math.min(560, max.h * 0.92) }
}

/** The Adv filter of the Results page: a window that floats over the list. Counts show what each choice would leave. */
export default function ResultsFilters({ f, set, reset, count, sectors, matches, total, onClose }: {
  f: ResultsFilter; set: (p: Partial<ResultsFilter>) => void; reset: () => void; count: (p: Partial<ResultsFilter>) => number
  sectors: string[]; matches: number; total: number; onClose: () => void
}) {
  const [size] = useState(startSize)
  const win = useWinMode()
  useBackClose(true, onClose)
  const k = scale()
  const { ref, pos, handle } = useDrag('ls-results-pos', { x: Math.max(0, (window.innerWidth / k - size.w) / 2), y: Math.max(0, (window.innerHeight / k - size.h) / 2) })
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  const n = (p: Partial<ResultsFilter>, label: string) => `${label} (${count(p)})`
  return (
    <div className="cmplayer">
      <div ref={ref} className={`fltbox ${win.mode}`} style={win.style({ left: pos.x, top: pos.y, width: size.w, height: size.h })} role="dialog" aria-label="Results filters">
        <div className="cmphead" {...handle} title="Drag to move">
          <b>Adv filter</b><span className="muted"><b>{matches}</b> of {total} match</span>
          <div className="grow" />
          {win.mode !== 'min' && <button className="noreset hdreset" onClick={reset} title="Back to the starting filters">Reset filters</button>}
          <WinButtons mode={win.mode} setMode={win.setMode} onClose={onClose} />
        </div>
        <div className="nofilters fltbody">
          <div className="nocard wide" title="Confirmed: the company has told NSE the board-meeting date. Tentative: a date from the data provider that the company has not confirmed yet.">
            <div className="nohead"><b>Date</b></div>
            <Chips value={f.status} onChange={(v) => set({ status: v })} options={[['any', n({ status: 'any' }, 'Any')], ['confirmed', n({ status: 'confirmed' }, 'Confirmed')], ['tentative', n({ status: 'tentative' }, 'Tentative')]]} />
          </div>
          <div className="nocard wide" title="Nifty 200 companies have analyst expectations. Other NSE companies show the announced date only.">
            <div className="nohead"><b>Companies</b></div>
            <Chips value={f.group} onChange={(v) => set({ group: v })} options={[['all', n({ group: 'all' }, 'All NSE companies')], ['n200', n({ group: 'n200' }, 'Nifty 200 only')]]} />
          </div>
          <div className="nocard wide" title="Dividend on the agenda: the board meeting lists a dividend. Pays a dividend: the company pays one in a year.">
            <div className="nohead"><b>Dividend</b></div>
            <Chips value={f.div} onChange={(v) => set({ div: v })} options={[['any', n({ div: 'any' }, 'Any')], ['flag', n({ div: 'flag' }, 'On the agenda')], ['payer', n({ div: 'payer' }, 'Pays one')]]} />
          </div>
          <div className="nocard wide">
            <div className="nohead"><b>Expectation</b></div>
            <Chips value={f.expect} onChange={(v) => set({ expect: v })} options={[['any', n({ expect: 'any' }, 'Any')], ['has', n({ expect: 'has' }, 'Analysts have one')]]} />
          </div>
          {sectors.length > 0 && (
            <div className="nocard wide">
              <div className="nohead"><b>Sector</b></div>
              <Chips value={f.sector} onChange={(v) => set({ sector: v })} options={[['', n({ sector: '' }, 'All')], ...sectors.map((s) => [s, n({ sector: s }, s)] as [string, string])]} />
            </div>
          )}
        </div>
        <div className="fltfoot"><span className="muted">The month and the Analysis filter stay on the page.</span></div>
      </div>
    </div>
  )
}
