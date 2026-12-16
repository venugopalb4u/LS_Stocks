export const fmt = (n?: number | null) =>
  n === undefined || n === null ? '–' : n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const INDEX_LABEL: Record<string, string> = {
  '^NSEI': 'NIFTY 50', '^NSEBANK': 'BANK NIFTY', 'NIFTY_FIN_SERVICE.NS': 'FIN NIFTY', '^CNXIT': 'NIFTY IT', '^CNXPHARMA': 'NIFTY PHARMA',
  '^CNXFMCG': 'NIFTY FMCG', '^CNXAUTO': 'NIFTY AUTO', '^CNXMETAL': 'NIFTY METAL', '^CNXENERGY': 'NIFTY ENERGY', '^CNXREALTY': 'NIFTY REALTY',
  '^CNXINFRA': 'NIFTY INFRA', '^CNXPSE': 'NIFTY PSE', '^NSMIDCP': 'NIFTY NEXT 50',
}
export const short = (s: string) => INDEX_LABEL[s] ?? s.replace(/\.NS$|\.BO$/, '')
export const cls = (n?: number | null) => (n === undefined || n === null || n === 0 ? '' : n > 0 ? 'up' : 'down')
export const pct = (n?: number | null) => (n === undefined || n === null ? '–' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`)
export const actionClass = (a?: string) => (a === 'BUY' ? 'buy' : a === 'SELL' ? 'sell' : 'watch')
