import type { OptionChain } from './api'

export interface OiLevel { name: string; price: number; color: string; dashed: boolean }
export interface OiSummary { resistance: number; resistanceAvg: number; support: number; supportAvg: number }

/** OI-weighted average strike of the few biggest OI strikes on one side. */
function weighted(rows: { strike: number; oi: number }[], top = 3): number | null {
  const best = [...rows].sort((a, b) => b.oi - a.oi).slice(0, top).filter((r) => r.oi > 0)
  const total = best.reduce((a, r) => a + r.oi, 0)
  return total ? best.reduce((a, r) => a + r.strike * r.oi, 0) / total : null
}

/**
 * Where option writers are positioned. Resistance: the strike above the price with the most Call OI (sellers defend it);
 * support: the strike below the price with the most Put OI. The "average" of each is the OI-weighted mean of the three
 * biggest strikes on that side, a zone centre that is steadier than a single strike.
 */
export function oiSummary(d: OptionChain): OiSummary | null {
  const spot = d.analysis.spot
  const above = d.rows.filter((r) => r.strike >= spot).map((r) => ({ strike: r.strike, oi: r.call.oi }))
  const below = d.rows.filter((r) => r.strike <= spot).map((r) => ({ strike: r.strike, oi: r.put.oi }))
  const rAvg = weighted(above), sAvg = weighted(below)
  if (rAvg === null || sAvg === null) return null
  return { resistance: d.analysis.resistance, resistanceAvg: rAvg, support: d.analysis.support, supportAvg: sAvg }
}

export function oiLevels(s: OiSummary): OiLevel[] {
  return [
    { name: 'OI resistance', price: s.resistance, color: '#d0302a', dashed: false },
    { name: 'OI avg resistance', price: s.resistanceAvg, color: '#d0302a', dashed: true },
    { name: 'OI support', price: s.support, color: '#2e9e5b', dashed: false },
    { name: 'OI avg support', price: s.supportAvg, color: '#2e9e5b', dashed: true },
  ]
}
