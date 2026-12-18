import { useEffect, useMemo, useState, type MutableRefObject } from 'react'
import { createPortal } from 'react-dom'
import StockLogo from './StockLogo'
import { api, type Candles, type NewOpp, type NewsInfo, type ResultsDate } from './api'
import ChartPopup from './ChartPopup'
import type { Theme } from './theme'
import { Chips, Switch, heavy, inZone, numPick, pick, RSI_ZONES, type MacdMode, type RsiZone, type Side } from './FilterUi'
import { fmt, short } from './util'

const CAPS = ['Large cap', 'Mid cap', 'Small cap'] as const
// the page has four tabs; each one shows only the filters that matter for it
type Tab = 'pull' | 'break' | 'rev' | 'best'
type Brk = 'hh' | 'retest' // breakout above the recent high, or the retest of a broken higher high
type Rev = 'll' | 'lh' | 'down' // reversal watch: near a lower low, near a lower high, or breaking out of a downtrend
type Setup = 'pullback' | 'upbreak' | 'retest' | 'downbreak' | 'best'
type Level = 'lh' | 'll' | 'hl' // the swing level a pullback is measured from
interface Spec { tab: Tab; brk: Brk; rev: Rev }
const TABS: [Tab, string, string][] = [
  ['pull', 'Pullback to a higher low', 'Stocks in an uptrend that dipped back to a higher low near the bottom of their channel: the usual best place to buy.'],
  ['break', 'Breakouts & retest', 'Uptrend stocks breaking above a recent high, or coming back to retest the higher high they broke (the safer entry).'],
  ['rev', 'Reversal watch', 'Stocks still below their highs: near a lower low, a lower high, or breaking out of a downtrend. A watch list, not a buy until a higher low forms above the low.'],
  ['best', 'Best ranked', 'Every uptrend setup (pullback, breakout, retest) ranked by score: trend, place in the channel, volume quality, RSI, MACD, reward against risk and delivery %.'],
]
const derive = (s: Spec): { setup: Setup; level: Level } =>
  s.tab === 'pull' ? { setup: 'pullback', level: 'hl' }
    : s.tab === 'break' ? { setup: s.brk === 'hh' ? 'upbreak' : 'retest', level: 'hl' }
      : s.tab === 'rev' ? (s.rev === 'down' ? { setup: 'downbreak', level: 'lh' } : { setup: 'pullback', level: s.rev })
        : { setup: 'best', level: 'hl' }
const LEVEL_NAME: Record<Level, string> = { ll: 'Lower low', hl: 'Higher low', lh: 'Lower high' }

type SortKey = 'stock' | 'day' | 'gap' | 'vol' | 'rsi' | 'score' | 'rr' | 'chan'
type Trend = 'up' | 'down' | 'any'
const AVGS = [50, 100, 200] as const
const SELL_SHORT: Record<string, string> = { top: 'channel top', redvol: 'heavy selling', rsi: 'RSI hot', broke: 'higher low broken' }

const DAY_MS = 86400000
/** Positive news that confirms the move: a good headline about results, orders, an upgrade, a dividend or an expansion inside the window,
 *  with no clearly bad headline in it and no negative tone overall. */
function newsConfirms(n: NewsInfo | undefined, days: number) {
  if (!n || n.label === 'negative') return false
  const recent = n.headlines.filter((h) => Date.now() - new Date(h.published).getTime() <= days * DAY_MS)
  return recent.some((h) => h.sentiment > 0 && h.tags.length > 0) && !recent.some((h) => h.sentiment <= -0.4)
}
const ago = (iso: string) => { const d = Math.floor((Date.now() - new Date(iso).getTime()) / DAY_MS); return d <= 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago` }
const daysAgo = (d: number) => (d === 0 ? 'today' : `${d} day${d === 1 ? '' : 's'} ago`)

/** Stocks in an uptrend, split into tabs: pullback to a higher low, breakouts and retests, reversal watch, and a ranked list. Set filters, review, buy with a checklist, or add to the watchlist. */
export default function NewOpportunityPage({ onAdded, onOpen, onBuy, listId, listName, theme, marketOpen, cache, filterHost }: {
  filterHost: HTMLElement | null // the left panel the filters are drawn into
  onAdded: () => Promise<void> | void; onOpen: (s: string) => void; listId?: number; listName?: string
  onBuy: (symbol: string, price?: number) => void // opens the pre-buy checklist
  theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
}) {
  const [rows, setRows] = useState<NewOpp[] | null>(null)
  const [err, setErr] = useState('')
  const [viewing, setViewing] = useState('')
  const [busy, setBusy] = useState('')
  const [rowErr, setRowErr] = useState<Record<string, string>>({})
  const [tab, setTab] = useState<Tab>(() => pick('ls-no-tab', ['pull', 'break', 'rev', 'best'], 'pull'))
  const [brk, setBrk] = useState<Brk>(() => pick('ls-no-brk', ['hh', 'retest'], 'retest'))
  const [rev, setRev] = useState<Rev>(() => pick('ls-no-rev', ['ll', 'lh', 'down'], 'lh'))
  const spec: Spec = { tab, brk, rev }
  const { setup, level } = derive(spec)
  // filters, in the order they appear in the left panel
  const [upOnly, setUpOnly] = useState(() => localStorage.getItem('ls-no-uponly') !== '0') // rising channel with a higher high and a higher low
  const [trend, setTrend] = useState<Trend>(() => pick('ls-no-trend', ['up', 'down', 'any'], 'up'))
  const [avg, setAvg] = useState<50 | 100 | 200>(() => ([100, 200].includes(Number(localStorage.getItem('ls-no-avg'))) ? Number(localStorage.getItem('ls-no-avg')) as 100 | 200 : 50))
  const [volOn, setVolOn] = useState(() => localStorage.getItem('ls-no-volon') !== '0')
  const [side, setSide] = useState<Side>(() => pick('ls-no-side', ['buy', 'sell', 'both'], 'buy'))
  const [volMin, setVolMin] = useState(() => Number(localStorage.getItem('ls-no-volmin')) || 2)
  const [rsiZone, setRsiZone] = useState<RsiZone>(() => pick('ls-no-rsi', RSI_ZONES.map(([k]) => k), '40-70'))
  const [rsiRise, setRsiRise] = useState(() => localStorage.getItem('ls-no-rsirise') !== '0')
  const [macdMode, setMacdMode] = useState<MacdMode>(() => pick('ls-no-macd', ['any', 'above', 'turn', 'below'], 'turn'))
  const [days, setDays] = useState(() => ([5, 20].includes(Number(localStorage.getItem('ls-no-days'))) ? Number(localStorage.getItem('ls-no-days')) : 10)) // look-back for heavy volume and breakouts
  const [near, setNear] = useState<number>(() => Number(localStorage.getItem('ls-no-near') ?? 3)) // % from the swing level; 0 = any
  const [chMax, setChMax] = useState(() => numPick('ls-no-chmax', [0, 25, 45, 70], 0)) // highest place in the channel; 0 = any
  const [rrMin, setRrMin] = useState(() => numPick('ls-no-rrmin', [0, 1.5, 2, 3], 0))
  const [delMin, setDelMin] = useState(() => numPick('ls-no-delmin', [0, 40, 50, 60], 0)) // delivery % at least; 0 = any
  const [hideExt, setHideExt] = useState(() => localStorage.getItem('ls-no-hideext') !== '0') // breakouts and the ranked list: leave out stocks at the top of the channel
  const [minScore, setMinScore] = useState(() => numPick('ls-no-minscore', [0, 40, 50, 60, 70], 50))
  const [fromHh, setFromHh] = useState(() => localStorage.getItem('ls-no-hh') !== '0') // must be coming down from a higher high
  const [newsOn, setNewsOn] = useState(() => localStorage.getItem('ls-no-news') === '1') // only stocks with positive news
  const [newsDays, setNewsDays] = useState(() => Number(localStorage.getItem('ls-no-newsdays')) || 7)
  const [resOn, setResOn] = useState(() => localStorage.getItem('ls-no-resskip') === '1') // leave out stocks reporting results soon
  const [resDays, setResDays] = useState(() => numPick('ls-no-resdays', [7, 14], 7))
  const [news, setNews] = useState<Record<string, NewsInfo>>({})
  const [newsBusy, setNewsBusy] = useState(false)
  const [results, setResults] = useState<Record<string, ResultsDate | null>>({})
  const [cap, setCap] = useState('All')
  const [sector, setSector] = useState('All')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>(() => ({ key: tab === 'best' ? 'score' : 'vol', dir: -1 }))

  useEffect(() => {
    let off = false
    const load = () => api.newOpportunities().then((x) => { if (!off) { setRows(x); setErr('') } }).catch((e) => { if (!off) setErr(e.message) })
    load()
    const t = window.setInterval(load, 300000)
    return () => { off = true; window.clearInterval(t) }
  }, [])
  const save = (k: string, v: string | number) => localStorage.setItem(k, String(v))
  const reset = () => {
    setUpOnly(true); setTrend('up'); setAvg(50); setVolOn(true); setSide('buy'); setVolMin(2); setRsiZone('40-70'); setRsiRise(true); setMacdMode('turn'); setDays(10); setNear(3)
    setChMax(0); setRrMin(0); setDelMin(0); setHideExt(true); setMinScore(50); setFromHh(true); setNewsOn(false); setNewsDays(7); setResOn(false); setResDays(7); setCap('All'); setSector('All')
    for (const k of ['uponly', 'trend', 'avg', 'volon', 'side', 'volmin', 'rsi', 'rsirise', 'macd', 'days', 'near', 'chmax', 'rrmin', 'delmin', 'hideext', 'minscore', 'hh', 'news', 'newsdays', 'resskip', 'resdays']) localStorage.removeItem(`ls-no-${k}`)
  }
  const changeTab = (t: Tab) => { setTab(t); save('ls-no-tab', t); setSort({ key: t === 'best' ? 'score' : 'vol', dir: -1 }) }
  const swingOf = (o: NewOpp, lv: Level) => (lv === 'lh' ? o.lower_high : lv === 'll' ? o.lower_low : o.higher_low)
  /** What kind of setup a stock shows: in the ranked tab it is whichever applies (retest, then breakout, then pullback). */
  const kindOf = (o: NewOpp, st: Setup = setup): Exclude<Setup, 'best'> => (st !== 'best' ? st : o.retest ? 'retest' : o.up_break && o.up_break.days_ago <= days ? 'upbreak' : 'pullback')

  const pass = (o: NewOpp, sp: Spec = spec, ignore: 'cap' | 'sector' | '' = '', early = false) => { // early: leave out the news and results tests (those load afterwards)
    const d = derive(sp)
    if (sp.tab !== 'rev' && upOnly && !o.uptrend) return false
    const a = o[`sma${avg}` as 'sma50' | 'sma100' | 'sma200']
    if (trend !== 'any' && d.setup !== 'downbreak') { // a stock breaking out of a downtrend is still below its averages, so the trend test is skipped
      if (a === null || (trend === 'up' ? o.price <= a : o.price >= a)) return false
    }
    const closeTo = (lv: ReturnType<typeof swingOf>) => !!lv && (!near || (lv.gap_pct >= -1 && lv.gap_pct <= near))
    if (d.setup === 'pullback') {
      if (!closeTo(swingOf(o, d.level))) return false
      if (sp.tab === 'pull' && fromHh && !o.higher_high) return false
    } else if (d.setup === 'upbreak') {
      if (!o.up_break || o.up_break.days_ago > days) return false
    } else if (d.setup === 'downbreak') {
      if (!o.down_break || o.down_break.days_ago > days) return false
    } else if (d.setup === 'retest') {
      if (!o.retest) return false
    } else {
      if (!(closeTo(o.higher_low) || (o.up_break && o.up_break.days_ago <= days) || o.retest) || o.score < minScore) return false
    }
    if (volOn && heavy(o, days, side).ratio < volMin) return false
    if (!inZone(o.rsi, rsiZone) || (rsiRise && !(o.rsi > o.rsi_prev))) return false
    if (macdMode === 'above' && !(o.macd > o.macd_signal)) return false
    if (macdMode === 'turn' && !(o.macd > o.macd_signal || o.macd_hist > o.macd_hist_prev)) return false
    if (macdMode === 'below' && !(o.macd < o.macd_signal)) return false
    if (chMax && !(o.channel && o.channel.pos <= chMax)) return false
    if (hideExt && (sp.tab === 'break' || sp.tab === 'best') && o.channel && o.channel.pos > 90) return false
    if (rrMin && !(o.rr && o.rr >= rrMin)) return false
    if (delMin && !(o.delivery && o.delivery.latest >= delMin)) return false
    if (!early) {
      if (newsOn && !newsConfirms(news[o.symbol], newsDays)) return false
      const r = results[o.symbol]
      if (resOn && r && r.days <= resDays) return false
    }
    if (ignore !== 'cap' && cap !== 'All' && o.cap_class !== cap) return false
    if (ignore !== 'sector' && sector !== 'All' && o.sector !== sector) return false
    return true
  }
  const all = rows ?? []
  const sectors = useMemo(() => Array.from(new Set(all.map((o) => o.sector))).sort(), [all])
  const gapOf = (o: NewOpp) => {
    const k = kindOf(o)
    return k === 'pullback' ? swingOf(o, setup === 'best' ? 'hl' : level)?.gap_pct : k === 'retest' ? Math.abs(o.retest?.gap_pct ?? 99) : (k === 'upbreak' ? o.up_break : o.down_break)?.days_ago
  }
  const rank = (arr: NewOpp[]) => [...arr].sort((a, b) => {
    const v = (o: NewOpp) => sort.key === 'stock' ? short(o.symbol) : sort.key === 'day' ? o.change_pct : sort.key === 'gap' ? gapOf(o) ?? 99
      : sort.key === 'vol' ? heavy(o, days, volOn ? side : 'both').ratio : sort.key === 'score' ? o.score : sort.key === 'rr' ? o.rr ?? -1 : sort.key === 'chan' ? o.channel?.pos ?? 999 : o.rsi
    const x = v(a), y = v(b)
    return (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)) * sort.dir
  })
  const list = rank(all.filter((o) => pass(o)))
  const counts: Record<Tab, number> = { pull: 0, break: 0, rev: 0, best: 0 }
  for (const t of ['pull', 'break', 'rev', 'best'] as Tab[]) counts[t] = all.filter((o) => pass(o, { tab: t, brk, rev }, '', true)).length
  // news and results dates are fetched for the stocks that pass every other filter (60 at most), so only those few lookups are made
  const toCheck = rank(all.filter((o) => pass(o, spec, '', true))).slice(0, 60).map((o) => o.symbol)
  const missing = toCheck.filter((s) => !news[s])
  const missingKey = missing.join(',')
  useEffect(() => {
    if (!missingKey) return
    let off = false
    setNewsBusy(true)
    api.newOppNews(missingKey.split(',')).then((r) => { if (!off) setNews((cur) => ({ ...cur, ...r })) }).catch(() => {}).finally(() => { if (!off) setNewsBusy(false) })
    return () => { off = true }
  }, [missingKey])
  const missingRes = toCheck.filter((s) => !(s in results)).join(',')
  useEffect(() => {
    if (!missingRes) return
    let off = false
    api.newOppResults(missingRes.split(',')).then((r) => { if (!off) setResults((cur) => ({ ...cur, ...r })) }).catch(() => {})
    return () => { off = true }
  }, [missingRes])
  const sortBy = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : key === 'stock' || key === 'gap' || key === 'chan' ? 1 : -1 }))
  const th = (key: SortKey, label: string, title?: string) => (
    <th aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`thsort ${sort.key === key ? 'on' : ''}`} onClick={() => sortBy(key)} title={title ?? `Sort by ${label}`}>{label}<span aria-hidden="true">{sort.key === key ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span></button>
    </th>
  )

  async function add(o: NewOpp) {
    setBusy(o.symbol); setRowErr((e) => ({ ...e, [o.symbol]: '' }))
    try {
      await api.add(o.symbol, listId)
      setRows((cur) => cur && cur.map((x) => (x.symbol === o.symbol ? { ...x, in_watchlist: true } : x)))
      await onAdded()
    } catch (ex) { setRowErr((e) => ({ ...e, [o.symbol]: (ex as Error).message })) } finally { setBusy('') }
  }
  const newsCell = (n: NewsInfo | undefined, nd: number, loading: boolean) => {
    if (!n) return <span className="muted">{loading ? 'checking…' : '–'}</span>
    const recent = n.headlines.filter((h) => Date.now() - new Date(h.published).getTime() <= nd * DAY_MS)
    const top = recent.find((h) => h.sentiment > 0 && h.tags.length) ?? recent[0]
    if (!top) return <span className="muted">no news in {nd} days</span>
    const tags = Array.from(new Set(recent.filter((h) => h.sentiment > 0).flatMap((h) => h.tags)))
    return (
      <>
        <span className={`nobadge ${n.label}`} title={`Overall tone ${n.score} from ${n.count} headlines in 14 days`}>{n.label}</span>
        {tags.map((t) => <span key={t} className="notag">{t}</span>)}
        <a className="nohead2" href={top.link} target="_blank" rel="noopener noreferrer" title={top.title}>{top.title}</a>
        <div className="muted nm">{top.source} · {ago(top.published)}</div>
      </>
    )
  }
  const addLabel = `+ Add to ${listName ?? 'watchlist'}`
  const shown = all.find((o) => o.symbol === viewing)
  const levelHead = tab === 'pull' ? 'Higher low' : tab === 'break' ? (brk === 'hh' ? 'Breakout' : 'Retest') : tab === 'rev' ? (rev === 'down' ? 'Breakout' : LEVEL_NAME[rev]) : 'Setup'

  /** The setup column: the level, how far the price is from it and how long ago it formed or was broken. */
  const levelCell = (o: NewOpp) => {
    const k = kindOf(o)
    if (k === 'pullback') {
      const lv = swingOf(o, setup === 'best' ? 'hl' : level)
      if (!lv) return <span className="muted">–</span>
      return (
        <>
          {setup === 'best' && <span className="notag">Pullback</span>}
          <div><b>{fmt(lv.price)}</b></div>
          <div className="muted nm">{lv.gap_pct.toFixed(1)}% {(setup === 'best' ? 'hl' : level) === 'lh' ? 'below' : 'above'} · {lv.days_ago} days ago</div>
          {(setup === 'best' || level === 'hl') && o.higher_high && <div className="muted nm" title="The higher high it came down from">from HH {fmt(o.higher_high.price)} (−{o.higher_high.fall_pct}%)</div>}
        </>
      )
    }
    if (k === 'retest') {
      const r = o.retest
      if (!r) return <span className="muted">–</span>
      return (
        <>
          {setup === 'best' && <span className="notag">Retest</span>}
          <div><b>{fmt(r.level)}</b></div>
          <div className="muted nm">HH broken {daysAgo(r.broke_days_ago)}, ran +{r.ran_pct}%</div>
          <div className="muted nm">now {Math.abs(r.gap_pct).toFixed(1)}% {r.gap_pct >= 0 ? 'above' : 'under'} it</div>
        </>
      )
    }
    const b = k === 'upbreak' ? o.up_break : o.down_break
    if (!b) return <span className="muted">–</span>
    return (
      <>
        {setup === 'best' && <span className="notag">Breakout</span>}
        <div><b>{fmt(b.level)}</b></div>
        <div className="muted nm">{k === 'upbreak' ? '20-day high' : 'last lower high'} broken {b.days_ago === 0 ? 'today' : daysAgo(b.days_ago)}</div>
        <div className="muted nm">now {b.pct_above.toFixed(1)}% above</div>
      </>
    )
  }

  // the filters live in the left panel (where the watchlist normally is), handed to us by the app
  const upTab = tab !== 'rev'
  const swingTab = setup === 'pullback' || setup === 'best'
  const filters = (
    <>
      <div className="panelhead"><b>Filters</b><span className="muted nocount">{rows ? <><b>{list.length}</b> of {all.length} match</> : 'scanning…'}</span></div>
      <div className="nofilters">
        {/* 1. trend */}
        {upTab && (
          <div className="nocard wide">
            <Switch on={upOnly} onChange={() => { setUpOnly(!upOnly); save('ls-no-uponly', upOnly ? 0 : 1) }} title="An uptrend needs a rising channel (a line through the last six months of closes that slopes up) and the last swings to be a higher high and a higher low. Switch off to see every stock.">
              <b>Uptrend only</b><span className="muted">rising channel, HH then HL</span>
            </Switch>
          </div>
        )}
        <div className={`nocard ${setup === 'downbreak' ? 'off' : ''}`} title="The trend test against a moving average: 50 reacts fastest, 100 is the medium-term line, 200 the long-term trend. Not used for Downtrend breakout, where the stock is still below its averages.">
          <div className="nohead"><b>Trend</b><span className="muted">price is</span></div>
          <Chips value={trend} onChange={(v) => { setTrend(v); save('ls-no-trend', v) }} options={[['up', 'Above'], ['down', 'Below'], ['any', 'Any']]} />
          <div className="nohead"><span className="muted">the</span></div>
          <Chips value={avg} onChange={(v) => { setAvg(v); save('ls-no-avg', v) }} options={[[50, '50-day'], [100, '100-day'], [200, '200-day']]} />
        </div>
        {/* 2. the setup of this tab */}
        {tab === 'pull' && (
          <div className="nocard wide" title="A higher low (HL) is a dip that held above the previous low: buyers stepped in sooner than before. In an uptrend it is the usual best place to buy.">
            <Switch on={fromHh} onChange={() => { setFromHh(!fromHh); save('ls-no-hh', fromHh ? 0 : 1) }} title="The last swing high before the higher low was itself a higher high (HH): the stock is pulling back inside an uptrend, not breaking down.">
              <b>Coming down from a higher high</b><span className="muted">HH → HL</span>
            </Switch>
          </div>
        )}
        {tab === 'break' && (
          <div className="nocard" title="Breakout: a close above the highest high of the last 20 days. Retest: a higher high that price broke and ran 3% or more past, and has now come back to. Breaking out is the chase; the retest of the broken level is usually the safer entry, with the stop just under it.">
            <div className="nohead"><b>Show</b></div>
            <Chips value={brk} onChange={(v) => { setBrk(v); save('ls-no-brk', v) }} options={[['retest', 'Retest of broken HH'], ['hh', 'Breakout above HH']]} />
          </div>
        )}
        {tab === 'rev' && (
          <div className="nocard" title="Lower low (LL): a fresh low under the previous low, where a falling stock may bottom. Lower high (LH): the falling ceiling the price is pressing against. Downtrend breakout: a falling stock that has closed above its last lower high. Wait for a higher low above the low before buying.">
            <div className="nohead"><b>Watch for</b></div>
            <Chips value={rev} onChange={(v) => { setRev(v); save('ls-no-rev', v) }} options={[['ll', 'Lower low'], ['lh', 'Lower high'], ['down', 'Downtrend breakout']]} />
          </div>
        )}
        {tab === 'best' && (
          <div className="nocard" title="The score adds up: uptrend 20, place in the channel 15, volume quality 30, RSI 10, MACD 10, reward against risk 10, delivery % 5. Only stocks showing a pullback to a higher low, a breakout or a retest are scored.">
            <div className="nohead"><b>Score at least</b></div>
            <Chips value={minScore} onChange={(v) => { setMinScore(v); save('ls-no-minscore', v) }} options={[[0, 'Any'], [40, '40'], [50, '50'], [60, '60'], [70, '70']]} />
          </div>
        )}
        {/* 3. volume */}
        <div className="nocard wide">
          <Switch on={volOn} onChange={() => { setVolOn(!volOn); save('ls-no-volon', volOn ? 0 : 1) }} title="Heavy volume: a day that traded far more than its 20-day average. Green days are buying, red days are selling. Big spikes are what institutions leave behind when they buy.">
            <b>Volume</b><span className="muted">heavy, against its 20-day average</span>
          </Switch>
          {volOn && (
            <div className="novol">
              <Chips value={side} onChange={(v) => { setSide(v); save('ls-no-side', v) }} options={[['buy', '🟢 Buy side'], ['sell', '🔴 Sell side'], ['both', 'Both']]} />
              <span className="muted">at least</span><Chips value={volMin} onChange={(v) => { setVolMin(v); save('ls-no-volmin', v) }} options={[[1.5, '1.5×'], [2, '2×'], [2.5, '2.5×'], [3, '3×']]} />
            </div>
          )}
        </div>
        {/* 4. RSI and MACD */}
        <div className="nocard wide" title="RSI shows how stretched the price is (below 30 oversold, above 70 overbought). MACD shows momentum: above its signal line is bullish, and 'turning up' also counts a rising histogram.">
          <div className="nohead"><b>RSI</b><span className="muted">level</span></div>
          <Chips value={rsiZone} onChange={(v) => { setRsiZone(v); save('ls-no-rsi', v) }} options={RSI_ZONES} />
          <Switch on={rsiRise} onChange={() => { setRsiRise(!rsiRise); save('ls-no-rsirise', rsiRise ? 0 : 1) }} title="RSI is higher than it was 3 days ago.">
            <b>Rising</b><span className="muted">higher than 3 days ago</span>
          </Switch>
          <div className="nohead"><b>MACD</b></div>
          <Chips value={macdMode} onChange={(v) => { setMacdMode(v); save('ls-no-macd', v) }} options={[['any', 'Any'], ['above', 'Above signal'], ['turn', 'Turning up'], ['below', 'Below signal']]} />
        </div>
        {/* 5. days */}
        <div className="nocard" title="How far back to look for heavy volume and, with the breakout setups, for the breakout.">
          <div className="nohead"><b>Days</b><span className="muted">look back</span></div>
          <Chips value={days} onChange={(v) => { setDays(v); save('ls-no-days', v) }} options={[[5, '5 days'], [10, '10 days'], [20, '20 days']]} />
        </div>
        {/* 6. percentage */}
        <div className={`nocard ${swingTab ? '' : 'off'}`} title="How close the price must be to the swing level (below a lower high, above a lower low or higher low). Used for pullbacks.">
          <div className="nohead"><b>Within</b><span className="muted">of the swing level</span></div>
          <Chips value={near} onChange={(v) => { setNear(v); save('ls-no-near', v) }} options={[[1, '1%'], [2, '2%'], [3, '3%'], [5, '5%'], [8, '8%'], [10, '10%'], [0, 'Any']]} />
        </div>
        {/* the rest */}
        <div className="nomore">More</div>
        {upTab && (
          <div className="nocard" title="Where the price sits between the lower line (0%) and the upper line (100%) of its six-month channel. Buying near the lower line leaves the most room to rise before the upper line.">
            <div className="nohead"><b>Place in channel</b><span className="muted">at most</span></div>
            <Chips value={chMax} onChange={(v) => { setChMax(v); save('ls-no-chmax', v) }} options={[[0, 'Any'], [25, 'Bottom 25%'], [45, 'Bottom 45%'], [70, 'Under 70%']]} />
          </div>
        )}
        {(tab === 'break' || tab === 'best') && (
          <div className="nocard wide">
            <Switch on={hideExt} onChange={() => { setHideExt(!hideExt); save('ls-no-hideext', hideExt ? 0 : 1) }} title="Leave out stocks already above 90% of their channel: chasing them has the least room left and the most risk.">
              <b>Hide extended</b><span className="muted">top 10% of the channel</span>
            </Switch>
          </div>
        )}
        <div className="nocard" title="Reward against risk: how far to the target (the upper channel line or the last swing high) against how far to the stop (just under the last swing low or the broken level). 2:1 means you stand to make twice what you risk.">
          <div className="nohead"><b>Reward : risk</b><span className="muted">at least</span></div>
          <Chips value={rrMin} onChange={(v) => { setRrMin(v); save('ls-no-rrmin', v) }} options={[[0, 'Any'], [1.5, '1.5:1'], [2, '2:1'], [3, '3:1']]} />
        </div>
        <div className="nocard" title="NSE's delivery %: the share of the day's traded shares that were actually taken home. A heavy-volume day with high delivery is investors buying; with low delivery it is mostly day traders.">
          <div className="nohead"><b>Delivery %</b><span className="muted">last day, at least</span></div>
          <Chips value={delMin} onChange={(v) => { setDelMin(v); save('ls-no-delmin', v) }} options={[[0, 'Any'], [40, '40%'], [50, '50%'], [60, '60%']]} />
        </div>
        <div className="nocard wide">
          <Switch on={newsOn} onChange={() => { setNewsOn(!newsOn); save('ls-no-news', newsOn ? 0 : 1) }} title="Keep only stocks with a positive headline about results, new orders, an upgrade, a dividend or an expansion, and no clearly bad headline. News tone is a simple word count, so read the headlines before you act.">
            <b>Positive news confirms</b><span className="muted">results, orders, upgrades…</span>
          </Switch>
          {newsOn && (
            <div className="novol"><span className="muted">published in the last</span>
              <Chips value={newsDays} onChange={(v) => { setNewsDays(v); save('ls-no-newsdays', v) }} options={[[3, '3 days'], [7, '7 days'], [14, '14 days']]} /></div>
          )}
        </div>
        <div className="nocard wide">
          <Switch on={resOn} onChange={() => { setResOn(!resOn); save('ls-no-resskip', resOn ? 0 : 1) }} title="Leave out stocks that report results soon. Buying just before results is a coin flip: the number matters more than the chart.">
            <b>Skip results soon</b><span className="muted">avoid the coin flip</span>
          </Switch>
          {resOn && (
            <div className="novol"><span className="muted">reporting within</span>
              <Chips value={resDays} onChange={(v) => { setResDays(v); save('ls-no-resdays', v) }} options={[[7, '7 days'], [14, '14 days']]} /></div>
          )}
        </div>
        <button className="noreset" onClick={reset} title="Back to the starting filters">Reset filters</button>
      </div>

      {rows && (
        <div className="idsectors">
          <span className="muted">Market cap</span>
          {['All', ...CAPS].map((c) => {
            const k = all.filter((o) => pass(o, spec, 'cap') && (c === 'All' || o.cap_class === c)).length
            return <button key={c} className={cap === c ? 'on' : ''} onClick={() => setCap(c)} disabled={c !== 'All' && !k && cap !== c}>{c} ({k})</button>
          })}
        </div>
      )}
      {rows && (
        <div className="idsectors">
          <span className="muted">Sector</span>
          {['All', ...sectors].map((s) => {
            const k = all.filter((o) => pass(o, spec, 'sector') && (s === 'All' || o.sector === s)).length
            return <button key={s} className={sector === s ? 'on' : ''} onClick={() => setSector(s)} disabled={s !== 'All' && !k && sector !== s}>{s} ({k})</button>
          })}
        </div>
      )}
    </>
  )

  return (
    <div className="page newopp">
      <h2>New opportunity</h2>
      <div className="notabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => changeTab(k)}>
            {label}{rows && <span className="notabcount">{counts[k]}</span>}
          </button>
        ))}
      </div>
      <div className="muted notabnote">{TABS.find(([k]) => k === tab)![2]} Use the filters in the left panel, from the top down. The number on each tab counts the matches before news and results are checked.</div>

      {filterHost && createPortal(<div className="nofilterbody">{filters}</div>, filterHost)}

      {err && <div className="banner">{err}</div>}
      {!rows && !err && <div className="muted pad">Scanning the Nifty 200… the first scan takes about 20 seconds (a minute if market caps are not cached yet).</div>}
      {rows && <div className="muted nocount"><b>{list.length}</b> of {all.length} stocks match</div>}
      {rows && list.length === 0 && <div className="muted pad">Nothing matches all the filters. Try a wider distance, a lower score, or switch some confirmations off.</div>}

      {list.length > 0 && (
        <table className="grid rank noptable">
          <thead><tr>{th('stock', 'Stock')}{th('day', 'Price')}<th title="Which averages the price is above">Trend</th>{th('gap', levelHead)}
            {th('chan', 'Channel', 'Where the price sits in its six-month channel: 0% on the lower line, 100% on the upper line')}
            {th('vol', 'Volume')}{th('rsi', 'RSI / MACD')}{th('rr', 'Risk : reward')}{th('score', 'Score', 'How many things line up for a buy, 0 to 100')}
            <th title="Recent headlines (tone and what they are about)">News</th><th /></tr></thead>
          <tbody>
            {list.map((o) => {
              const hv = heavy(o, days, volOn ? side : 'both')
              const up = o.change_pct >= 0
              const res = results[o.symbol]
              const risk = o.stop ? ((o.price - o.stop) / o.price) * 100 : null
              const gain = o.target ? ((o.target - o.price) / o.price) * 100 : null
              const q = o.vol_q.buy
              return (
                <tr key={o.symbol} onClick={() => setViewing(o.symbol)} title="View the chart">
                  <td className="pfname"><StockLogo symbol={o.symbol} /><b>{short(o.symbol)}</b>
                    <div className="muted nm">{o.name}</div>
                    <span className="idsec">{o.sector}</span> <span className="idsec" title="Market capitalisation">{o.cap_class}</span>
                    {res && res.days <= 14 && <div className="noresult" title={`Results on ${res.date}. Buying just before results is a coin flip.`}>📅 Results in {res.days} day{res.days === 1 ? '' : 's'}</div>}</td>
                  <td><b>{fmt(o.price)}</b><div className={`nm ${up ? 'up' : 'down'}`}>{up ? '+' : ''}{o.change_pct.toFixed(2)}%</div></td>
                  <td className="notrend">{AVGS.map((a) => { const v = o[`sma${a}` as 'sma50' | 'sma100' | 'sma200']; return <span key={a} className={v === null ? 'muted' : o.price > v ? 'up' : 'down'} title={v === null ? `Not enough history for the ${a}-day average` : `${a}-day average ${fmt(v)}`}>{a}{v === null ? ' –' : o.price > v ? ' ✓' : ' ✗'}</span> })}
                    {o.uptrend && <div className="up nm" title="Rising channel, last swings a higher high and a higher low">▲ uptrend</div>}</td>
                  <td>{levelCell(o)}</td>
                  <td>{o.channel ? <>
                    <div className="chbar" title={`${o.channel.pos}% of the way up its channel (${fmt(o.channel.lower)} to ${fmt(o.channel.upper)}); the channel moves ${o.channel.slope_pct}% every 20 days`}><span style={{ left: `${Math.max(0, Math.min(100, o.channel.pos))}%` }} /></div>
                    <div className="nm"><b>{o.channel.pos}%</b> <span className="muted">{o.channel.slope_pct >= 0 ? '+' : ''}{o.channel.slope_pct}%/20d</span></div>
                    {o.sell.length > 0 && <div className={`sellchip ${o.sell.some((t) => t.level === 'danger') ? 'danger' : 'warn'}`} title={o.sell.map((t) => t.text).join('\n')}>⚠ {o.sell.map((t) => SELL_SHORT[t.key] ?? t.key).join(', ')}</div>}
                  </> : <span className="muted">–</span>}</td>
                  <td>{hv.ratio ? <><b className={hv.up ? 'up' : 'down'}>{hv.ratio.toFixed(1)}×</b><div className="muted nm">{hv.ago === 0 ? 'today' : daysAgo(hv.ago)} · {hv.up ? 'buying' : 'selling'}</div></> : <span className="muted">–</span>}
                    {q && q.ratio >= 1.5 && q.close_pos >= 0.5 && q.at_low && <div className="up nm" title="A green volume spike that closed in the upper half of its range, at the swing low">✓ strong, at the low</div>}
                    {o.delivery && <div className={`nm ${o.delivery.latest >= 50 ? 'up' : 'muted'}`} title={`${o.delivery.avg}% average over ${o.delivery.days} days`}>delivery {o.delivery.latest}%</div>}</td>
                  <td>{o.rsi.toFixed(0)} <span className={o.rsi > o.rsi_prev ? 'up' : 'down'}>{o.rsi > o.rsi_prev ? '↑' : '↓'}</span>
                    <div className={`nm ${o.macd > o.macd_signal ? 'up' : o.macd_hist > o.macd_hist_prev ? '' : 'down'}`}>MACD {o.macd > o.macd_signal ? 'above signal' : o.macd_hist > o.macd_hist_prev ? 'rising' : 'falling'}</div></td>
                  <td>{o.stop && risk !== null ? <>
                    {o.rr !== null && <b className={o.rr >= 2 ? 'up' : o.rr < 1.2 ? 'down' : ''}>{o.rr >= 10 ? '10+' : o.rr}:1</b>}
                    <div className="muted nm" title="A common stop-loss: just under the nearest support. A close below it means the idea has failed.">stop {fmt(o.stop)} (−{risk.toFixed(1)}%)</div>
                    {o.target && gain !== null && <div className="muted nm" title="The upper channel line or the last swing high">target {fmt(o.target)} (+{gain.toFixed(1)}%)</div>}
                  </> : <span className="muted">–</span>}</td>
                  <td><span className={`scorepill ${o.score >= 65 ? 'high' : o.score >= 45 ? 'mid' : 'low'}`} title="How many things line up for a buy, 0 to 100">{o.score}</span></td>
                  <td className="nonews" onClick={(e) => e.stopPropagation()}>{newsCell(news[o.symbol], newsDays, newsBusy)}</td>
                  <td className="idactions" onClick={(e) => e.stopPropagation()}>
                    <button className="idbtn buy" title="See the buy checklist first, then record the buy" onClick={() => onBuy(o.symbol, o.price)}>Buy…</button>{' '}
                    <button className="idview" onClick={() => setViewing(o.symbol)}>View chart</button>
                    <div>{o.in_watchlist
                      ? <button className="idbtn open" onClick={() => onOpen(o.symbol)}>✓ In watchlist · Chart</button>
                      : <button className="idbtn" disabled={busy === o.symbol} onClick={() => add(o)}>{busy === o.symbol ? 'Adding…' : addLabel}</button>}</div>
                    {rowErr[o.symbol] && <div className="down nm">{rowErr[o.symbol]}</div>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {shown && (
        <ChartPopup symbol={shown.symbol} startClean theme={theme} marketOpen={marketOpen} cache={cache} onClose={() => setViewing('')}
          levels={shown.stop && shown.target ? { entry: shown.price, stop: shown.stop, target: shown.target } : null}
          header={<span className="muted">{shown.rr ? `stop ${fmt(shown.stop ?? undefined)} · target ${fmt(shown.target ?? undefined)} · ${shown.rr}:1` : ''}</span>}
          actions={<>
            <button className="idbtn buy" onClick={() => { setViewing(''); onBuy(shown.symbol, shown.price) }}>Buy…</button>
            {shown.in_watchlist
              ? <button className="idbtn open" onClick={() => onOpen(shown.symbol)}>Open full chart</button>
              : <button className="idbtn" disabled={busy === shown.symbol} onClick={() => add(shown)}>{busy === shown.symbol ? 'Adding…' : addLabel}</button>}
          </>} />
      )}
      <div className="muted foot2">A screen, not advice. Prices come from daily candles; news tone is a simple word count and delivery % comes from NSE's daily file, so read the headlines and open the chart and Overview before you invest. Stops and targets are starting points, not guarantees.</div>
    </div>
  )
}
