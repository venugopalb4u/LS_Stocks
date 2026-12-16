export interface Swing { i: number; price: number; high: boolean; label: 'HH' | 'LH' | 'HL' | 'LL' | '' }

/** Percentage-reversal ZigZag: a swing is confirmed once price reverses by `dev` (e.g. 0.03 = 3%) from the running extreme.
 *  Each swing high is labelled HH (higher than the previous swing high) or LH; each swing low HL (higher than the previous low) or LL.
 *  The last swing is provisional (it can still move while the move continues). */
export function zigzag(high: number[], low: number[], dev: number): Swing[] {
  const n = high.length
  if (n < 3) return []
  const out: Swing[] = []
  let dir = 0, cand = 0, hiI = 0, loI = 0
  for (let i = 1; i < n; i++) {
    if (high[i] > high[hiI]) hiI = i
    if (low[i] < low[loI]) loI = i
    if (dir === 0) {
      if ((high[hiI] - low[loI]) / low[loI] >= dev) {
        if (loI < hiI) { out.push({ i: loI, price: low[loI], high: false, label: '' }); dir = 1; cand = hiI }
        else { out.push({ i: hiI, price: high[hiI], high: true, label: '' }); dir = -1; cand = loI }
      }
    } else if (dir === 1) {
      if (high[i] > high[cand]) cand = i
      else if ((high[cand] - low[i]) / high[cand] >= dev) { out.push({ i: cand, price: high[cand], high: true, label: '' }); dir = -1; cand = i }
    } else {
      if (low[i] < low[cand]) cand = i
      else if ((high[i] - low[cand]) / low[cand] >= dev) { out.push({ i: cand, price: low[cand], high: false, label: '' }); dir = 1; cand = i }
    }
  }
  if (dir === 1) out.push({ i: cand, price: high[cand], high: true, label: '' })
  else if (dir === -1) out.push({ i: cand, price: low[cand], high: false, label: '' })
  let ph: number | null = null, pl: number | null = null
  for (const s of out) {
    if (s.high) { if (ph !== null) s.label = s.price > ph ? 'HH' : 'LH'; ph = s.price }
    else { if (pl !== null) s.label = s.price > pl ? 'HL' : 'LL'; pl = s.price }
  }
  return out
}

/** Reversal size that suits the instrument: about `mult` (default 2.5) x the average bar range, never below 0.4%. */
export function zigzagDev(high: number[], low: number[], close: number[], mult = 2.5): number {
  const m = Math.min(high.length, 60)
  let s = 0
  for (let k = high.length - m; k < high.length; k++) s += (high[k] - low[k]) / close[k]
  return Math.max(0.004, mult * (s / Math.max(m, 1)))
}
