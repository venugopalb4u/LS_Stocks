import { useBackClose } from './backNav'
import { useEffect, useState } from 'react'
import type { Swing } from './api'
import { Chips, Switch, heavy, inZone, RSI_ZONES, type MacdMode, type RsiZone, type Side } from './FilterUi'
import { useDrag } from './useDrag'
import { scale, useWinMode, WinButtons } from './winMode'

/** Anything the filters can be applied to: a trade idea or a sector stock (cap and sector are only there for ideas). */
export interface Filterable { swing: Swing | null; rr?: number | null; cap_class?: string; sector?: string }

/** Where a stock sits on its swing structure: a dip between the last higher high and the last higher low, at the higher high, or at the higher low. */
export type IdeaSetup = 'any' | 'pullback' | 'hh' | 'hl'
export interface IdeaFilter {
  setup: IdeaSetup; near: number // % from the swing level
  trend: 'up' | 'down' | 'any'; avg: 50 | 100 | 200; upOnly: boolean
  volOn: boolean; side: Side; volMin: number; days: number
  rsi: RsiZone; rsiRise: boolean; macd: MacdMode
  chMax: number; rrMin: number; delMin: number
  cap: string; sector: string
}
export const DEFAULT_FILTER: IdeaFilter = {
  setup: 'any', near: 3, trend: 'any', avg: 50, upOnly: false, volOn: false, side: 'buy', volMin: 2, days: 10,
  rsi: 'any', rsiRise: false, macd: 'any', chMax: 0, rrMin: 0, delMin: 0, cap: 'All', sector: 'All',
}
// each page keeps its own filters (the id is empty for Trade ideas)
const keyOf = (id: string) => (id ? `ls-id-filter-${id}` : 'ls-id-filter')
export const loadFilter = (id = ''): IdeaFilter => { try { return { ...DEFAULT_FILTER, ...JSON.parse(localStorage.getItem(keyOf(id)) ?? '{}') } } catch { return DEFAULT_FILTER } }
export const saveFilter = (f: IdeaFilter, id = '') => localStorage.setItem(keyOf(id), JSON.stringify(f))

const SETUP_NAME: Record<IdeaSetup, string> = { any: 'Any', pullback: 'Pullback', hh: 'At HH', hl: 'At HL' }

/** Does a trade idea pass every filter (the Buy / Sell / Watch tab is chosen on the page)? Filters that need swing data leave out ideas without it. */
export function passesIdea(i: Filterable, f: IdeaFilter): boolean {
  const s = i.swing
  const needsSwing = f.setup !== 'any' || f.trend !== 'any' || f.upOnly || f.volOn || f.rsi !== 'any' || f.rsiRise || f.macd !== 'any' || f.chMax > 0 || f.delMin > 0
  if (needsSwing && !s) return false
  if (s) {
    if (f.setup === 'hh' && !(s.at_hh && Math.abs(s.at_hh.gap_pct) <= f.near)) return false
    if (f.setup === 'hl' && !(s.higher_low && s.higher_low.gap_pct >= -1 && s.higher_low.gap_pct <= f.near)) return false
    if (f.setup === 'pullback' && !(s.structure_up && s.at_hh && s.higher_low && s.at_hh.gap_pct > f.near && s.higher_low.gap_pct > f.near)) return false
    if (f.upOnly && !s.uptrend) return false
    if (f.trend !== 'any') {
      const a = s[`sma${f.avg}` as 'sma50' | 'sma100' | 'sma200']
      if (a === null || (f.trend === 'up' ? s.price <= a : s.price >= a)) return false
    }
    if (f.volOn && heavy(s, f.days, f.side).ratio < f.volMin) return false
    if (!inZone(s.rsi, f.rsi) || (f.rsiRise && !(s.rsi > s.rsi_prev))) return false
    if (f.macd === 'above' && !(s.macd > s.macd_signal)) return false
    if (f.macd === 'turn' && !(s.macd > s.macd_signal || s.macd_hist > s.macd_hist_prev)) return false
    if (f.macd === 'below' && !(s.macd < s.macd_signal)) return false
    if (f.chMax && !(s.channel && s.channel.pos <= f.chMax)) return false
    if (f.delMin && !(s.delivery && s.delivery.latest >= f.delMin)) return false
  }
  const rr = i.rr ?? s?.rr ?? null // an idea's own ratio, else the one measured from the swings
  if (f.rrMin && !(rr && rr >= f.rrMin)) return false
  if (f.cap !== 'All' && i.cap_class !== f.cap) return false
  if (f.sector !== 'All' && i.sector !== f.sector) return false
  return true
}

/** Short tags for a card: where the stock sits on its swings. */
export function swingTags(i: Filterable, near: number): string[] {
  const s = i.swing
  if (!s) return []
  const t: string[] = []
  if (s.uptrend) t.push('▲ uptrend')
  if (s.at_hh && Math.abs(s.at_hh.gap_pct) <= near) t.push(`at HH (${s.at_hh.gap_pct >= 0 ? s.at_hh.gap_pct.toFixed(1) + '% below' : Math.abs(s.at_hh.gap_pct).toFixed(1) + '% above'})`)
  if (s.higher_low && s.higher_low.gap_pct >= -1 && s.higher_low.gap_pct <= near) t.push(`at HL (${s.higher_low.gap_pct.toFixed(1)}% above)`)
  if (s.structure_up && s.at_hh && s.higher_low && s.at_hh.gap_pct > near && s.higher_low.gap_pct > near) t.push(`pullback (${s.at_hh.gap_pct.toFixed(1)}% under HH)`)
  return t
}

/** What differs from the starting filters, as short labels. */
export function activeLabels(f: IdeaFilter): string[] {
  const d = DEFAULT_FILTER, out: string[] = []
  if (f.setup !== d.setup) out.push(`${SETUP_NAME[f.setup]} (within ${f.near}%)`)
  if (f.upOnly) out.push('Uptrend only')
  if (f.trend !== 'any') out.push(`${f.trend === 'up' ? 'Above' : 'Below'} ${f.avg}-day`)
  if (f.volOn) out.push(`${f.side === 'buy' ? 'Buy' : f.side === 'sell' ? 'Sell' : 'Any'} volume ${f.volMin}×+ in ${f.days}d`)
  if (f.rsi !== 'any') out.push(`RSI ${RSI_ZONES.find(([k]) => k === f.rsi)![1]}`)
  if (f.rsiRise) out.push('RSI rising')
  if (f.macd !== 'any') out.push(`MACD ${f.macd === 'above' ? 'above signal' : f.macd === 'turn' ? 'turning up' : 'below signal'}`)
  if (f.chMax) out.push(`Channel ≤ ${f.chMax}%`)
  if (f.rrMin) out.push(`R:R ≥ ${f.rrMin}`)
  if (f.delMin) out.push(`Delivery ≥ ${f.delMin}%`)
  if (f.cap !== 'All') out.push(f.cap)
  if (f.sector !== 'All') out.push(f.sector)
  return out
}

const sizeKey = (id: string) => (id ? `ls-idf-size-${id}` : 'ls-idf-size')
const startSize = (id: string): { w: number; h: number } => {
  const k = scale(), max = { w: (window.innerWidth / k) * 0.96, h: (window.innerHeight / k) * 0.94 } // the window's own units (large screens are zoomed)
  const def = { w: 400, h: Math.min(720, max.h * 0.92) }
  try {
    const v = { ...def, ...JSON.parse(localStorage.getItem(sizeKey(id)) ?? '{}') }
    return { w: Math.min(v.w, max.w), h: Math.min(v.h, max.h) }
  } catch { return def }
}

/** The filters of the Trade ideas page in a window that floats over the list: movable, resizable, and it does not block the list, which updates as you change a filter. */
export default function IdeaFilters({ f, set, reset, count, sectors, caps, matches, total, onClose, storeId = '', title = 'Filters', note = 'The Buy / Sell / Watch tab stays on the page. Counts show the matches in that tab.' }: {
  storeId?: string; note?: string; title?: string // storeId: where this window's place and size are remembered (one per page)
  f: IdeaFilter; set: (p: Partial<IdeaFilter>) => void; reset: () => void
  count: (p: Partial<IdeaFilter>) => number // how many ideas in this tab match if one filter were changed
  sectors: string[]; caps: string[]; matches: number; total: number; onClose: () => void
}) {
  const [size] = useState(() => startSize(storeId))
  const win = useWinMode()
  useBackClose(true, onClose)
  // it always opens in the middle of the window (a place you dragged it to is not kept between openings)
  const posKey = storeId ? `ls-idf-pos-${storeId}` : 'ls-idf-pos'
  useState(() => { try { localStorage.removeItem(posKey) } catch { /* private mode */ } })
  const k = scale()
  const { ref, pos, handle } = useDrag(posKey, { x: Math.max(0, (window.innerWidth / k - size.w) / 2), y: Math.max(0, (window.innerHeight / k - size.h) / 2) })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => localStorage.setItem(sizeKey(storeId), JSON.stringify({ w: el.offsetWidth, h: el.offsetHeight })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, storeId])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  const near = f.setup !== 'any'

  return (
    <div className="cmplayer">
      <div ref={ref} className={`fltbox ${win.mode}`} style={win.style({ left: pos.x, top: pos.y, width: size.w, height: size.h })} role="dialog" aria-label="Trade idea filters">
        <div className="cmphead" {...handle} title="Drag to move; resize from the bottom-right corner">
          <b>{title}</b><span className="muted"><b>{matches}</b> of {total} match</span>
          <div className="grow" />
          {win.mode !== 'min' && <button className="noreset hdreset" onClick={reset} title="Back to the starting filters">Reset filters</button>}
          <WinButtons mode={win.mode} setMode={win.setMode} onClose={onClose} />
        </div>
        <div className="nofilters fltbody">
          {/* 1. setup */}
          <div className="nocard wide" title="Where the stock sits on its swings (the ZigZag labels). At HH: near its last higher high, so near its highs. At HL: near its last higher low, where buyers stepped in before. Pullback: in between, dipping back from the higher high but not yet at the higher low.">
            <div className="nohead"><b>Setup</b><span className="muted">on the swings</span></div>
            <Chips value={f.setup} onChange={(v) => set({ setup: v })}
              options={(['any', 'pullback', 'hh', 'hl'] as IdeaSetup[]).map((k) => [k, `${SETUP_NAME[k]} (${count({ setup: k })})`] as [IdeaSetup, string])} />
            <div className={`nohead ${near ? '' : 'faint'}`}><b>Within</b><span className="muted">of the swing level</span></div>
            <Chips value={f.near} onChange={(v) => set({ near: v })} options={[[1, '1%'], [2, '2%'], [3, '3%'], [5, '5%'], [8, '8%'], [10, '10%']]} />
          </div>
          {/* 2. trend */}
          <div className="nocard wide">
            <Switch on={f.upOnly} onChange={() => set({ upOnly: !f.upOnly })} title="A rising six-month channel and the last swings a higher high then a higher low.">
              <b>Uptrend only</b><span className="muted">rising channel, HH then HL</span>
            </Switch>
            <div className="nohead"><b>Trend</b><span className="muted">price is</span></div>
            <Chips value={f.trend} onChange={(v) => set({ trend: v })} options={[['any', 'Any'], ['up', 'Above'], ['down', 'Below']]} />
            <div className="nohead"><span className="muted">the</span></div>
            <Chips value={f.avg} onChange={(v) => set({ avg: v })} options={[[50, '50-day'], [100, '100-day'], [200, '200-day']]} />
          </div>
          {/* 3. volume */}
          <div className="nocard wide">
            <Switch on={f.volOn} onChange={() => set({ volOn: !f.volOn })} title="A day that traded far more than its 20-day average. Green days are buying, red days are selling.">
              <b>Volume</b><span className="muted">heavy, against its 20-day average</span>
            </Switch>
            {f.volOn && (
              <div className="novol">
                <Chips value={f.side} onChange={(v) => set({ side: v })} options={[['buy', '🟢 Buy side'], ['sell', '🔴 Sell side'], ['both', 'Both']]} />
                <span className="muted">at least</span><Chips value={f.volMin} onChange={(v) => set({ volMin: v })} options={[[1.5, '1.5×'], [2, '2×'], [2.5, '2.5×'], [3, '3×']]} />
                <span className="muted">in the last</span><Chips value={f.days} onChange={(v) => set({ days: v })} options={[[5, '5 days'], [10, '10 days'], [20, '20 days']]} />
              </div>
            )}
          </div>
          {/* 4. RSI and MACD */}
          <div className="nocard wide">
            <div className="nohead"><b>RSI</b><span className="muted">level</span></div>
            <Chips value={f.rsi} onChange={(v) => set({ rsi: v })} options={RSI_ZONES} />
            <Switch on={f.rsiRise} onChange={() => set({ rsiRise: !f.rsiRise })} title="RSI is higher than it was 3 days ago."><b>Rising</b><span className="muted">higher than 3 days ago</span></Switch>
            <div className="nohead"><b>MACD</b></div>
            <Chips value={f.macd} onChange={(v) => set({ macd: v })} options={[['any', 'Any'], ['above', 'Above signal'], ['turn', 'Turning up'], ['below', 'Below signal']]} />
          </div>
          {/* the rest */}
          <div className="nomore">More</div>
          <div className="nocard" title="Where the price sits between the lower line (0%) and the upper line (100%) of its six-month channel.">
            <div className="nohead"><b>Place in channel</b><span className="muted">at most</span></div>
            <Chips value={f.chMax} onChange={(v) => set({ chMax: v })} options={[[0, 'Any'], [25, 'Bottom 25%'], [45, 'Bottom 45%'], [70, 'Under 70%']]} />
          </div>
          <div className="nocard" title="The idea's own reward against risk: target distance over stop distance.">
            <div className="nohead"><b>Reward : risk</b><span className="muted">at least</span></div>
            <Chips value={f.rrMin} onChange={(v) => set({ rrMin: v })} options={[[0, 'Any'], [1.5, '1.5:1'], [2, '2:1'], [3, '3:1']]} />
          </div>
          <div className="nocard" title="NSE's delivery %: the share of the day's traded shares actually taken home. High means investors, not day traders.">
            <div className="nohead"><b>Delivery %</b><span className="muted">last day, at least</span></div>
            <Chips value={f.delMin} onChange={(v) => set({ delMin: v })} options={[[0, 'Any'], [40, '40%'], [50, '50%'], [60, '60%']]} />
          </div>
          {caps.length > 1 && (
            <div className="nocard wide" title="Large cap: Rs 1,00,000 crore and above. Mid cap: Rs 30,000 to 1,00,000 crore. Small cap: below Rs 30,000 crore.">
              <div className="nohead"><b>Market cap</b></div>
              <Chips value={f.cap} onChange={(v) => set({ cap: v })} options={['All', ...caps].map((c) => [c, `${c} (${count({ cap: c })})`] as [string, string])} />
            </div>
          )}
          {sectors.length > 1 && (
            <div className="nocard wide">
              <div className="nohead"><b>Sector</b></div>
              <Chips value={f.sector} onChange={(v) => set({ sector: v })} options={['All', ...sectors].map((c) => [c, `${c} (${count({ sector: c })})`] as [string, string])} />
            </div>
          )}
        </div>
        <div className="fltfoot">
          <span className="muted">{note}</span>
        </div>
      </div>
    </div>
  )
}
