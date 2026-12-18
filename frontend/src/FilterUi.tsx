/** Filter pieces shared by the New opportunity filters and the Trade ideas filter window. */
export type Side = 'buy' | 'sell' | 'both'
export type RsiZone = 'any' | 'lt30' | '30-50' | '40-70' | '50-70' | 'gt70'
export type MacdMode = 'any' | 'above' | 'turn' | 'below'
export const RSI_ZONES: [RsiZone, string][] = [['any', 'Any'], ['lt30', 'Below 30'], ['30-50', '30–50'], ['40-70', '40–70'], ['50-70', '50–70'], ['gt70', 'Above 70']]
export const inZone = (rsi: number, z: RsiZone) => z === 'any' || (z === 'lt30' ? rsi < 30 : z === '30-50' ? rsi >= 30 && rsi <= 50 : z === '40-70' ? rsi >= 40 && rsi <= 70 : z === '50-70' ? rsi >= 50 && rsi <= 70 : rsi > 70)
export const pick = <T extends string,>(key: string, ok: readonly T[], fallback: T): T => { const v = localStorage.getItem(key) as T | null; return v && ok.includes(v) ? v : fallback }
export const numPick = (key: string, ok: readonly number[], fallback: number) => { const v = Number(localStorage.getItem(key)); return localStorage.getItem(key) !== null && ok.includes(v) ? v : fallback }

/** A row of chips: one is lit; click another to change. */
export function Chips<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="nochips" role="group">
      {options.map(([v, label]) => <button key={v} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  )
}

/** An on/off switch with its label beside it. */
export function Switch({ on, onChange, title, children }: { on: boolean; onChange: () => void; title: string; children: React.ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`noswitch ${on ? 'on' : ''}`} title={title} onClick={onChange}>
      <span className="track"><span className="knob" /></span><span className="nolabel">{children}</span>
    </button>
  )
}

/** Heaviest volume day inside the last `days` days: how many times the usual volume, how long ago, and whether it was a green (buying) or red (selling) day.
 *  `side` limits it to green days, red days, or both. */
export function heavy(o: { vol_ratios: number[]; vol_up: boolean[] }, days: number, side: Side = 'both') {
  const n = o.vol_ratios.length
  let best = { ratio: 0, ago: 0, up: false }
  for (let k = n - days; k < n; k++) {
    if (side === 'buy' && !o.vol_up[k]) continue
    if (side === 'sell' && o.vol_up[k]) continue
    if (o.vol_ratios[k] > best.ratio) best = { ratio: o.vol_ratios[k], ago: n - 1 - k, up: o.vol_up[k] }
  }
  return best
}
