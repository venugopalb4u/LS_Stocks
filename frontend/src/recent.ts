import { mine } from './auth'
import { isCurrency, isUs } from './util'

const MAX = 12
const key = () => mine('ls-recent')

/** Only real stocks are kept: not indices, futures, currencies or commodities. */
export const trackable = (s: string) => !!s && !s.startsWith('^') && !s.startsWith('MCX:') && !s.endsWith('=F') && !isCurrency(s) && (s.endsWith('.NS') || s.endsWith('.BO') || isUs(s))

export function getRecent(): string[] {
  try { const v = JSON.parse(localStorage.getItem(key()) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] }
}

/** Stock charts you opened, newest first, so you can come back to them from the Home page. */
export function pushRecent(symbol: string) {
  if (!trackable(symbol)) return
  const next = [symbol, ...getRecent().filter((x) => x !== symbol)].slice(0, MAX)
  try { localStorage.setItem(key(), JSON.stringify(next)) } catch { /* private mode */ }
}

export function clearRecent() { try { localStorage.removeItem(key()) } catch { /* ignore */ } }
