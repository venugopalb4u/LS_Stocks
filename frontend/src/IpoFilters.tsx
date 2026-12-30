import { useBackClose } from './backNav'
import { useEffect, useState } from 'react'
import type { Ipo, IpoStatus } from './api'
import { Chips } from './FilterUi'
import { useDrag } from './useDrag'
import { scale, useWinMode, WinButtons } from './winMode'

export type Period = 'month' | 'next' | '3m' | '6m' | '12m'
export const PERIODS: [Period, string][] = [['month', 'Current month'], ['3m', 'Last 3 months'], ['6m', 'Last 6 months'], ['12m', 'Last 12 months'], ['next', 'Next month']]

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** The first day a period reaches back to (an IPO still to come is always inside it). */
export function periodStart(p: Period, today = new Date()): string {
  if (p === 'next') return iso(new Date(today.getFullYear(), today.getMonth() + 1, 1))
  if (p === 'month') return iso(new Date(today.getFullYear(), today.getMonth(), 1))
  return iso(new Date(today.getFullYear(), today.getMonth() - (p === '3m' ? 3 : p === '6m' ? 6 : 12), today.getDate()))
}
/** The date that places an IPO in time: when it opens, closes or listed. */
export const keyDate = (r: Ipo): string => (r.status === 'listed' ? r.listing : r.status === 'closed' ? r.close : r.open) ?? ''
/** The last day a period reaches: the current and next month stop at their month end; the others run on (an IPO still to come is always inside them). */
const periodEnd = (p: Period, today = new Date()): string => (p === 'month' ? iso(new Date(today.getFullYear(), today.getMonth() + 1, 0)) : p === 'next' ? iso(new Date(today.getFullYear(), today.getMonth() + 2, 0)) : '9999-12-31')
export const inPeriod = (r: Ipo, p: Period) => {
  const within = (d: string) => d >= periodStart(p) && d <= periodEnd(p)
  // an issue that closed this month but lists next month belongs to next month too (it is still to list)
  return within(keyDate(r)) || (p === 'next' && r.status === 'closed' && !!r.listing_est && within(r.listing_est))
}

export interface IpoFilter {
  board: 'All' | 'Mainboard' | 'SME'; kind: 'any' | 'fresh' | 'ofs'
  price: 'any' | '100' | '500' | '1000' | '1000+'; sub: number
  gain: 'any' | 'pos' | 'g10' | 'g25' | 'neg'; ret: 'any' | 'pos' | 'r20' | 'neg'; pull: number
}
export const DEFAULT_IPO_FILTER: IpoFilter = { board: 'All', kind: 'any', price: 'any', sub: 0, gain: 'any', ret: 'any', pull: 0 }
const KEY = 'ls-ipo-filter'
export const loadIpoFilter = (): IpoFilter => { try { return { ...DEFAULT_IPO_FILTER, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULT_IPO_FILTER } }
export const saveIpoFilter = (f: IpoFilter) => localStorage.setItem(KEY, JSON.stringify(f))

/** Does an IPO pass every Adv filter? A filter on a figure leaves out the IPOs that do not have that figure (an upcoming issue has no listing gain). */
export function passesIpo(r: Ipo, f: IpoFilter): boolean {
  if (f.board !== 'All' && r.board !== f.board) return false
  const t = r.type.toLowerCase()
  if (f.kind === 'fresh' && (t.includes('offer for sale') || !t.includes('fresh'))) return false
  if (f.kind === 'ofs' && !t.includes('offer for sale')) return false
  const p = r.issue_price ?? r.price_high
  if (f.price !== 'any') {
    if (p === null) return false
    if (f.price === '1000+' ? p <= 1000 : p > Number(f.price)) return false
  }
  if (f.sub && !((r.sub?.total ?? 0) >= f.sub)) return false
  const g = r.list_gain
  if (f.gain !== 'any' && (g === null || g === undefined || (f.gain === 'pos' ? g <= 0 : f.gain === 'neg' ? g >= 0 : g < (f.gain === 'g10' ? 10 : 25)))) return false
  const c = r.cur_pct
  if (f.ret !== 'any' && (c === null || c === undefined || (f.ret === 'pos' ? c <= 0 : f.ret === 'neg' ? c >= 0 : c < 20))) return false
  if (f.pull && !(r.off_high !== null && r.off_high !== undefined && r.off_high <= -f.pull)) return false
  return true
}

const GAIN: Record<IpoFilter['gain'], string> = { any: 'Any', pos: 'Opened above issue', g10: '+10% or more', g25: '+25% or more', neg: 'Opened below issue' }
const RET: Record<IpoFilter['ret'], string> = { any: 'Any', pos: 'Above issue price', r20: '+20% or more', neg: 'Below issue price' }
const PRICE: Record<IpoFilter['price'], string> = { any: 'Any', '100': 'Up to ₹100', '500': 'Up to ₹500', '1000': 'Up to ₹1,000', '1000+': 'Over ₹1,000' }
/** What differs from the starting filters, as short labels. */
export function activeIpoLabels(f: IpoFilter): string[] {
  const o: string[] = [], d = DEFAULT_IPO_FILTER
  if (f.board !== d.board) o.push(f.board)
  if (f.kind !== d.kind) o.push(f.kind === 'fresh' ? 'Fresh issue only' : 'With offer for sale')
  if (f.price !== d.price) o.push(`Issue price: ${PRICE[f.price]}`)
  if (f.sub) o.push(`Subscribed ${f.sub}×+`)
  if (f.gain !== d.gain) o.push(`Listing: ${GAIN[f.gain]}`)
  if (f.ret !== d.ret) o.push(`Now: ${RET[f.ret]}`)
  if (f.pull) o.push(`${f.pull}%+ under its high`)
  return o
}

const startSize = () => {
  const k = scale(), max = { w: (window.innerWidth / k) * 0.96, h: (window.innerHeight / k) * 0.94 }
  return { w: Math.min(400, max.w), h: Math.min(640, max.h * 0.92) }
}

/** The Adv filter of the IPO page: a window that floats over the list. The tab, the period and the Analysis filter stay on the page; the counts show what each choice would leave in the tab. */
export default function IpoFilters({ f, set, reset, count, matches, total, status, onClose }: {
  f: IpoFilter; set: (p: Partial<IpoFilter>) => void; reset: () => void; count: (p: Partial<IpoFilter>) => number
  matches: number; total: number; status: IpoStatus; onClose: () => void
}) {
  const [size] = useState(startSize)
  const win = useWinMode()
  useBackClose(true, onClose)
  const k = scale()
  const { ref, pos, handle } = useDrag('ls-ipo-pos', { x: Math.max(0, (window.innerWidth / k - size.w) / 2), y: Math.max(0, (window.innerHeight / k - size.h) / 2) })
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  const n = (p: Partial<IpoFilter>, label: string) => `${label} (${count(p)})`
  const listed = status === 'listed'

  return (
    <div className="cmplayer">
      <div ref={ref} className={`fltbox ${win.mode}`} style={win.style({ left: pos.x, top: pos.y, width: size.w, height: size.h })} role="dialog" aria-label="IPO filters">
        <div className="cmphead" {...handle} title="Drag to move">
          <b>Adv filter</b><span className="muted"><b>{matches}</b> of {total} match</span>
          <div className="grow" />
          {win.mode !== 'min' && <button className="noreset hdreset" onClick={reset} title="Back to the starting filters">Reset filters</button>}
          <WinButtons mode={win.mode} setMode={win.setMode} onClose={onClose} />
        </div>
        <div className="nofilters fltbody">
          <div className="nocard wide" title="Mainboard: the main NSE market. SME: NSE Emerge, for small companies (smaller issues, bigger swings, and less trading).">
            <div className="nohead"><b>Board</b></div>
            <Chips value={f.board} onChange={(v) => set({ board: v })} options={(['All', 'Mainboard', 'SME'] as const).map((b) => [b, n({ board: b }, b)] as [IpoFilter['board'], string])} />
          </div>
          <div className="nocard wide" title="Fresh issue: new shares, the money goes to the company. Offer for sale: existing holders sell, the company gets nothing from that part.">
            <div className="nohead"><b>Issue type</b></div>
            <Chips value={f.kind} onChange={(v) => set({ kind: v })} options={[['any', n({ kind: 'any' }, 'Any')], ['fresh', n({ kind: 'fresh' }, 'Fresh issue only')], ['ofs', n({ kind: 'ofs' }, 'With offer for sale')]]} />
          </div>
          <div className="nocard wide" title="The price of one share in the issue (the top of the band until it is final).">
            <div className="nohead"><b>Issue price</b></div>
            <Chips value={f.price} onChange={(v) => set({ price: v })} options={(Object.keys(PRICE) as IpoFilter['price'][]).map((k) => [k, n({ price: k }, PRICE[k])] as [IpoFilter['price'], string])} />
          </div>
          <div className="nocard wide" title="How many times the shares on offer were bid for. A heavy cover means strong demand; under 1× means the issue was not fully taken up. NSE keeps the final figure for mainboard issues only.">
            <div className="nohead"><b>Subscribed</b><span className="muted">at least</span></div>
            <Chips value={f.sub} onChange={(v) => set({ sub: v })} options={[[0, 'Any'], [1, '1×'], [5, '5×'], [20, '20×'], [50, '50×']].map(([v, l]) => [v, n({ sub: v as number }, l as string)] as [number, string])} />
          </div>
          <div className="nomore">After listing{listed ? '' : ' (applies to the Listed tab)'}</div>
          <div className="nocard wide" title="The first trade of the day it listed, against the issue price.">
            <div className="nohead"><b>Listing gain</b><span className="muted">opening price vs issue price</span></div>
            <Chips value={f.gain} onChange={(v) => set({ gain: v })} options={(Object.keys(GAIN) as IpoFilter['gain'][]).map((k) => [k, n({ gain: k }, GAIN[k])] as [IpoFilter['gain'], string])} />
          </div>
          <div className="nocard wide" title="The latest price against the issue price: what an applicant holding since allotment has today. Issues below their issue price are the ones to study for a recovery.">
            <div className="nohead"><b>Now</b><span className="muted">latest price vs issue price</span></div>
            <Chips value={f.ret} onChange={(v) => set({ ret: v })} options={(Object.keys(RET) as IpoFilter['ret'][]).map((k) => [k, n({ ret: k }, RET[k])] as [IpoFilter['ret'], string])} />
          </div>
          <div className="nocard wide" title="How far the price is under the highest price since listing: a pullback in a stock that was once stronger.">
            <div className="nohead"><b>Pullback</b><span className="muted">under its high by at least</span></div>
            <Chips value={f.pull} onChange={(v) => set({ pull: v })} options={[[0, 'Any'], [10, '10%'], [20, '20%'], [30, '30%']].map(([v, l]) => [v, n({ pull: v as number }, l as string)] as [number, string])} />
          </div>
        </div>
        <div className="fltfoot"><span className="muted">The tab, period and Analysis filter stay on the page. Counts show the matches in the tab.</span></div>
      </div>
    </div>
  )
}
