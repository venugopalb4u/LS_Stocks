export const fmt = (n?: number | null) =>
  n === undefined || n === null ? '–' : n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const INDEX_LABEL: Record<string, string> = {
  '^NSEI': 'NIFTY 50', '^NSEBANK': 'BANK NIFTY', 'NIFTY_FIN_SERVICE.NS': 'FIN NIFTY', '^CNXIT': 'NIFTY IT', '^CNXPHARMA': 'NIFTY PHARMA',
  '^CNXFMCG': 'NIFTY FMCG', '^CNXAUTO': 'NIFTY AUTO', '^CNXMETAL': 'NIFTY METAL', '^CNXENERGY': 'NIFTY ENERGY', '^CNXREALTY': 'NIFTY REALTY',
  '^CNXINFRA': 'NIFTY INFRA', '^CNXPSE': 'NIFTY PSE', '^NSMIDCP': 'NIFTY NEXT 50',
  'DX-Y.NYB': 'DOLLAR INDEX', 'USDINR=X': 'USD/INR', 'MCX:GOLD': 'GOLD', 'MCX:SILVER': 'SILVER', 'MCX:CRUDEOIL': 'CRUDE OIL', 'GC=F': 'GOLD', 'SI=F': 'SILVER', 'CL=F': 'CRUDE OIL',
}
export const short = (s: string) => INDEX_LABEL[s] ?? s.replace(/\.NS$|\.BO$/, '')
/** A futures contract such as gold (GC=F): no NSE option chain, no portfolio entry. */
export const isFuture = (s: string) => s.endsWith('=F') || s.startsWith('MCX:') || isCurrency(s)
export const isCurrency = (s: string) => s.endsWith('=X') || s === 'DX-Y.NYB'
export const exchangeOf = (s: string) => (s.startsWith('MCX:') ? 'MCX' : isCurrency(s) ? 'Currency' : isFuture(s) ? 'Futures' : 'NSE')
export const cls = (n?: number | null) => (n === undefined || n === null || n === 0 ? '' : n > 0 ? 'up' : 'down')
export const pct = (n?: number | null) => (n === undefined || n === null ? '–' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`)
export const actionClass = (a?: string) => (a === 'BUY' ? 'buy' : a === 'SELL' ? 'sell' : 'watch')
