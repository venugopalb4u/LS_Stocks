export const fmt = (n?: number | null) =>
  n === undefined || n === null ? '–' : n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const INDEX_LABEL: Record<string, string> = {
  '^NSEI': 'NIFTY 50', '^NSEBANK': 'BANK NIFTY', 'NIFTY_FIN_SERVICE.NS': 'FIN NIFTY', '^CNXIT': 'NIFTY IT', '^CNXPHARMA': 'NIFTY PHARMA',
  '^CNXFMCG': 'NIFTY FMCG', '^CNXAUTO': 'NIFTY AUTO', '^CNXMETAL': 'NIFTY METAL', '^CNXENERGY': 'NIFTY ENERGY', '^CNXREALTY': 'NIFTY REALTY',
  '^CNXINFRA': 'NIFTY INFRA', '^CNXPSE': 'NIFTY PSE', '^NSMIDCP': 'NIFTY NEXT 50',
  'DX-Y.NYB': 'DOLLAR INDEX', 'USDINR=X': 'USD/INR', 'MCX:GOLD': 'GOLD', 'MCX:SILVER': 'SILVER', 'MCX:CRUDEOIL': 'CRUDE OIL', 'GC=F': 'GOLD', 'SI=F': 'SILVER', 'CL=F': 'CRUDE OIL',
}
export const short = (s: string) => INDEX_LABEL[s] ?? s.replace(/\.NS$|\.BO$/, '')
export const isCurrency = (s: string) => s.endsWith('=X') || s === 'DX-Y.NYB'
/** A plain US ticker such as AAPL or BRK-B (NSE symbols end .NS; indices, futures and currencies have ^ = : or a dot). */
export const isUs = (s: string) => /^[A-Z0-9]{1,6}(-[A-Z0-9]{1,2})?$/.test(s)
/** Anything that is not an NSE stock: no NSE option chain, no portfolio entry, charts that update outside NSE hours. */
export const offNse = (s: string) => s.endsWith('=F') || s.startsWith('MCX:') || isCurrency(s) || isUs(s)
/** shares have a company behind them; indices, currencies, futures and MCX contracts do not */
export const hasCompany = (s: string) => !s.startsWith('^') && !s.startsWith('MCX:') && !s.endsWith('=F') && !isCurrency(s)
export const exchangeOf = (s: string) => (s.startsWith('MCX:') ? 'MCX' : isCurrency(s) ? 'Currency' : s.endsWith('=F') ? 'Futures' : isUs(s) ? 'US' : s.endsWith('.BO') ? 'BSE' : 'NSE')
export const cls = (n?: number | null) => (n === undefined || n === null || n === 0 ? '' : n > 0 ? 'up' : 'down')
export const pct = (n?: number | null) => (n === undefined || n === null ? '–' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`)
export const actionClass = (a?: string) => (a === 'BUY' ? 'buy' : a === 'SELL' ? 'sell' : 'watch')
