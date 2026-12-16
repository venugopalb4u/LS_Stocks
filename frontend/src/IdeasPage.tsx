import { useEffect, useState, type MutableRefObject } from 'react'
import StockLogo from './StockLogo'
import { api, type Candles, type Idea } from './api'
import IdeaChartPopup from './IdeaChartPopup'
import type { Theme } from './theme'
import { fmt, short } from './util'

const CAPS = ['Large cap', 'Mid cap', 'Small cap'] as const
const fmtCap = (cr: number) => (cr >= 100000 ? `${(cr / 100000).toFixed(2)} L Cr` : `${Math.round(cr).toLocaleString('en-IN')} Cr`)
type Tab = 'BUY' | 'SELL' | 'WATCH'
const TABS: [Tab, string][] = [['BUY', 'Buy'], ['SELL', 'Sell / avoid'], ['WATCH', 'Watch']]
const TAB_HELP: Record<Tab, string> = {
  BUY: 'Bullish setups with reward:risk of 1.5 or better. Entry is the latest price; the stop-loss sits below recent lows and the target at the next resistance.',
  SELL: 'Bearish setups: exit or avoid these. Levels are for reference (cash-segment holders exit; it is not a short-selling call).',
  WATCH: 'A lean one way but not strong enough, or the reward is too small for the risk. Keep an eye on them.',
}

/** Trade ideas as cards (Entry, Stop-loss, Target, potential), with one-click add to the watchlist. */
export default function IdeasPage({ onAdded, onOpen, listId, listName, theme, marketOpen, cache }: {
  onAdded: () => Promise<void> | void; onOpen: (s: string) => void; listId?: number; listName?: string
  theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [viewing, setViewing] = useState<string>('') // symbol whose chart popup is open
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab | null>(null)
  const [sector, setSector] = useState('All')
  const [cap, setCap] = useState('All')
  const [busy, setBusy] = useState<string>('')
  const [rowErr, setRowErr] = useState<Record<string, string>>({})

  useEffect(() => {
    let off = false
    const load = () => api.ideas().then((x) => { if (!off) { setIdeas(x); setErr('') } }).catch((e) => { if (!off) setErr(e.message) })
    load()
    const t = window.setInterval(load, 300000)
    return () => { off = true; window.clearInterval(t) }
  }, [])

  const count = (t: Tab) => (ideas ?? []).filter((i) => i.action === t).length
  const active: Tab = tab ?? (count('BUY') ? 'BUY' : count('WATCH') ? 'WATCH' : 'SELL')
  const inTab = (ideas ?? []).filter((i) => i.action === active)
  const sectors = Array.from(new Set(inTab.map((i) => i.sector))).sort()
  const sec = sectors.includes(sector) ? sector : 'All' // a sector with nothing in this tab falls back to All
  const caps = CAPS.filter((c) => inTab.some((i) => i.cap_class === c))
  const capSel = caps.includes(cap as never) ? cap : 'All'
  // each filter's counts take the other filter into account, so a chip never leads to an empty list
  const bySector = (x: string) => inTab.filter((i) => (capSel === 'All' || i.cap_class === capSel) && (x === 'All' || i.sector === x)).length
  const byCap = (x: string) => inTab.filter((i) => (sec === 'All' || i.sector === sec) && (x === 'All' || i.cap_class === x)).length
  const list = inTab.filter((i) => (sec === 'All' || i.sector === sec) && (capSel === 'All' || i.cap_class === capSel))
    .sort((a, b) => (active === 'WATCH' ? b.potential_pct - a.potential_pct : b.potential_pct * (b.rr ?? 0) - a.potential_pct * (a.rr ?? 0)))

  const shown = (ideas ?? []).find((i) => i.symbol === viewing)
  const addLabel = `+ Add to ${listName ?? 'watchlist'}`

  async function add(i: Idea) {
    setBusy(i.symbol); setRowErr((e) => ({ ...e, [i.symbol]: '' }))
    try {
      await api.add(i.symbol, listId)
      setIdeas((cur) => cur && cur.map((x) => (x.symbol === i.symbol ? { ...x, in_watchlist: true } : x)))
      await onAdded()
    } catch (ex) { setRowErr((e) => ({ ...e, [i.symbol]: (ex as Error).message })) } finally { setBusy('') }
  }

  return (
    <div className="page ideas">
      <h2>Trade ideas</h2>
      <div className="muted">Swing setups found by scanning about 70 liquid NSE stocks with the same signal engine as your watchlist. Add the ones you like to your watchlist to chart and track them.</div>
      <div className="ideatabs">
        {TABS.map(([k, l]) => <button key={k} className={active === k ? 'on' : ''} onClick={() => setTab(k)}>{l} ({ideas ? count(k) : '…'})</button>)}
      </div>
      {ideas && sectors.length > 1 && (
        <div className="idsectors">
          <span className="muted">Sector</span>
          {['All', ...sectors].map((x) => (
            <button key={x} className={sec === x ? 'on' : ''} onClick={() => setSector(x)}>
              {x} ({bySector(x)})
            </button>
          ))}
        </div>
      )}
      {ideas && caps.length > 1 && (
        <div className="idsectors">
          <span className="muted" title="Large cap: Rs 1,00,000 crore and above. Mid cap: Rs 30,000 to 1,00,000 crore. Small cap: below Rs 30,000 crore.">Market cap</span>
          {['All', ...caps].map((x) => (
            <button key={x} className={capSel === x ? 'on' : ''} onClick={() => setCap(x)}>{x} ({byCap(x)})</button>
          ))}
        </div>
      )}
      <div className="muted idhelp">{TAB_HELP[active]}</div>
      {err && <div className="banner">{err}</div>}
      {!ideas && !err && <div className="muted pad">Scanning the market… the first scan takes about 15 seconds.</div>}
      {ideas && list.length === 0 && <div className="muted pad">No {TABS.find(([k]) => k === active)?.[1].toLowerCase()} ideas right now.</div>}
      <div className="idgrid">
        {list.map((i) => {
          const up = i.change >= 0
          return (
            <div key={i.symbol} className="idcard">
              <div className="idtop"><span>Signal as of {i.as_of}</span><span className={`badge ${i.action === 'BUY' ? 'buy' : i.action === 'SELL' ? 'sell' : 'watch'}`}>{i.action}</span></div>
              <div className="idname">
                <div><StockLogo symbol={i.symbol} /><b>{short(i.symbol)}</b><div className="muted nm">{i.name}</div><span className="idsec">{i.sector}</span> <span className="idsec" title="Market capitalisation">{i.cap_class}{i.market_cap_cr ? ` · ₹${fmtCap(i.market_cap_cr)}` : ''}</span></div>
                <div className="idprice"><b className={up ? 'up' : 'down'}>{fmt(i.price)}</b><div className={`nm ${up ? 'up' : 'down'}`}>{up ? '+' : ''}{fmt(i.change)} ({up ? '+' : ''}{i.change_pct.toFixed(2)}%)</div></div>
              </div>
              <div className="idlevels">
                <div><span>Stop-loss</span><b>{fmt(i.stop)}</b></div>
                <div><span>Entry price</span><b>{fmt(i.entry)}</b></div>
                <div><span>Target</span><b>{fmt(i.target)}</b></div>
              </div>
              {i.reasons.length > 0 && <ul className="idwhy">{i.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
              <div className="idbottom">
                <div className="idpot"><b className={i.action === 'SELL' ? 'down' : 'up'}>{i.potential_pct.toFixed(2)}%</b><span>Potential</span><small>Risk {i.risk_pct.toFixed(1)}% · R:R {i.rr ?? '–'}</small></div>
                <div className="idactions">
                <button className="idview" onClick={() => setViewing(i.symbol)} title="See the chart with entry, stop and target before adding">View chart</button>
                {i.in_watchlist
                  ? <button className="idbtn open" onClick={() => onOpen(i.symbol)}>✓ In watchlist · Chart</button>
                  : <button className="idbtn" disabled={busy === i.symbol} onClick={() => add(i)}>{busy === i.symbol ? 'Adding…' : addLabel}</button>}
                </div>
              </div>
              {rowErr[i.symbol] && <div className="down nm">{rowErr[i.symbol]}</div>}
            </div>
          )
        })}
      </div>
      {shown && (
        <IdeaChartPopup idea={shown} theme={theme} marketOpen={marketOpen} cache={cache} addLabel={addLabel} busy={busy === shown.symbol}
          error={rowErr[shown.symbol]} onAdd={() => add(shown)} onOpen={() => onOpen(shown.symbol)} onClose={() => setViewing('')} />
      )}
      <div className="muted foot2">Signals are decision support, not advice. They come from price, trend, RSI, MACD and pivot levels only (no news or results check), so open the chart and Overview before acting.</div>
    </div>
  )
}
