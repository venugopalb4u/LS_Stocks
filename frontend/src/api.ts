import { apiUrl } from './server'
import { SUB_ENDED, authHeader, lostSignIn } from './auth'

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
    | 'sma20' | 'sma50' | 'sma100' | 'sma200' | 'ema20' | 'ema50' | 'ema100' | 'ema200' | 'rsi' | 'macd' | 'macd_signal'
    | 'macd_hist' | 'bb_upper' | 'bb_mid' | 'bb_lower' | 'atr',
    (number | null)[]
  >
  pivots: { based_on: string; levels: Record<PivotType, Record<string, number>> } | null
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(apiUrl(url), { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), ...authHeader() } })
  if (r.status === 401) { lostSignIn(); throw new Error('Signed out. Sign in again.') }
  if (r.status === 402) { window.dispatchEvent(new Event(SUB_ENDED)); throw new Error('Your subscription has ended') }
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
  watchlist: (market = 'in') => req<WatchItem[]>(`/api/watchlist?market=${market}`),
  myBroker: () => req<MyBroker>('/api/me/broker'),
  myBrokerLogin: () => req<{ url: string }>('/api/me/broker/login'),
  myBrokerDisconnect: () => req<void>('/api/me/broker', { method: 'DELETE' }),
  brokerHoldings: () => req<BrokerHoldings>('/api/portfolio/broker'),
  brokerConnections: () => req<BrokerConn[]>('/api/admin/broker-connections'),
  brokerConnectionRemove: (user: string) => req<void>(`/api/admin/broker-connections/${encodeURIComponent(user)}`, { method: 'DELETE' }),
  pulse: () => req<Pulse>('/api/market-pulse'),
  home: () => req<{ groups: HomeGroup[] }>('/api/home'),
  add: (symbol: string, listId?: number, market = 'in') =>
    req<{ symbol: string }>('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol, list_id: listId || null, market }),
    }),
  // the server sends the latest price as "price" beside the buy price, so it is renamed here
  portfolio: (symbol?: string) =>
    req<(Omit<Holding, 'price_now'> & { market_price: number | null })[]>(`/api/portfolio${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ''}`)
      .then((rows) => rows.map(({ market_price, ...r }) => ({ ...r, price_now: market_price }))),
  addBuy: (b: BuyForm) => req<unknown>('/api/portfolio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
  updateBuy: (id: number, b: BuyForm) => req<unknown>(`/api/portfolio/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
  deleteBuy: (id: number) => req<void>(`/api/portfolio/${id}`, { method: 'DELETE' }),
  portfolioPlan: () => req<PlanRow[]>('/api/portfolio/plan'),
  lists: (market = 'in') => req<WatchList[]>(`/api/lists?market=${market}`),
  createList: (name: string, market = 'in') =>
    req<WatchList>('/api/lists', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, market }) }),
  renameList: (id: number, name: string) =>
    req<void>(`/api/lists/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }),
  deleteList: (id: number) => req<void>(`/api/lists/${id}`, { method: 'DELETE' }),
  remove: (symbol: string, listId?: number) =>
    req<void>(`/api/watchlist/${encodeURIComponent(symbol)}${listId ? `?list_id=${listId}` : ''}`, { method: 'DELETE' }),
  candles: (symbol: string, interval: string) =>
    req<Candles>(`/api/stocks/${encodeURIComponent(symbol)}/candles?interval=${interval}`),
  chartEvents: (s: string) => req<ChartEvents>(`/api/stocks/${encodeURIComponent(s)}/chart-events`),
  quotes: (symbols: string[]) => req<{ quotes: Quote[] }>(`/api/quotes?symbols=${encodeURIComponent(symbols.join(','))}`),
  analysis: (s: string) => req<Analysis>(`/api/stocks/${encodeURIComponent(s)}/signals`),
  company: (s: string) => req<Company>(`/api/stocks/${encodeURIComponent(s)}/company`),
  ratings: () => req<RatingsResp>('/api/ratings'),
  stockRatings: (s: string) => req<StockRatings>(`/api/stocks/${encodeURIComponent(s)}/ratings`),
  news: (s: string) => req<NewsResp>(`/api/stocks/${encodeURIComponent(s)}/news`),
  ideas: () => req<Idea[]>('/api/ideas'),
  ipos: () => req<IpoResp>('/api/ipos'),
  results: (month: string) => req<ResultsResp>(`/api/results?month=${month}`),
  whoTraded: (symbol: string, date: string) => req<WhoTraded>(`/api/stocks/${encodeURIComponent(symbol)}/who-traded?date=${date}`),
  newOpportunities: () => req<NewOpp[]>('/api/new-opportunities'),
  fiiDeals: (who: 'fii' | 'dii' = 'fii') => req<FiiDeals>(`/api/fii-deals?who=${who}`),
  newOppNews: (symbols: string[]) => req<Record<string, NewsInfo>>(`/api/new-opportunities/news?symbols=${encodeURIComponent(symbols.join(','))}`),
  newOppResults: (symbols: string[]) => req<Record<string, ResultsDate | null>>(`/api/new-opportunities/results?symbols=${encodeURIComponent(symbols.join(','))}`),
  stockCheck: (symbols: string[]) => req<Record<string, Partial<StockCheck>>>(`/api/analysis?symbols=${encodeURIComponent(symbols.join(','))}`),
  opportunities: () => req<OppRow[]>('/api/signals'),
  sectors: () => req<SectorOverview>('/api/sectors'),
  sectorStocks: (index: string) => req<SectorStocks>(`/api/sector-stocks?index=${encodeURIComponent(index)}`),
  alerts: () => req<{ unread: number; items: AlertItem[] }>('/api/alerts'),
  markRead: () => req<void>('/api/alerts/read', { method: 'POST' }),
  priceAlerts: () => req<PriceAlert[]>('/api/price-alerts'),
  addPriceAlert: (b: { symbol: string; price: number; tol: number; note: string; tol_auto?: boolean; side?: 'hh' | 'hl'; pct?: number; ref?: number; ref_date?: string; follow?: boolean; mult?: number }) =>
    req<PriceAlert>('/api/price-alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
  deletePriceAlert: (id: string) => req<void>(`/api/price-alerts/${id}`, { method: 'DELETE' }),
  rearmPriceAlert: (id: string) => req<void>(`/api/price-alerts/${id}/rearm`, { method: 'POST' }),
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
  searchStocks: (q: string, market = 'in') => req<StockHit[]>(`/api/search?q=${encodeURIComponent(q)}&market=${market}`),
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
/** Who was behind a day's volume, as far as NSE says (see whotraded.py). */
export interface WhoTraded {
  via_nse?: string
  symbol: string; code: string; date: string; lean: 'none' | 'churn' | 'transfer' | 'buying' | 'selling' | 'mixed'; lean_text: string; notes: string[]
  clients: { client: string; kind: 'fii' | 'dii' | 'trading' | 'other'; churn: boolean; deal: string; buy_qty: number; sell_qty: number; net_qty: number
    buy_avg: number | null; sell_avg: number | null; net_cr: number; gross_cr: number }[]
  facts: { volume: number | null; avg_volume?: number | null; ratio: number | null; change_pct: number | null; close: number | null; deliv_pct: number | null; trades: number | null }
  news: { date: string; title: string; text: string }[]
  holding: { quarter: string; promoter: number; public: number | null; promoter_change: number | null } | null
}
export type IpoStatus = 'open' | 'upcoming' | 'closed' | 'listed'
export type IpoCall = 'strong' | 'dip' | 'below' | 'steady'
/** One IPO. The listing and "since" figures exist only for listed issues that Yahoo has prices for (most SME issues are not on it). */
export interface Ipo {
  code: string; symbol: string; name: string; board: 'Mainboard' | 'SME'; type: string; status: IpoStatus
  open: string | null; close: string | null; listing: string | null; listing_est: string | null
  price_low: number | null; price_high: number | null; issue_price: number | null; size_cr: number | null
  sub: { total: number | null; qib: number | null; nii: number | null; retail: number | null } | null
  cur?: number | null; list_open?: number | null; list_close?: number | null; list_gain?: number | null; day1_pct?: number | null
  cur_pct?: number | null; since_list?: number | null; high?: number; low?: number; off_high?: number | null; days_listed?: number; day_pct?: number | null
  call?: IpoCall
}
export interface IpoResp { rows: Ipo[]; pending: number; as_of: string; source: string }
export interface Idea {
  symbol: string; name: string; sector: string; market_cap_cr: number | null; cap_class: 'Large cap' | 'Mid cap' | 'Small cap' | 'Unknown'; price: number; change: number; change_pct: number
  action: 'BUY' | 'SELL' | 'WATCH'; score: number; confidence: number
  entry: number; stop: number; target: number; rr: number | null; potential_pct: number; risk_pct: number
  as_of: string; reasons: string[]; in_watchlist: boolean
  swing: Swing | null // swing levels, volume, RSI, MACD, channel, delivery and score for the filters
}
/** A stock's measurements, as on the New opportunity page, without the identity fields. */
export type Swing = Omit<NewOpp, 'symbol' | 'name' | 'sector' | 'market_cap_cr' | 'cap_class' | 'in_watchlist'>
/** One Nifty 200 stock's measurements for the New opportunity page (filtered in the browser). */
/** A breakout still holding: the level that was broken, how many days ago, and how far the price is now above it. */
export interface Breakout { level: number; days_ago: number; pct_above: number }
export interface NewOpp {
  symbol: string; name: string; sector: string; market_cap_cr: number | null; cap_class: 'Large cap' | 'Mid cap' | 'Small cap' | 'Unknown'
  price: number; change_pct: number; as_of: string; in_watchlist: boolean
  sma50: number | null; sma100: number | null; sma200: number | null
  up_break: Breakout | null // closed above the highest high of the 20 days before it
  down_break: Breakout | null // a falling stock that closed above its last lower high
  higher_high: { price: number; days_ago: number; fall_pct: number } | null // the swing high the stock came down from, when it was a higher high
  lower_high: { label: string; price: number; gap_pct: number; days_ago: number } | null // last swing high when it was lower than the one before; gap_pct = % the price is below it
  lower_low: { label: string; price: number; gap_pct: number; days_ago: number } | null // last swing low when it was lower than the one before; gap_pct = % the price is above it
  higher_low: { label: string; price: number; gap_pct: number; days_ago: number } | null
  at_hh: { label: string; price: number; gap_pct: number; days_ago: number } | null // last swing high when it is a higher high; gap_pct = % the price is below it (negative once above)
  vol_ratios: number[]; vol_up: boolean[]
  rsi: number; rsi_prev: number
  macd: number; macd_signal: number; macd_hist: number; macd_hist_prev: number
  ret: { m1: number | null; m3: number | null; m6: number | null } // % return over about 1, 3 and 6 months
  uptrend: boolean; structure_up: boolean // a rising channel with a higher high and a higher low / just the swing sequence
  channel: Channel | null
  retest: Retest | null
  vol_q: VolQ
  stop: number | null; target: number | null; rr: number | null // reward against risk (capped at 10)
  sell: SellTrigger[] // reasons to think about booking profit
  delivery: Delivery | null // NSE delivered share of traded volume
  score: number // 0 to 100: how many things line up for a buy
}
/** The channel fitted to the last 120 closes: slope (% per 20 days), where the price sits in it (0 lower line, 100 upper line) and today's two lines. */
export interface Channel { slope_pct: number; pos: number; lower: number; upper: number }
/** A higher high that was broken (price ran past it and held) and that the price has now come back to. */
export interface Retest { level: number; broke_days_ago: number; gap_pct: number; ran_pct: number }
export interface VolQ {
  buy: { ratio: number; days_ago: number; close_pos: number; at_low: boolean } | null // heaviest green day of the last 10
  sell: { ratio: number; days_ago: number } | null // heaviest red day of the last 10
  dryup: number | null // average volume ratio while the stock pulled back (under 0.9 = quiet selling)
}
export interface SellTrigger { key: string; level: 'warn' | 'danger'; text: string }
export interface Delivery { latest: number; avg: number; days: number }
export interface ResultsDate { date: string; days: number }
export interface BuyCheckItem { key: string; title: string; status: 'good' | 'warn' | 'bad' | 'na'; detail: string }
export interface BuyVerdict { verdict: 'good' | 'wait' | 'avoid'; headline: string; checks: BuyCheckItem[] }
/** The full analysis of one stock (the buy popup and the sell alerts): the same measurements, plus the checklist. */
export interface StockCheck extends Omit<NewOpp, 'symbol' | 'name' | 'sector' | 'market_cap_cr' | 'cap_class' | 'in_watchlist'> {
  results: ResultsDate | null; check: BuyVerdict; error?: string
}
/** Recent headlines for a stock, each with its tone (-1 to 1) and what it is about (Results, Orders, Upgrade, Dividend, Expansion). */
export interface NewsInfo {
  score: number; label: 'positive' | 'neutral' | 'negative'; count: number
  headlines: { title: string; source: string; link: string; published: string; sentiment: number; tags: string[] }[]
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
/** The stocks in one sector index with today's change, best first (price and change are null when a quote is missing). */
export interface SectorStocks { index: string; name: string; stocks: { symbol: string; name: string; price: number | null; change: number | null; change_pct: number | null; swing: Swing | null }[] }
export interface SectorOverview {
  benchmark: { name: string; returns: Record<string, number | null> }
  sectors: { index: string; name: string; returns: Record<string, number | null>; vs_nifty: Record<string, number | null> }[]
}


/** A price reminder: reached ones (status 'hit') show in Home > Alerts. */
export interface PriceAlert {
  id: string; symbol: string; price: number; tol: number; note: string; status: 'active' | 'hit'
  created: string; hit_at: string | null; hit_price: number | null; now: number | null; change_pct: number | null
  side?: 'hh' | 'hl'; follow?: boolean; ref?: number; dir?: 'down' | 'up'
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
export interface HomeItem { symbol: string; name: string; unit: string; ok: boolean; price: number | null; change: number | null; change_pct: number | null; in_watchlist: boolean; inr?: { price: number; change: number; unit: string } | null; cur?: string; source?: string; contract?: string
  usd?: { symbol: string; unit: string; ok: boolean; price: number | null; change: number | null; change_pct: number | null; in_watchlist: boolean } }
export interface HomeGroup { id: string; title: string; note?: string; items: HomeItem[] }
export interface ChartEvents {
  currency: string; dividends: { date: string; amount: number | null; future: boolean; estimate?: boolean }[]
  results: { date: string; future: boolean; dividend_meeting?: boolean; eps?: number | null; estimate?: number | null; surprise?: number | null }[]
  splits: { date: string; ratio: number; text: string }[]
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
    signal: { label: 'BULLISH' | 'BEARISH' | 'NEUTRAL'; score: number; factors: Factor[] } | null // null in education mode
    key_strikes: { type: 'CE' | 'PE'; strike: number; oi: number; oi_change: number; oi_change_pct: number | null; ltp_change_pct: number; buildup: string }[]
  }
}
export interface OptionSummary {
  expiry: string; label: 'BULLISH' | 'BEARISH' | 'NEUTRAL'; score: number; pcr: number | null
  support: number; resistance: number; max_pain: number; buildup: string | null
}

export interface StockHit { symbol: string; name: string; display?: string; kind?: 'stock' | 'index'; exch?: 'NSE' | 'BSE' }

export interface FiiDeal { symbol: string; name: string; side: 'buy' | 'sell'; qty: number; value_cr: number; price: number; clients: string[]; n_clients: number }
export interface FiiDeals { days: { date: string; rows: FiiDeal[] }[] }

export interface BrokerCall { broker: string; rating: 'Buy' | 'Hold' | 'Sell'; action: string | null; target: number | null; upside: number | null; symbol: string | null; name?: string | null; roundup?: boolean; also?: number; title: string; source: string; link: string; published: string }
export interface RatingsResp { items: BrokerCall[]; brokers: string[] }
export interface StockRatings { items: BrokerCall[]; counts: { Buy: number; Hold: number; Sell: number }; avg_target: number | null; avg_upside: number | null }

export interface CompanyYear { year: number; revenue: number | null; net_income: number | null; operating_income: number | null; ebitda: number | null; debt: number | null; equity: number | null; ocf: number | null; fcf: number | null; net_margin: number | null }
export interface Slice { name: string; value: number }
export interface Company {
  symbol: string; name: string; currency_unit: string
  profile: { summary: string; city: string | null; state: string | null; country: string | null; sector: string | null; industry: string | null; employees: number | null; website: string | null; founded: number | null; officers: { name: string; title: string }[] }
  quarterly: { rows: { label: string; end: string; short: string; qn: number | null; span: string; upcoming: boolean; missing: boolean; revenue: number | null; net_income: number | null; op_margin: number | null; net_margin: number | null; rev_yoy: number | null; profit_yoy: number | null; rev_qoq: number | null; profit_qoq: number | null }[]; ytd: { fy: string; quarters: number; of: number; revenue: number; net_income: number; rev_yoy?: number | null; profit_yoy?: number | null } | null; notes: string[]; upcoming: Upcoming | null } | null
  holders: Slice[] | null; years: CompanyYear[]; sales_split: Slice[] | null; capital: Slice[] | null; outlook: string[]
  metrics: { revenue_cagr: number | null; profit_cagr: number | null; ebitda_cagr: number | null; span_years: number; net_margin: number | null; roe: number | null; debt_to_equity: number | null; ocf_to_profit: number | null; pe: number | null; market_cap: number | null; dividend_yield: number | null; financial?: boolean }
  rating: { score: number | null; label: string; verdict: 'good' | 'average' | 'bad' | 'unknown'; factors: { name: string; weight: number; score: number; text: string }[] }
}

export interface Upcoming {
  date: string | null; days: number | null; source: 'calendar' | 'rule' | null; quarter_end: string; currency: string
  eps: { avg: number | null; low: number | null; high: number | null }; revenue: { avg: number | null; low: number | null; high: number | null }
  profit_estimate: number | null; eps_year_ago?: number | null; eps_growth?: number | null; analysts?: number | null; rev_year_ago?: number | null; rev_growth?: number | null
  dividend: { annual_rate: number | null; yield_pct: number | null; payout_pct: number | null; history: { date: string; amount: number }[]; next_ex_date: string | null; next_pay_date: string | null }
}

export interface ResultRow {
  code: string; symbol: string; name: string; sector: string; nifty200: boolean; date: string; weekday: string; days: number
  status: 'confirmed' | 'tentative'; purpose: string; dividend_flag: boolean; loaded: boolean
  quarter: { qn: number; label: string; span: string; end: string }
  eps: { avg: number | null; low: number | null; high: number | null } | null
  revenue_cr: { avg: number | null; low: number | null; high: number | null } | null
  dividend: { rate: number | null; yield_pct: number | null; ex_date: string | null }
}
export interface ResultsResp { month: string; rows: ResultRow[]; pending: number; error: string; as_of: string; source: string }

export interface FlowDay { date: string; buy: number | null; sell: number | null; net: number | null }
export interface Pulse {
  as_of: string
  session: { tomorrow: string; weekday: string; open: boolean; reason: string; next_open: string; next_open_weekday: string }
  nifty: { date: string; open: number; high: number; low: number; close: number; change: number | null; change_pct: number | null }[]
  fii: { days: FlowDay[]; total: number; wanted: number }
  dii: { days: FlowDay[]; total: number; wanted: number }
}
export interface MyBroker { connected: boolean; expired: boolean; user: string; connected_at: string | null; expires_at: string | null; broker: string; label: string; configured: boolean; allowed: boolean; signed_in: boolean; redirect_uri?: string }
export interface BrokerConn { user: string; broker: string; broker_user: string; connected_at: string; expires_at: string; live: boolean }
export interface BrokerHolding { symbol: string; code: string; name: string; qty: number; avg_price: number | null; ltp: number | null; invested: number | null; value: number | null; pnl: number | null; pnl_pct: number | null; day_change: number | null; day_change_pct: number | null }
export interface BrokerHoldings { connected: boolean; rows: BrokerHolding[]; totals: { invested: number; value: number; pnl: number; pnl_pct: number | null } | null; error?: string }
