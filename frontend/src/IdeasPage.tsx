import { useEffect, useState, type MutableRefObject } from 'react'
import { useStructures } from './useStructures'
import { STRUCT_CHIPS, callClass, type StructCall } from './structure'
import StockLogo from './StockLogo'
import { api, type Candles, type Idea } from './api'
import ComparePopup from './ComparePopup'
import IdeaChartPopup from './IdeaChartPopup'
import IdeaFilters, { DEFAULT_FILTER, activeLabels, loadFilter, passesIdea, saveFilter, swingTags, type IdeaFilter } from './IdeaFilters'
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
export default function IdeasPage({ onAdded, onOpen, onBuy, onFilters, listId, listName, theme, marketOpen, cache }: {
  onBuy: (symbol: string, price?: number) => void // opens the pre-buy checklist
  onFilters?: (open: boolean) => void // told when the filter window opens or closes, so the app can fold the watchlist
  onAdded: () => Promise<void> | void; onOpen: (s: string) => void; listId?: number; listName?: string
  theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [viewing, setViewing] = useState<string>('') // symbol whose chart popup is open
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab | null>(null)
  const [f, setF] = useState<IdeaFilter>(loadFilter) // every filter lives in the floating Filters window
  const [fOpen, setFOpen] = useState(false)
  // Analysis filter: the same sort and structure (HH / HL) chips as the watchlist
  const [aOpen, setAOpen] = useState(false)
  const [aStruct, setAStruct] = useState<StructCall[]>([])
  const [aSort, setASort] = useState<'default' | 'az' | 'price_lo' | 'price_hi' | 'pct_hi' | 'pct_lo' | 'pot_hi'>('default')
  const [cmpMode, setCmpMode] = useState(false) // checkboxes on the cards: pick 2 or 3 ideas to compare
  const [cmpSel, setCmpSel] = useState<string[]>([])
  const [cmpOpen, setCmpOpen] = useState(false)
  const toggleCmp = (s: string) => setCmpSel((c) => (c.includes(s) ? c.filter((x) => x !== s) : c.length < 3 ? [...c, s] : c))
  const stopCmp = () => { setCmpMode(false); setCmpSel([]); setCmpOpen(false) }
  useEffect(() => { onFilters?.(fOpen); return () => onFilters?.(false) }, [fOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<IdeaFilter>) => setF((cur) => { const n = { ...cur, ...p }; saveFilter(n); return n })
  const resetFilters = () => { setF(DEFAULT_FILTER); saveFilter(DEFAULT_FILTER); setAStruct([]); setASort('default') }
  const [busy, setBusy] = useState<string>('')
  const [rowErr, setRowErr] = useState<Record<string, string>>({})

  useEffect(() => {
    let off = false
    const load = () => api.ideas().then((x) => { if (!off) { setIdeas(x); setErr('') } }).catch((e) => { if (!off) setErr(e.message) })
    load()
    const t = window.setInterval(load, 300000)
    return () => { off = true; window.clearInterval(t) }
  }, [])

  const structs = useStructures(aOpen || aStruct.length ? (ideas ?? []).map((i) => i.symbol) : [])
  const passA = (i: Idea) => !aStruct.length || (!!structs[i.symbol] && aStruct.includes(structs[i.symbol]!.call))
  const aCount = aStruct.length + (aSort !== 'default' ? 1 : 0)
  const count = (t: Tab) => (ideas ?? []).filter((i) => i.action === t && passesIdea(i, f) && passA(i)).length // the tab counts follow the filters
  const active: Tab = tab ?? (count('BUY') ? 'BUY' : count('WATCH') ? 'WATCH' : 'SELL')
  const inTab = (ideas ?? []).filter((i) => i.action === active)
  const sectors = Array.from(new Set(inTab.map((i) => i.sector))).sort()
  const caps = CAPS.filter((c) => inTab.some((i) => i.cap_class === c))
  // how many ideas in this tab would match if one filter were changed (the chips in the window show these)
  const countWith = (p: Partial<IdeaFilter>) => inTab.filter((i) => passesIdea(i, { ...f, ...p })).length
  const bySort: Record<string, (a: Idea, b: Idea) => number> = {
    az: (a, b) => short(a.symbol).localeCompare(short(b.symbol)), price_lo: (a, b) => a.price - b.price, price_hi: (a, b) => b.price - a.price,
    pct_hi: (a, b) => b.change_pct - a.change_pct, pct_lo: (a, b) => a.change_pct - b.change_pct, pot_hi: (a, b) => b.potential_pct - a.potential_pct,
  }
  const list = inTab.filter((i) => passesIdea(i, f) && passA(i))
    .sort(bySort[aSort] ?? ((a, b) => (active === 'WATCH' ? b.potential_pct - a.potential_pct : b.potential_pct * (b.rr ?? 0) - a.potential_pct * (a.rr ?? 0))))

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
        <button className={`idfilterbtn anbtn ${aOpen ? 'on' : ''}`} aria-pressed={aOpen} onClick={() => setAOpen(!aOpen)} title="Analysis filter: sort, and the structure call (HH / HL on the 6-month chart), the same as in your watchlist">
          ▾ Analysis filter{aCount ? ` (${aCount})` : ''}
        </button>
        <button className={`idfilterbtn cmpbtn ${cmpMode ? 'on' : ''}`} onClick={() => (cmpMode ? stopCmp() : setCmpMode(true))} title={cmpMode ? 'Stop comparing' : 'Tick 2 or 3 ideas and compare which is the best to buy'}>{cmpMode ? 'Cancel compare' : 'Compare'}</button>
        <button className={`idfilterbtn ${fOpen ? 'on' : ''}`} onClick={() => setFOpen(!fOpen)} title="Open the filters window: setup (pullback, at HH, at HL), trend, volume, RSI / MACD, sector and more">
          ☰ Adv filter{activeLabels(f).length ? ` (${activeLabels(f).length})` : ''}
        </button>
      </div>
      {aOpen && (
        <div className="wfpanel idanalysis">
          <label>Sort by
            <select value={aSort} onChange={(e) => setASort(e.target.value as typeof aSort)}>
              <option value="default">Best first (default)</option><option value="pot_hi">Potential, high to low</option><option value="az">A to Z</option>
              <option value="price_lo">Price, low to high</option><option value="price_hi">Price, high to low</option>
              <option value="pct_hi">Change %, high to low</option><option value="pct_lo">Change %, low to high</option>
            </select>
          </label>
          <div className="wfsigs"><span title="Read from the 6-month daily chart: HH / HL / LH / LL swings and the channel">Structure</span>
            {STRUCT_CHIPS.map(([k, l]) => {
              const n = inTab.filter((i) => structs[i.symbol]?.call === k).length
              return <button key={k} className={`wfchip st-${callClass(k)} ${aStruct.includes(k) ? 'on' : ''}`} aria-pressed={aStruct.includes(k)}
                onClick={() => setAStruct((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}{n ? ` (${n})` : ''}</button>
            })}
          </div>
          {aStruct.length > 0 && inTab.some((i) => !(i.symbol in structs)) && <div className="muted">Reading the charts… the counts fill in over a few seconds.</div>}
        </div>
      )}
      {cmpMode && (
        <div className="cmpbar idcmpbar">
          <span className="muted">{cmpSel.length < 2 ? `Tick 2 or 3 ideas (${cmpSel.length} chosen)` : `${cmpSel.length} chosen${cmpSel.length === 3 ? ' (the most)' : ''}`}. Ticks stay when you change the tab.</span>
          <button className="primary" disabled={cmpSel.length < 2} onClick={() => setCmpOpen(true)}>{cmpOpen ? 'Showing' : 'Compare'} {cmpSel.length >= 2 ? cmpSel.length : ''}</button>
        </div>
      )}
      {(activeLabels(f).length > 0 || aCount > 0) && (
        <div className="idactive">
          {activeLabels(f).map((l) => <span key={l} className="idsec">{l}</span>)}
          {aStruct.map((k) => <span key={k} className="idsec">Structure: {STRUCT_CHIPS.find(([x]) => x === k)?.[1]}</span>)}
          <button className="linklike" onClick={resetFilters}>Clear filters</button>
        </div>
      )}
      <div className="muted idhelp">{TAB_HELP[active]}</div>
      {err && <div className="banner">{err}</div>}
      {!ideas && !err && <div className="muted pad">Scanning the market… the first scan takes about 15 seconds.</div>}
      {ideas && list.length === 0 && <div className="muted pad">No {TABS.find(([k]) => k === active)?.[1].toLowerCase()} ideas {activeLabels(f).length ? 'match the filters' : 'right now'}.{activeLabels(f).length > 0 && <> <button className="linklike" onClick={resetFilters}>Clear filters</button></>}</div>}
      <div className="idgrid">
        {list.map((i) => {
          const up = i.change >= 0
          return (
            <div key={i.symbol} className={`idcard ${cmpSel.includes(i.symbol) ? 'cmpsel' : ''}`}
              onClick={cmpMode ? (e) => { if (!(e.target as HTMLElement).closest('button, a, input')) toggleCmp(i.symbol) } : undefined}>
              <div className="idtop"><span>{cmpMode && <input type="checkbox" className="cmpcheck" aria-label={`Compare ${short(i.symbol)}`} checked={cmpSel.includes(i.symbol)} disabled={!cmpSel.includes(i.symbol) && cmpSel.length >= 3}
                title={!cmpSel.includes(i.symbol) && cmpSel.length >= 3 ? 'Three is the most: untick one first' : ''} onChange={() => toggleCmp(i.symbol)} />}Signal as of {i.as_of}</span><span className={`badge ${i.action === 'BUY' ? 'buy' : i.action === 'SELL' ? 'sell' : 'watch'}`}>{i.action}</span></div>
              <div className="idname">
                <div><StockLogo symbol={i.symbol} /><b>{short(i.symbol)}</b><div className="muted nm">{i.name}</div>
                  {swingTags(i, f.near).map((t) => <span key={t} className="notag">{t}</span>)}<span className="idsec">{i.sector}</span> <span className="idsec" title="Market capitalisation">{i.cap_class}{i.market_cap_cr ? ` · ₹${fmtCap(i.market_cap_cr)}` : ''}</span></div>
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
      {cmpOpen && (
        <ComparePopup symbols={cmpSel} theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setCmpOpen(false)} onRemove={toggleCmp}
          onOpen={(s) => { stopCmp(); onOpen(s) }} onBuy={(symbol, price) => { stopCmp(); onBuy(symbol, price) }} />
      )}
      {fOpen && <IdeaFilters f={f} set={set} reset={resetFilters} count={countWith} sectors={sectors} caps={caps} matches={list.length} total={inTab.length} onClose={() => setFOpen(false)} title="Adv filter" />}
      {shown && (
        <IdeaChartPopup idea={shown} theme={theme} marketOpen={marketOpen} cache={cache} addLabel={addLabel} busy={busy === shown.symbol}
          error={rowErr[shown.symbol]} onAdd={() => add(shown)} onOpen={() => onOpen(shown.symbol)} onClose={() => setViewing('')} />
      )}
      <div className="muted foot2">Signals are decision support, not advice. They come from price, trend, RSI, MACD and pivot levels only (no news or results check), so open the chart and Overview before acting.</div>
    </div>
  )
}
