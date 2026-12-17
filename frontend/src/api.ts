export interface Quote {
  symbol: string
  ok: boolean
  source?: string
  price?: number
  prev_close?: number
  change?: number
  change_pct?: number
  day_high?: number
  day_low?: number
  error?: string
}

export interface Holding {
  id: number; symbol: string; qty: number; price: number; bought_on: string
  price_now: number | null; prev_close: number | null; trend: 'Up' | 'Down' | 'Sideways' | null
}
export type BuyForm = { symbol: string; qty: string; price: string; bought_on: string }
export interface PlanRow {
  symbol: string; sector: string; qty: number; error?: string
  price?: number; weight_pct?: number; long_term?: string; swing?: string; reasons?: string[]
  action?: 'EXIT' | 'ACCUMULATE' | 'HOLD'; note?: string
  sell_qty?: number | null; sell_at?: number | null; exit_below?: number | null
  buy_qty?: number | null; buy_low?: number | null; buy_high?: number | null; stop?: number | null
}
export interface WatchList { id: number; name: string; symbols: string[] }
export interface WatchItem {
  symbol: string
  name: string
}

export type PivotType = 'classic' | 'fibonacci' | 'camarilla' | 'cpr'

export interface Candles {
  symbol: string
  interval: string
  time: number[]
  open: number[]
  high: number[]
  low: number[]
  close: number[]
  volume: number[]
  indicators: Record<
    | 'sma20' | 'sma50' | 'sma100' | 'sma200' | 'ema20' | 'rsi' | 'macd' | 'macd_signal'
    | 'macd_hist' | 'bb_upper' | 'bb_mid' | 'bb_lower' | 'atr',
    (number | null)[]
  >
  pivots: { based_on: string; levels: Record<PivotType, Record<string, number>> } | null
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init)
  if (!r.ok) {
    let msg = `Request failed (${r.status})`
    try {
      const b = await r.json()
      if (b.detail?.errors) throw new FieldErrors(b.detail.errors)
      if (b.detail) msg = typeof b.detail === 'string' ? b.detail : JSON.stringify(b.detail)
    } catch (e) { if (e instanceof FieldErrors) throw e }
    throw new Error(msg)
  }
  return r.status === 204 ? (undefined as T) : r.json()
}

export const api = {
  watchlist: () => req<WatchItem[]>('/api/watchlist'),
  add: (symbol: string, listId?: number) =>
    req<{ symbol: string }>('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol, list_id: listId || null }),
    }),
  // the server sends the latest price as "price" beside the buy price, so it is renamed here
  portfolio: (symbol?: string) =>
    req<(Omit<Holding, 'price_now'> & { market_price: number | null })[]>(`/api/portfolio${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ''}`)
      .then((rows) => rows.map(({ market_price, ...r }) => ({ ...r, price_now: market_price }))),
  addBuy: (b: BuyForm) => req<unknown>('/api/portfolio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
  updateBuy: (id: number, b: BuyForm) => req<unknown>(`/api/portfolio/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
  deleteBuy: (id: number) => req<void>(`/api/portfolio/${id}`, { method: 'DELETE' }),
  portfolioPlan: () => req<PlanRow[]>('/api/portfolio/plan'),
  lists: () => req<WatchList[]>('/api/lists'),
  createList: (name: string) =>
    req<WatchList>('/api/lists', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }),
  renameList: (id: number, name: string) =>
    req<void>(`/api/lists/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }),
  deleteList: (id: number) => req<void>(`/api/lists/${id}`, { method: 'DELETE' }),
  remove: (symbol: string, listId?: number) =>
    req<void>(`/api/watchlist/${encodeURIComponent(symbol)}${listId ? `?list_id=${listId}` : ''}`, { method: 'DELETE' }),
  candles: (symbol: string, interval: string) =>
    req<Candles>(`/api/stocks/${encodeURIComponent(symbol)}/candles?interval=${interval}`),
  analysis: (s: string) => req<Analysis>(`/api/stocks/${encodeURIComponent(s)}/signals`),
  news: (s: string) => req<NewsResp>(`/api/stocks/${encodeURIComponent(s)}/news`),
  ideas: () => req<Idea[]>('/api/ideas'),
  opportunities: () => req<OppRow[]>('/api/signals'),
  sectors: () => req<SectorOverview>('/api/sectors'),
  alerts: () => req<{ unread: number; items: AlertItem[] }>('/api/alerts'),
  markRead: () => req<void>('/api/alerts/read', { method: 'POST' }),
  scanNow: () => req<{ created: number }>('/api/alerts/scan', { method: 'POST' }),
  digestNow: () => req<AlertItem | null>('/api/alerts/digest', { method: 'POST' }),
  testChannel: (c: string) => req<{ result: string }>(`/api/alerts/test/${c}`, { method: 'POST' }),
  settings: () => req<SettingsPayload>('/api/settings'),
  saveSettings: (s: AlertSettings) =>
    req<SettingsPayload>('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) }),
  brokers: () => req<BrokersInfo>('/api/brokers'),
  backtest: (body: object) =>
    req<BacktestResult>('/api/backtest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  optionChain: (s: string, expiry?: string) =>
    req<OptionChain>(`/api/options/${encodeURIComponent(s)}/chain${expiry ? `?expiry=${expiry}` : ''}`),
  optionExpiries: (s: string) => req<string[]>(`/api/options/${encodeURIComponent(s)}/expiries`),
  optionSignals: () => req<{ connected: boolean; items: Record<string, OptionSummary | null> }>('/api/options-signals'),
  searchStocks: (q: string) => req<StockHit[]>(`/api/search?q=${encodeURIComponent(q)}`),
  brokerUse: (name: string) => req<void>(`/api/brokers/${name}/use`, { method: 'POST' }),
  brokerDisconnect: (name: string) => req<void>(`/api/brokers/${name}/disconnect`, { method: 'POST' }),
}

export interface Factor { name: string; weight: number; score: number; text: string }
export interface Signal {
  profile: 'swing' | 'long_term'
  action: 'BUY' | 'SELL' | 'WATCH'
  label?: string
  score: number
  confidence: number
  factors: Factor[]
  levels: {
    entry: number; stop?: number; target: number; rr?: number | null; atr?: number
    accumulate_zone?: [number, number]; invalidation?: number
  } | null
  warnings: string[]
  horizon: string
}
export interface EventItem { type: string; date: string; title: string; impact: string; days_until: number }
export interface SectorInfo {
  sector: string
  stock: Record<string, number | null>
  sector_returns: Record<string, number | null>
  nifty: Record<string, number | null>
  stock_vs_sector_1m: number | null
  sector_vs_nifty_1w: number | null
}
export interface Analysis {
  symbol: string; name: string; swing: Signal; long_term: Signal
  news: { score: number; label: string; count: number }; events: EventItem[]; sector: SectorInfo
}
export interface Idea {
  symbol: string; name: string; sector: string; market_cap_cr: number | null; cap_class: 'Large cap' | 'Mid cap' | 'Small cap' | 'Unknown'; price: number; change: number; change_pct: number
  action: 'BUY' | 'SELL' | 'WATCH'; score: number; confidence: number
  entry: number; stop: number; target: number; rr: number | null; potential_pct: number; risk_pct: number
  as_of: string; reasons: string[]; in_watchlist: boolean
}
export interface OppRow {
  symbol: string; name?: string; error?: string
  swing?: Signal; long_term?: Signal; sector?: string
  news?: { score: number; label: string; count: number }; next_event?: EventItem | null
}
export interface NewsResp {
  summary: { score: number; label: string; count: number }
  items: { title: string; source: string; link: string; published: string; sentiment: number }[]
}
export interface SectorOverview {
  benchmark: { name: string; returns: Record<string, number | null> }
  sectors: { index: string; name: string; returns: Record<string, number | null>; vs_nifty: Record<string, number | null> }[]
}


export interface AlertItem {
  id: number; created_at: string; symbol: string; kind: string; profile: string; action: string
  title: string; body: string; delivery: Record<string, string>; is_read: boolean
}
export interface AlertSettings {
  channels: { email: boolean; whatsapp: boolean }
  email_to: string
  whatsapp_to: string
  profiles: { swing: boolean; long_term: boolean }
  min_confidence: number
  earnings_days: number
  quiet: { enabled: boolean; start: string; end: string }
  digest: { enabled: boolean; time: string }
  scan_minutes: number
}
export interface SettingsPayload {
  settings: AlertSettings
  ready: { email: boolean; whatsapp: boolean; whatsapp_template: boolean }
}
export interface BrokerStatus {
  name: string; label: string; configured: boolean; connected: boolean; user: string; error: string
  redirect_uri: string; needs: string; console: string; supports_options: boolean
}
export interface BrokersInfo { active: string | null; brokers: BrokerStatus[] }

/** FastAPI validation body from PUT /api/settings: { errors: { field: message } } */
export class FieldErrors extends Error {
  errors: Record<string, string>
  constructor(errors: Record<string, string>) { super('Please fix the highlighted fields'); this.errors = errors }
}

export interface BtStats {
  trades: number; win_rate?: number; avg_return?: number; avg_win?: number; avg_loss?: number
  profit_factor?: number | null; best?: number; worst?: number; avg_days?: number; exits?: Record<string, number>
  strategy_return?: number; buyhold_return?: number; max_drawdown?: number; buyhold_drawdown?: number
}
export interface BacktestResult {
  error?: string
  params: { years: number; threshold: number; min_rr: number; max_hold: number; cost_pct: number; weights: Record<string, number> }
  summary: BtStats
  curve: { time: number[]; strategy: number[]; buyhold: number[] }
  per_stock: { symbol: string; error?: string; trades?: number; win_rate?: number | null; strategy_return?: number; buyhold_return?: number; max_drawdown?: number; time_in_market?: number }[]
  factors: { factor: string; bullish: { n: number; avg: number | null; win: number | null }; other: { n: number; avg: number | null; win: number | null } }[]
  trades: { symbol: string; entry_date: string; exit_date: string; entry: number; exit: number; reason: string; days: number; return_pct: number; score: number }[]
  notes: string[]
}

export interface OptSide {
  ltp: number | null; oi: number; prev_oi: number; oi_change: number; oi_change_pct: number | null
  ltp_change_pct: number | null; volume: number; iv: number | null; delta: number | null
}
export interface OptRow { strike: number; atm: boolean; pcr: number | null; call: OptSide; put: OptSide }
export interface OptionChain {
  symbol: string; expiry: string; rows: OptRow[]
  analysis: {
    spot: number; pcr: number | null; max_pain: number; support: number; resistance: number; buildup: string | null
    totals: { call_oi: number; put_oi: number; call_oi_change: number; put_oi_change: number }
    signal: { label: 'BULLISH' | 'BEARISH' | 'NEUTRAL'; score: number; factors: Factor[] }
    key_strikes: { type: 'CE' | 'PE'; strike: number; oi: number; oi_change: number; oi_change_pct: number | null; ltp_change_pct: number; buildup: string }[]
  }
}
export interface OptionSummary {
  expiry: string; label: 'BULLISH' | 'BEARISH' | 'NEUTRAL'; score: number; pcr: number | null
  support: number; resistance: number; max_pain: number; buildup: string | null
}

export interface StockHit { symbol: string; name: string; display?: string; kind?: 'stock' | 'index' }
