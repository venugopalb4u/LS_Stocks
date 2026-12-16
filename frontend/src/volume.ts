const LOOKBACK = 20

/** This bar's volume against the average of the previous 20 bars (null when there is not enough history, or no volume, e.g. indices). */
export function avgRatio(volume: number[], i: number): number | null {
  if (i < 5) return null
  const from = Math.max(0, i - LOOKBACK)
  let sum = 0
  for (let k = from; k < i; k++) sum += volume[k]
  const avg = sum / (i - from)
  return avg > 0 ? volume[i] / avg : null
}

/** Bars where unusually large money traded: a sign that big players were active. */
export function bigVolumes(volume: number[], times = 2.5): { i: number; ratio: number }[] {
  const out: { i: number; ratio: number }[] = []
  for (let i = 0; i < volume.length; i++) {
    const ratio = avgRatio(volume, i)
    if (ratio !== null && ratio >= times) out.push({ i, ratio })
  }
  return out
}

export const fmtVol = (v: number) =>
  v >= 1e7 ? `${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : v >= 1e3 ? `${(v / 1e3).toFixed(1)} K` : String(Math.round(v))
