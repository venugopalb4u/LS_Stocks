import { useBackClose, usePageHistory } from './backNav'
import Brand from './Brand'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import StockLogo from './StockLogo'
import { api, type Analysis, type Candles, type OppRow, type Quote, type StockHit, type WatchItem, type WatchList } from './api'
import AlertsPage from './AlertsPage'
import PriceAlertButton from './PriceAlertButton'
import AnalyseButton from './AnalyseButton'
import CompanyButton from './CompanyButton'
import ChartPopup from './ChartPopup'
import { useStructures } from './useStructures'
import { CALL_SHORT, callClass } from './structure'
import Badge from './Badge'
import BacktestPage from './BacktestPage'
import BrokerMenu from './BrokerMenu'
import HelpPage from './HelpPage'
import NewOpportunityPage from './NewOpportunityPage'
import BuyCheck from './BuyCheck'
import HomePage from './HomePage'
import ComparePopup from './ComparePopup'
import Icon from './Icon'
import StockWheel from './StockWheel'
import OptionChainPopup from './OptionChainPopup'
import OiAnalysis from './OiAnalysis'
import IdeasPage from './IdeasPage'
import IpoPage from './IpoPage'
import ResultsPage from './ResultsPage'
import PortfolioPage, { type BuyPrefill } from './PortfolioPage'
import WatchTabs from './WatchTabs'
import SplitDivider from './SplitDivider'
import WatchResizer from './WatchResizer'
import { Opportunities, Sectors } from './Opportunities'
import SettingsPage from './SettingsPage'
import RatingsPage from './RatingsPage'
import SignalPanel from './SignalPanel'
import ChartPane from './ChartPane'
import { useAlerts } from './useAlerts'
import { useTheme } from './theme'
import { access, getProfile, mine, token } from './auth'
import LessonPanel from './LessonPanel'
import UsersPage from './UsersPage'
import UserMenu from './UserMenu'
import { useQuotes } from './useQuotes'
import LangSelect from './LangSelect'
import { cls, exchangeOf, fmt, hasCompany, offNse, short } from './util'
import './App.css'

type View = 'home' | 'spikes' | 'ratings' | 'chart' | 'portfolio' | 'ideas' | 'opps' | 'sectors' | 'alerts' | 'backtest' | 'settings' | 'help' | 'newopp' | 'ipo' | 'results' | 'users'
type Tab = 'chart' | 'overview'
type WfSort = 'default' | 'az' | 'za' | 'price_lo' | 'price_hi' | 'pct_hi' | 'pct_lo' | 'val_hi' | 'val_lo'
const WF_SORTS: [WfSort, string][] = [['default', 'My order'], ['az', 'A → Z'], ['za', 'Z → A'], ['price_lo', 'Price: low to high'], ['price_hi', 'Price: high to low'], ['pct_hi', '% change: gainers first'], ['pct_lo', '% change: losers first'], ['val_hi', 'Change ₹: highest first'], ['val_lo', 'Change ₹: lowest first']]
const WF_SIGS: [string, string][] = [['BUY', 'Buy'], ['SELL', 'Sell'], ['WATCH', 'Watch'], ['ACCUMULATE', 'Accumulate']]
const WF_STRUCT: [string, string][] = [['BUY_PULLBACK', 'Buy dip'], ['BOUNCE', 'Bounce'], ['HOLD', 'Hold'], ['WAIT', 'Wait'], ['AVOID', 'Avoid'], ['SELL', 'Sell']]


/** Price with the ▲/▼ marker used across the watchlist and top bar. */
function Price({ q, big }: { q?: Quote; big?: boolean }) {
  if (!q || q.price === undefined) return <span className="muted">…</span>
  const up = (q.change ?? 0) >= 0
  return (
    <span className={`price ${cls(q.change)} ${big ? 'big' : ''}`}>
      <span className="pv">{fmt(q.price)} <i className="tri">{up ? '▲' : '▼'}</i></span>
      <small>{up ? '+' : ''}{fmt(q.change)} ({up ? '+' : ''}{q.change_pct?.toFixed(2)}%)</small>
    </span>
  )
}

function IndexTicker({ name, q }: { name: string; q?: Quote }) {
  const up = (q?.change ?? 0) >= 0
  return (
    <div className="ticker">
      <div className="tname">{name}</div>
      {q?.price !== undefined ? (
        <div className={cls(q.change)}>
          <b>{fmt(q.price)}</b> <i className="tri">{up ? '▲' : '▼'}</i>
          <small> {up ? '+' : ''}{fmt(q.change)} ({up ? '+' : ''}{q.change_pct?.toFixed(2)}%)</small>
        </div>
      ) : <div className="muted">…</div>}
    </div>
  )
}

export default function App() {
  const { quotes, marketOpen, connected, liveFeed, usOpen } = useQuotes()
  const alerts = useAlerts()
  const { theme, toggle: toggleTheme } = useTheme()
  const [brokerMsg, setBrokerMsg] = useState<{ ok?: string; error?: string }>({})
  const [mkt, setMkt] = useState<'in' | 'us'>('in') // which market's watchlists are on screen: Indian stocks (the default) or the US stocks page
  const [items, setItems] = useState<WatchItem[]>([])
  const [selected, setSelected] = useState('')
  const lastSel = useRef({ in: '', us: '' }) // the stock last open on each page
  const [lists, setLists] = useState<WatchList[]>([])
  const [buyFor, setBuyFor] = useState<BuyPrefill | null>(null) // stock to prefill on the Portfolio page
  const [checkFor, setCheckFor] = useState<BuyPrefill | null>(null) // stock whose pre-buy checklist is open
  // on a phone (a narrow screen) the right-hand rail becomes a bottom bar the thumb can reach, with the rest behind "More"
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches)
  useEffect(() => {
    const m = window.matchMedia('(max-width: 760px)')
    const on = () => setMobile(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  const [moreOpen, setMoreOpen] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false) // admins get the Users page
  useEffect(() => { if (token.get()) getProfile().then((p) => setIsAdmin(p?.role === 'admin')) }, [])
  const [mFilters, setMFilters] = useState(false) // New opportunity filters as a sheet (phone)
  const [ideasFilters, setIdeasFilters] = useState(false) // a filter window (Trade ideas or Sectors) is open: the watchlist folds to the left to give the list room
  const [cmpMode, setCmpMode] = useState(false) // watchlist checkboxes are on: pick 2 or 3 stocks to compare
  const [cmpSel, setCmpSel] = useState<string[]>([])
  const [cmpOpen, setCmpOpen] = useState(false) // the comparison window is open (it shows the ticked stocks and stays open while you tick others)
  const toggleCmp = (s: string) => setCmpSel((c) => (c.includes(s) ? c.filter((x) => x !== s) : c.length < 3 ? [...c, s] : c))
  const stopCmp = () => { setCmpMode(false); setCmpSel([]); setCmpOpen(false) }
  const listKey = mkt === 'us' ? 'ls-list-us' : 'ls-list'
  const [listId, setListIdState] = useState(() => Number(localStorage.getItem(mine('ls-list'))) || 0)
  const setListId = (id: number) => { localStorage.setItem(mine(listKey), String(id)); setListIdState(id) }
  const activeList = lists.find((l) => l.id === listId) ?? lists[0]
  const [search, setSearch] = useState('')
  const [addErr, setAddErr] = useState('')
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState<View>('home')
  const [filterHost, setFilterHost] = useState<HTMLElement | null>(null) // left panel that holds the New opportunity filters
  const [helpTopic, setHelpTopic] = useState('') // section of the guide to open
  const openHelp = (topic = '') => { setHelpTopic(topic); setView('help') }
  const [tab, setTab] = useState<Tab>('chart')
  const [showWatch, setShowWatch] = useState(() => !window.matchMedia('(max-width: 760px)').matches)
  const [sigs, setSigs] = useState<Record<string, OppRow>>({})
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [anErr, setAnErr] = useState('')
  // ▴/▾ hides the price and signal band above the chart to give the chart more room
  const [headOpen, setHeadOpen] = useState(() => localStorage.getItem('ls-head-open') !== '0' && !window.matchMedia('(max-width: 760px)').matches)
  const toggleHead = () => setHeadOpen((o) => { localStorage.setItem('ls-head-open', o ? '0' : '1'); return !o })
  // floating option chain over the chart: on by default, and the on/off switch is remembered
  const [showOi, setShowOiState] = useState(() => localStorage.getItem('ls-oi-on') === '1') // OI analysis under the chart
  const setShowOi = (v: boolean) => { localStorage.setItem('ls-oi-on', v ? '1' : '0'); setShowOiState(v) }
  const [chainPop, setChainPopState] = useState(() => localStorage.getItem('ls-chain-on') ? localStorage.getItem('ls-chain-on') !== '0' : window.innerWidth > 760)
  const setChainPop = (v: boolean) => { localStorage.setItem('ls-chain-on', v ? '1' : '0'); setChainPopState(v) }
  // the floating option chain would cover one of the two charts: put it away while split, without changing the saved choice
  const toggleSplit = () => {
    const on = !split
    const saved = localStorage.getItem('ls-chain-on')
    setSplit(on)
    setChainPopState(on ? false : saved ? saved !== '0' : window.innerWidth > 760)
  }
  // Quick view: only the chart with its RSI / MACD panels; watchlist, side menu, drawing tools and extras are hidden (Esc leaves it)
  const [focus, setFocus] = useState(false)
  useEffect(() => {
    if (!focus) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocus(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [focus])
  const [split, setSplit] = useState(false) // two charts side by side, each with its own timeframe
  const [err, setErr] = useState('')
  // the phone's Back button: closes a sheet, otherwise goes to the page you came from (see backNav.ts)
  useBackClose(moreOpen, () => setMoreOpen(false))
  useBackClose(mFilters, () => setMFilters(false))
  const navSnap = useMemo(() => ({ view, tab, mkt, showWatch, selected }), [view, tab, mkt, showWatch, selected])
  usePageHistory(`${view}|${tab}|${mkt}|${mobile ? showWatch : ''}`, navSnap, (s) => { setView(s.view); setTab(s.tab); setMkt(s.mkt); if (mobile) setShowWatch(s.showWatch); if (s.selected) setSelected(s.selected) })

  useEffect(() => {
    const p = new URLSearchParams(location.search)
    if (p.get('broker_connected') || p.get('broker_error')) {
      setBrokerMsg(p.get('broker_connected') ? { ok: p.get('mine') ? 'Your Upstox account is connected: the app now uses your own login for prices, charts and your broker holdings.' : 'Broker connected: prices are now real-time.' } : { error: p.get('broker_error') ?? '' })
      setView('settings')
      history.replaceState(null, '', location.pathname)
    }
  }, [])

  const reload = useCallback(async () => {
    const [list, ls] = await Promise.all([api.watchlist(mkt), api.lists(mkt)])
    setItems(list)
    setLists(ls)
    setSelected((cur) => (cur && list.some((i) => i.symbol === cur) ? cur : list[0]?.symbol ?? ''))
  }, [mkt])
  // switching page: the other market's lists replace these, and the stock last open there comes back
  const firstLoad = useRef(true)
  useEffect(() => {
    if (firstLoad.current) firstLoad.current = false
    else {
      setItems([]); setLists([]); setSelected(lastSel.current[mkt]); setSearch(''); setAddErr(''); stopCmp()
      setListIdState(Number(localStorage.getItem(mine(mkt === 'us' ? 'ls-list-us' : 'ls-list'))) || 0)
    }
    reload().catch((e) => setErr(e.message))
  }, [reload, mkt]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (selected) lastSel.current[mkt] = selected }, [selected, mkt])
  // the US page is only the chart view: any other page is the Indian side again
  useEffect(() => { if (mkt === 'us' && !['chart', 'alerts', 'settings', 'help', 'users'].includes(view)) setMkt('in') }, [view, mkt])

  useEffect(() => {
    let off = false
    if (access.edu) return
    const load = () => api.opportunities().then((rows) => !off && setSigs(Object.fromEntries(rows.map((r) => [r.symbol, r])))).catch(() => {})
    load()
    const t = window.setInterval(load, 120000)
    return () => { off = true; window.clearInterval(t) }
  }, [items.length])

  useEffect(() => {
    setAnalysis(null); setAnErr('')
    if (!selected || access.edu) return
    let off = false
    api.analysis(selected).then((x) => !off && setAnalysis(x)).catch((e) => !off && setAnErr(e.message))
    return () => { off = true }
  }, [selected])

  const candleCache = useRef(new Map<string, Candles>()) // shared by both chart panes

  // favourites (a star on a stock, shared by every list) and the order you dragged each list into: both kept in the browser
  const [favs, setFavs] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(mine('ls-favs')) ?? '[]') } catch { return [] } })
  const [favOnly, setFavOnly] = useState(() => localStorage.getItem(mine('ls-fav-only')) === '1')
  const [order, setOrder] = useState<Record<string, string[]>>(() => { try { return JSON.parse(localStorage.getItem(mine('ls-wl-order')) ?? '{}') } catch { return {} } })
  const [dragSym, setDragSym] = useState('')
  const [overSym, setOverSym] = useState('')
  const toggleFav = (s: string) => setFavs((f) => { const n = f.includes(s) ? f.filter((x) => x !== s) : [...f, s]; localStorage.setItem(mine('ls-favs'), JSON.stringify(n)); return n })
  useEffect(() => { // a chart window's star or list menu changed them
    const favsChanged = () => { try { setFavs(JSON.parse(localStorage.getItem(mine('ls-favs')) ?? '[]')) } catch { /* keep */ } }
    const listsChanged = () => { void reload() }
    window.addEventListener('ls-favs-changed', favsChanged); window.addEventListener('ls-lists-changed', listsChanged)
    return () => { window.removeEventListener('ls-favs-changed', favsChanged); window.removeEventListener('ls-lists-changed', listsChanged) }
  }, [reload])
  const toggleFavOnly = () => setFavOnly((v) => { localStorage.setItem(mine('ls-fav-only'), v ? '0' : '1'); return !v })
  // the stocks of the list on screen, in the order you dragged them into; search results already in it are not offered again
  const listItems = useMemo(() => {
    const own = items.filter((i) => activeList?.symbols.includes(i.symbol))
    const ord = order[String(activeList?.id)] ?? []
    const at = (s: string) => { const k = ord.indexOf(s); return k < 0 ? 1e9 : k }
    return [...own].sort((a, b) => at(a.symbol) - at(b.symbol)) // stocks never dragged keep their place after the dragged ones
  }, [items, activeList, order])
  const [wfOpen, setWfOpen] = useState(false)
  const [wfSort, setWfSort] = useState<WfSort>('default')
  const [wfSig, setWfSig] = useState<string[]>([])
  const [wfStruct, setWfStruct] = useState<string[]>([]) // structure call (HH / HL) filter
  const structs = useStructures(access.edu ? [] : listItems.map((i) => i.symbol))
  const wfActive = wfSort !== 'default' || wfSig.length > 0 || wfStruct.length > 0
  const matches = useMemo(() => {
    const s = search.trim().toLowerCase()
    const base = favOnly ? listItems.filter((i) => favs.includes(i.symbol)) : listItems
    let out = s ? base.filter((i) => i.symbol.toLowerCase().includes(s) || i.name.toLowerCase().includes(s)) : base
    if (wfSig.length) {
      out = out.filter((i) => {
        const sg = sigs[i.symbol]
        const lt = `${sg?.long_term?.label ?? ''} ${sg?.long_term?.action ?? ''}`.toUpperCase()
        return wfSig.some((k) => (k === 'ACCUMULATE' ? lt.includes('ACCUMULATE') : sg?.swing?.action === k))
      })
    }
    if (wfStruct.length) out = out.filter((i) => { const c = structs[i.symbol]?.call; return !!c && wfStruct.includes(c) })
    if (wfSort !== 'default') {
      const num = (sym: string, k: 'price' | 'change' | 'change_pct') => quotes[sym]?.[k] ?? null
      const by = (k: 'price' | 'change' | 'change_pct', dir: 1 | -1) => (a: { symbol: string }, b: { symbol: string }) => {
        const x = num(a.symbol, k), y = num(b.symbol, k)
        if (x === null && y === null) return 0
        if (x === null) return 1
        if (y === null) return -1
        return (x - y) * dir
      }
      const cmp = wfSort === 'az' ? (a: { symbol: string }, b: { symbol: string }) => short(a.symbol).localeCompare(short(b.symbol))
        : wfSort === 'za' ? (a: { symbol: string }, b: { symbol: string }) => short(b.symbol).localeCompare(short(a.symbol))
        : wfSort === 'price_lo' ? by('price', 1) : wfSort === 'price_hi' ? by('price', -1)
        : wfSort === 'pct_hi' ? by('change_pct', -1) : wfSort === 'pct_lo' ? by('change_pct', 1)
        : wfSort === 'val_hi' ? by('change', -1) : by('change', 1)
      out = [...out].sort(cmp)
    }
    return out
  }, [listItems, search, favOnly, favs, wfSort, wfSig, wfStruct, structs, sigs, quotes])
  /** Drop `from` where `to` is. The whole list's order is saved, so it also works while only favourites are shown. */
  const dropOn = (from: string, to: string) => {
    if (!from || from === to || !activeList) return
    const all = listItems.map((i) => i.symbol)
    const a = all.indexOf(from), b = all.indexOf(to)
    if (a < 0 || b < 0) return
    all.splice(a, 1)
    all.splice(b, 0, from)
    setOrder((o) => { const n = { ...o, [String(activeList.id)]: all }; localStorage.setItem(mine('ls-wl-order'), JSON.stringify(n)); return n })
  }

  // autocomplete: suggest NSE stocks by symbol or company name (debounced)
  const [hits, setHits] = useState<StockHit[]>([])
  const [hi, setHi] = useState(0)
  useEffect(() => {
    const q = search.trim()
    if (!q) { setHits([]); return }
    const t = window.setTimeout(() => {
      api.searchStocks(q, mkt).then((r) => { setHits(r); setHi(0) }).catch(() => setHits([]))
    }, 150)
    return () => window.clearTimeout(t)
  }, [search, mkt])
  const watched = useMemo(() => new Set(listItems.flatMap((i) => (i.symbol.endsWith('.BO') ? [i.symbol] : [i.symbol, short(i.symbol)]))), [listItems]) // KEI.BO on the list must not hide the NSE KEI
  const suggestions = hits.filter((h) => !watched.has(h.symbol))

  const [peek, setPeek] = useState('') // a searched stock whose chart is open for a look, before it is added to a watchlist
  const [pickFor, setPickFor] = useState('') // a search result waiting for you to choose which list it goes to
  /** With several lists, a search result asks which one; with a single list it is added at once. */
  const startAdd = (sym: string) => { if (lists.length > 1) setPickFor((c) => (c === sym ? '' : sym)); else void addSymbol(sym) }
  async function addSymbol(sym?: string, toList?: number) {
    if (!(sym ?? search).trim()) { setAddErr(mkt === 'us' ? 'Type a US ticker first, e.g. AAPL' : 'Type a stock symbol first, e.g. TATAMOTORS'); return }
    setAdding(true); setAddErr('')
    try {
      const r = await api.add(sym ?? search, toList ?? activeList?.id, mkt)
      setSearch(''); setPeek(''); setPickFor('')
      if (toList && toList !== activeList?.id) setListId(toList) // show the list it went into
      await reload()
      setSelected(r.symbol); setView('chart')
    } catch (ex) { setAddErr((ex as Error).message) } finally { setAdding(false) }
  }

  const open = (sym: string) => { setSelected(sym); setView('chart'); if (mobile) setShowWatch(false) } // on a phone the watchlist closes once a stock is picked
  useEffect(() => { setMoreOpen(false); setMFilters(false) }, [view])
  const q = quotes[selected]
  const name = items.find((i) => i.symbol === selected)?.name
  const sw = analysis?.swing
  const lt = analysis?.long_term

  const allRail: { id: string; icon: Parameters<typeof Icon>[0]['name']; label: string; on: boolean; go: () => void; badge?: number }[] = [
    { id: 'home', icon: 'home', label: 'Home', on: view === 'home', go: () => setView('home') },
    { id: 'ipo', icon: 'ipo', label: 'IPOs', on: view === 'ipo', go: () => setView('ipo') },
    { id: 'results', icon: 'calendar', label: 'Results', on: view === 'results', go: () => setView('results') },
    { id: 'spikes', icon: 'spike', label: 'Volume spikes', on: view === 'spikes', go: () => setView('spikes') },
    { id: 'watch', icon: 'watch', label: 'Watchlist', on: showWatch, go: () => setShowWatch(!showWatch) },
    { id: 'chart', icon: 'chart', label: 'Chart', on: view === 'chart' && tab === 'chart' && mkt === 'in', go: () => { setMkt('in'); setView('chart'); setTab('chart') } },
    { id: 'us', icon: 'globe', label: 'US stocks', on: view === 'chart' && tab === 'chart' && mkt === 'us', go: () => { setMkt('us'); setView('chart'); setTab('chart') } },
    { id: 'options', icon: 'options', label: 'OI Analysis', on: view === 'chart' && tab === 'chart' && showOi, go: () => { const on = view === 'chart' && tab === 'chart' && showOi; setView('chart'); setTab('chart'); setShowOi(!on) } },
    { id: 'portfolio', icon: 'portfolio', label: 'Portfolio', on: view === 'portfolio', go: () => { setBuyFor(null); setView('portfolio') } },
    { id: 'newopp', icon: 'plus', label: 'New opportunity', on: view === 'newopp', go: () => setView('newopp') },
    { id: 'ideas', icon: 'ideas', label: 'Trade ideas', on: view === 'ideas', go: () => setView('ideas') },
    { id: 'opps', icon: 'target', label: 'Ranking', on: view === 'opps', go: () => setView('opps') },
    { id: 'ratings', icon: 'star', label: 'Ratings', on: view === 'ratings', go: () => setView('ratings') },
    { id: 'sectors', icon: 'sectors', label: 'Sectors', on: view === 'sectors', go: () => setView('sectors') },
    { id: 'alerts', icon: 'bell', label: 'Alerts', on: view === 'alerts', go: () => setView('alerts'), badge: alerts.unread },
    { id: 'backtest', icon: 'flask', label: 'Backtest', on: view === 'backtest', go: () => setView('backtest') },
    ...(isAdmin ? [{ id: 'users', icon: 'users' as const, label: 'Users', on: view === 'users', go: () => setView('users') }] : []),
    { id: 'settings', icon: 'gear', label: 'Settings', on: view === 'settings', go: () => setView('settings') },
    { id: 'help', icon: 'help', label: 'Help', on: view === 'help', go: () => openHelp() },
  ]
  // education accounts have no picks, rankings or backtests (the server refuses them too)
  // full accounts see the buy checklist first; it gives a verdict, so education accounts go straight to recording the purchase
  const buy = (symbol: string, price?: number) => {
    if (!access.edu) return setCheckFor({ symbol, price })
    setBuyFor({ symbol, price, at: Date.now() }); setView('portfolio')
  }
  const usHidden = ['spikes', 'ratings', 'options', 'portfolio', 'newopp', 'ideas', 'ipo', 'results', 'opps', 'sectors', 'backtest'] // Indian-market pages
  const rail = allRail.filter((r) => !(access.edu && ['newopp', 'ideas', 'ipo', 'results', 'opps', 'backtest'].includes(r.id)) && !(mkt === 'us' && usHidden.includes(r.id)))

  return (
    <div className="shell">
      <header className="topbar">
        <div className="logo" translate="no"><Brand /> Stocks</div>
        <IndexTicker name="NIFTY" q={quotes['^NSEI']} />
        <IndexTicker name="BANKNIFTY" q={quotes['^NSEBANK']} />
        <div className="grow" />
        <div className={`feed ${(mkt === 'us' ? usOpen : marketOpen) ? 'open' : ''}`} title={connected ? '' : 'Reconnecting to the API'}>
          <span className="dot" /> {mkt === 'us' ? `US market ${usOpen ? 'open' : 'closed'}` : `NSE ${marketOpen ? 'open' : 'closed'}`}
          <span className="muted"> · {!connected ? 'reconnecting…' : mkt === 'us' ? 'prices may be delayed' : liveFeed ? `${access.admin ? `${liveFeed} ` : ''}real-time` : access.admin ? 'Yahoo ~15 min delayed' : 'delayed ~15 min'}</span>
        </div>
        {access.admin && <BrokerMenu onSettings={() => setView('settings')} refreshKey={liveFeed} />}
        <LangSelect />
        <button className="iconbtn" title={theme === 'light' ? 'Switch to night mode' : 'Switch to day mode'} onClick={toggleTheme}>
          <Icon name={theme === 'light' ? 'moon' : 'sun'} />
        </button>
        <button className="iconbtn" title="Alerts" onClick={() => setView('alerts')}>
          <Icon name="bell" />{alerts.unread > 0 && <span className="redot" />}
        </button>
        <UserMenu onSettings={() => setView('settings')} />
      </header>

      <div className={`body ${focus && view === 'chart' ? 'focus' : ''} ${(view === 'ideas' || view === 'sectors') && ideasFilters ? 'watchfold' : ''}`}>
        {view === 'newopp' && <aside className={`watchpanel nofilterpanel ${mFilters ? 'open' : ''}`} ref={setFilterHost} />}
        {showWatch && view !== 'newopp' && !(focus && view === 'chart') && (
          <aside className="watchpanel">
            <div className="panelhead">
              <b>Watchlists</b>
              <button className={`favbtn ${favOnly ? 'on' : ''}`} aria-pressed={favOnly} title={favOnly ? 'Showing favourites only: click to show every stock' : 'Show only your favourites (the starred stocks)'} onClick={toggleFavOnly}>{favOnly ? '★' : '☆'}</button>
              {!access.edu && <button className={`cmpbtn ${cmpMode ? 'on' : ''}`} title={cmpMode ? 'Stop comparing' : 'Tick 2 or 3 stocks below and compare which is the best to buy'} onClick={() => (cmpMode ? stopCmp() : setCmpMode(true))}>{cmpMode ? 'Cancel' : 'Compare'}</button>}
              <button className="iconbtn sm" title="Close" onClick={() => setShowWatch(false)}><Icon name="close" size={16} /></button>
            </div>
            <div className="wfbar">
              <button className={`wfbtn ${wfOpen || wfActive ? 'on' : ''}`} aria-expanded={wfOpen} title="Sort and filter the stocks in this list" onClick={() => setWfOpen((v) => !v)}>⏷ Filter{wfActive ? ` · ${matches.length}` : ''}</button>
              {wfActive && <button className="wfreset" onClick={() => { setWfSort('default'); setWfSig([]) }}>Reset</button>}
            </div>
            {wfOpen && (
              <div className="wfpanel">
                <label>Sort by
                  <select value={wfSort} onChange={(e) => setWfSort(e.target.value as WfSort)}>
                    {WF_SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
                <div className="wfsigs"><span>Signal</span>
                  {WF_SIGS.map(([k, l]) => (
                    <button key={k} className={`wfchip ${k.toLowerCase()} ${wfSig.includes(k) ? 'on' : ''}`} aria-pressed={wfSig.includes(k)} onClick={() => setWfSig((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}</button>
                  ))}
                </div>
                {!access.edu && <div className="wfsigs"><span title="Read from the 6-month daily chart: HH / HL / LH / LL swings and the channel">Structure</span>
                  {WF_STRUCT.map(([k, l]) => (
                    <button key={k} className={`wfchip st-${callClass(k as never)} ${wfStruct.includes(k) ? 'on' : ''}`} aria-pressed={wfStruct.includes(k)} onClick={() => setWfStruct((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>{l}</button>
                  ))}
                </div>}
              </div>
            )}
            <WatchTabs market={mkt} lists={lists} active={activeList?.id ?? 0} onSelect={setListId} onChanged={reload} />
            {cmpMode && (
              <div className="cmpbar">
                <span className="muted">{cmpSel.length < 2 ? `Tick 2 or 3 stocks (${cmpSel.length} chosen)` : `${cmpSel.length} chosen${cmpSel.length === 3 ? ' (the most)' : ''}`}</span>
                <button className="primary" disabled={cmpSel.length < 2} onClick={() => setCmpOpen(true)}>{cmpOpen ? 'Showing' : 'Compare'} {cmpSel.length >= 2 ? cmpSel.length : ''}</button>
              </div>
            )}
            <div className={`searchbox ${addErr ? 'bad' : ''}`}>
              <Icon name="search" size={16} />
              <input
                value={search}
                placeholder={mkt === 'us' ? 'Search or add US ticker' : 'Search or add NSE symbol'}
                onChange={(e) => { setSearch(e.target.value); setAddErr('') }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' && suggestions.length) { e.preventDefault(); setHi((hi + 1) % suggestions.length) }
                  else if (e.key === 'ArrowUp' && suggestions.length) { e.preventDefault(); setHi((hi - 1 + suggestions.length) % suggestions.length) }
                  else if (e.key === 'Escape') setSearch('')
                  else if (e.key === 'Enter') {
                    if (suggestions.length && matches.length === 0) startAdd(suggestions[hi].symbol)
                    else if (matches.length === 0) addSymbol()
                  }
                }}
              />
            </div>
            {addErr && <div className="fielderr pad8">{addErr}</div>}
            {search.trim() && suggestions.length > 0 && (
              <ul className="suggest">
                <li className="suggesthead">Add to watchlist</li>
                {suggestions.map((h, i) => (
                  <li key={h.symbol} className={i === hi ? 'on' : ''} onMouseEnter={() => setHi(i)} onClick={() => startAdd(h.symbol)}>
                    <Icon name="plus" size={14} />
                    <span className="sugtext">
                      <span className="sugsym"><b>{h.display ?? short(h.symbol)}</b>{h.exch && <span className="exch">{h.exch}</span>}</span>
                      <span className="muted sname">{h.kind === 'index' ? 'Index' : h.name}</span>
                    </span>
                    <button className="sugview" title="View chart: look at it first, without adding it to a watchlist" aria-label="View chart" onClick={(e) => { e.stopPropagation(); setPeek(mkt === 'us' || /^(\^|MCX:)|(\.NS|\.BO|=F|=X)$|^DX-Y\.NYB$/.test(h.symbol) ? h.symbol : `${h.symbol}.NS`) }}>
                      <Icon name="spike" size={15} />
                    </button>
                  {pickFor === h.symbol && lists.length > 1 && (
                      <div className="pickrow" onClick={(e) => e.stopPropagation()}>
                        <span className="muted">Add to:</span>
                        {lists.map((l) => <button key={l.id} className="pickchip" disabled={adding || l.symbols.includes(h.symbol)} title={l.symbols.includes(h.symbol) ? 'Already in this list' : `Add to ${l.name}`} onClick={() => void addSymbol(h.symbol, l.id)}>{l.name}{l.symbols.includes(h.symbol) ? ' ✓' : ''}</button>)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <ul className="watch">
              {matches.map((w) => (
                <li key={w.symbol} draggable={!wfActive} title={wfActive ? undefined : 'Drag to reorder'}
                  className={`${w.symbol === selected && view === 'chart' && !cmpMode ? 'sel' : cmpSel.includes(w.symbol) ? 'sel' : ''} ${dragSym === w.symbol ? 'dragging' : ''} ${overSym === w.symbol && dragSym && dragSym !== w.symbol ? (listItems.findIndex((i) => i.symbol === dragSym) < listItems.findIndex((i) => i.symbol === w.symbol) ? 'dropafter' : 'dropbefore') : ''}`}
                  onDragStart={(e) => { setDragSym(w.symbol); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', w.symbol) }}
                  onDragOver={(e) => { if (dragSym) { e.preventDefault(); setOverSym(w.symbol) } }}
                  onDrop={(e) => { e.preventDefault(); dropOn(dragSym, w.symbol); setDragSym(''); setOverSym('') }}
                  onDragEnd={() => { setDragSym(''); setOverSym('') }}
                  onClick={() => (cmpMode ? toggleCmp(w.symbol) : open(w.symbol))}>
                  <div className="wl">
                    <div>{cmpMode && <input type="checkbox" className="cmpcheck" aria-label={`Compare ${short(w.symbol)}`} checked={cmpSel.includes(w.symbol)} disabled={!cmpSel.includes(w.symbol) && cmpSel.length >= 3} title={!cmpSel.includes(w.symbol) && cmpSel.length >= 3 ? 'Three is the most: untick one first' : ''} onChange={() => toggleCmp(w.symbol)} onClick={(e) => e.stopPropagation()} />}<StockLogo symbol={w.symbol} /><b>{short(w.symbol)}</b> <span className="exch">{exchangeOf(w.symbol)}</span>
                      <button className={`star ${favs.includes(w.symbol) ? 'on' : ''}`} aria-pressed={favs.includes(w.symbol)} title={favs.includes(w.symbol) ? 'Remove from favourites' : 'Add to favourites'} onClick={(e) => { e.stopPropagation(); toggleFav(w.symbol) }} draggable={false}>{favs.includes(w.symbol) ? '★' : '☆'}</button></div>
                    {!access.edu && <div className="badges"><Badge s={sigs[w.symbol]?.swing} /><Badge s={sigs[w.symbol]?.long_term} long />{structs[w.symbol] && <span className={`badge struct ${callClass(structs[w.symbol]!.call)}`} title={`Structure call (HH / HL, 6-month chart): ${structs[w.symbol]!.headline}`}>{CALL_SHORT[structs[w.symbol]!.call]}</span>}</div>}
                  </div>
                  <div className="wr"><Price q={quotes[w.symbol]} /></div>
                  <button className="x" title="Remove" onClick={(e) => { e.stopPropagation(); api.remove(w.symbol, activeList?.id).then(reload) }}>×</button>
                </li>
              ))}
              {favOnly && listItems.length > 0 && matches.length === 0 && !search.trim() && (
                <li className="addrow" onClick={toggleFavOnly}>No favourites in this list yet. Hover a stock and click ☆, or click ★ above to show every stock.</li>
              )}
              {wfActive && listItems.length > 0 && matches.length === 0 && !search.trim() && <li className="addrow" onClick={() => { setWfSort('default'); setWfSig([]) }}>No stock matches this filter. Click to clear it.</li>}
              {matches.length === 0 && search.trim() && suggestions.length === 0 && (
                <li className="addrow" onClick={() => addSymbol()}>
                  <Icon name="plus" size={16} /> {adding ? 'Adding…' : <>Add <b>{search.trim().toUpperCase()}</b> to watchlist</>}
                </li>
              )}
            </ul>
            <div className="foot">Not financial advice. Charts: <a href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noreferrer">TradingView</a><br />© {new Date().getFullYear()} LS Stocks &amp; Venustechnosoft</div>
          </aside>
        )}
        {(showWatch || view === 'newopp') && <WatchResizer folded={(view === 'ideas' || view === 'sectors') && ideasFilters} />}

        <main className="center">
          {view === 'home' || view === 'spikes' ? <div className="scrollarea"><HomePage key={view} mode={view} onAdded={reload} onOpen={open} listId={activeList?.id} listName={activeList?.name} theme={theme} marketOpen={marketOpen} cache={candleCache} /></div>
            : view === 'portfolio' ? <div className="scrollarea"><PortfolioPage key={buyFor ? `${buyFor.symbol}:${buyFor.at ?? ''}` : ''} prefill={buyFor} onOpen={open} onCheck={buy} theme={theme} marketOpen={marketOpen} cache={candleCache} /></div>
            : view === 'ideas' ? <div className="scrollarea"><IdeasPage onFilters={setIdeasFilters} onBuy={(symbol, price) => setCheckFor({ symbol, price })} theme={theme} marketOpen={marketOpen} cache={candleCache} onAdded={reload} onOpen={open} listId={activeList?.id} listName={activeList?.name} /></div>
            : view === 'results' ? <div className="scrollarea"><ResultsPage onFilters={setIdeasFilters} onBuy={(symbol, price) => setCheckFor({ symbol, price })} theme={theme} marketOpen={marketOpen} cache={candleCache} onAdded={reload} onOpen={open} listId={activeList?.id} listName={activeList?.name} /></div>
            : view === 'ipo' ? <div className="scrollarea"><IpoPage onSettings={() => setView('settings')} theme={theme} marketOpen={marketOpen} cache={candleCache} onAdded={reload} listId={activeList?.id} listName={activeList?.name} /></div>
            : view === 'ratings' ? <div className="scrollarea"><RatingsPage lists={lists} favs={favs} onFav={toggleFav} onAdded={reload} theme={theme} marketOpen={marketOpen} cache={candleCache} /></div>
            : view === 'opps' ? <div className="scrollarea"><Opportunities onOpen={open} /></div>
            : view === 'sectors' ? <div className="scrollarea"><Sectors onFilters={setIdeasFilters} onBuy={(symbol, price) => setCheckFor({ symbol, price })} onOpen={open} theme={theme} marketOpen={marketOpen} cache={candleCache} /></div>
            : view === 'alerts' ? <div className="scrollarea"><AlertsPage items={alerts.items} unread={alerts.unread} markRead={alerts.markRead} reload={alerts.reload} onOpen={open} /></div>
            : view === 'backtest' ? <div className="scrollarea"><BacktestPage theme={theme} /></div>
            : view === 'newopp' ? <div className="scrollarea"><NewOpportunityPage filterHost={filterHost} onBuy={(symbol, price) => setCheckFor({ symbol, price })} theme={theme} marketOpen={marketOpen} cache={candleCache} onAdded={reload} onOpen={open} listId={activeList?.id} listName={activeList?.name} /></div>
            : view === 'help' ? <HelpPage topic={helpTopic} />
            : view === 'users' && isAdmin ? <div className="scrollarea"><UsersPage /></div>
            : view === 'settings' ? <div className="scrollarea"><SettingsPage brokerMsg={brokerMsg} /></div>
            : !selected ? <div className="empty">Add a stock to your watchlist to begin.</div>
            : (
              <>
                <div className="tabs2">
                  {([['chart', 'Chart'], ['overview', 'Overview']] as const).map(([id, label]) => (
                    <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
                  ))}
                  {!offNse(selected) && <button className={tab === 'chart' && chainPop ? 'on' : ''} onClick={() => { setTab('chart'); setChainPop(!(tab === 'chart' && chainPop)) }} title="Floating option chain shown over the chart">Options<span className="mhide"> Chain</span></button>}
                  <div className="grow" />
                  {(!headOpen || focus) && <Price q={q} />}
                  <div className="tbtools">
                    {tab === 'chart' && (
                      <button className={`tbtn mhide ${focus ? 'on' : ''}`} aria-pressed={focus} onClick={() => setFocus(!focus)} title={focus ? 'Show the watchlist, side menu and tools again (Esc)' : 'Quick view: hide the watchlist, side menu and drawing tools and keep only the chart with RSI and MACD'}>
                        <Icon name={focus ? 'shrink' : 'expand'} size={15} /><span className="tbl">{focus ? 'Exit quick view' : 'Quick view'}</span>
                      </button>
                    )}
                    {tab === 'chart' && !focus && !offNse(selected) && (
                      <button className={`tbtn mhide ${chainPop ? 'on' : ''}`} aria-pressed={chainPop} onClick={() => setChainPop(!chainPop)} title={chainPop ? 'Hide the floating option chain' : 'Show the floating option chain over the chart'}>
                        <Icon name="options" size={15} /><span className="tbl">Option chain</span>
                      </button>
                    )}
                    {tab === 'chart' && !focus && (
                      <button className={`tbtn mhide ${split ? 'on' : ''}`} aria-pressed={split} onClick={toggleSplit} title={split ? 'Back to a single chart' : 'Two charts side by side, each with its own timeframe'}>
                        <Icon name="split" size={15} /><span className="tbl">{split ? 'Single chart' : 'Split chart'}</span>
                      </button>
                    )}
                    <PriceAlertButton symbol={selected} />
                    <button className="tbtn" onClick={toggleHead} aria-pressed={headOpen} title={headOpen ? 'Hide the price and signal band (more room for the chart)' : 'Show the price and signal band'}>
                      <Icon name={headOpen ? 'chevup' : 'chevdown'} size={15} />
                    </button>
                  </div>
                  {!focus && !selected.startsWith('^') && !offNse(selected) && <AnalyseButton symbol={selected} className="tbtn" />}
                  {!focus && hasCompany(selected) && <CompanyButton symbol={selected} className="tbtn" />}
                  {!focus && !selected.startsWith('^') && !offNse(selected) && (
                    <button className="tbtn addbtn" title="Add shares you hold of this stock to your portfolio" onClick={() => buy(selected, q?.price)}><Icon name="plus" size={15} /><span className="tbl show">Add</span></button>
                  )}
                  <div className="sym"><StockLogo symbol={selected} /><h1>{short(selected)}</h1><span className="exch">{exchangeOf(selected)}</span><span className="muted nmx mhide">{name}</span></div>
                </div>

                {headOpen && !focus && <div className="stockhead">
                  <Price q={q} big />
                  <div className="chips">
                    {sw && (
                      <div className={`chip ${sw.action.toLowerCase()}`} title={sw.horizon}>
                        <span>Swing</span><b>{sw.action}</b>
                        {sw.levels && <small>Entry {fmt(sw.levels.entry)} · SL {fmt(sw.levels.stop)} · T {fmt(sw.levels.target)}</small>}
                      </div>
                    )}
                    {lt && <div className={`chip ${lt.action.toLowerCase()}`}><span>Long-term</span><b>{lt.label}</b></div>}
                  </div>
                </div>}

                {err && <div className="banner">{err}</div>}

                {tab === 'chart' && (
                  <div className={`fillcol panes ${split ? 'split' : ''}`}>
                    <ChartPane symbol={selected} quote={q} levels={sw?.levels} theme={theme} marketOpen={marketOpen}
                      cache={candleCache} defaultInterval="1d" compact={split} warm={!split} onHelp={openHelp}
                      switcher={mobile && view === 'chart' && !showWatch && !focus && !split ? <StockWheel compact inRow symbols={listItems.map((i) => i.symbol)} value={selected} onChange={setSelected} /> : undefined} />
                    {chainPop && !focus && !offNse(selected) && <OptionChainPopup symbol={selected} price={q?.price} onClose={() => setChainPop(false)} onSettings={() => setView('settings')} />}
                    {split && <SplitDivider />}
                    {split && (
                      <ChartPane symbol={selected} quote={q} levels={sw?.levels} theme={theme} marketOpen={marketOpen}
                        cache={candleCache} defaultInterval="15m" compact onClose={toggleSplit} />
                    )}
                  </div>
                )}
                {tab === 'chart' && showOi && !focus && !offNse(selected) && <OiAnalysis symbol={selected} onClose={() => setShowOi(false)} onSettings={() => setView('settings')} onHelp={() => openHelp('12-option-chain-and-oi-analysis')} />}
                {tab === 'overview' && <div className="scrollarea">{access.edu ? <LessonPanel symbol={selected} /> : <SignalPanel symbol={selected} a={analysis} err={anErr} />}</div>}
              </>
            )}
        </main>

        {!(focus && view === 'chart') && !mobile && <nav className="rail">
          {rail.map((r) => (
            <button key={r.id} className={r.on ? 'on' : ''} onClick={r.go} title={r.label}>
              <span className="ico"><Icon name={r.icon} />{!!r.badge && <span className="redot" />}</span>
              <span className="rl">{r.label}</span>
            </button>
          ))}
        </nav>}
      </div>

      {mobile && !(focus && view === 'chart') && (
        <>
          {view === 'newopp' && <button className="mfab" onClick={() => setMFilters(!mFilters)}>{mFilters ? '✓ Show the list' : '☰ Filters'}</button>}
          {moreOpen && (
            <div className="moreback" onPointerDown={(e) => { if (e.target === e.currentTarget) setMoreOpen(false) }}>
              <div className="moresheet" role="menu">
                {rail.filter((r) => !['watch', 'chart', 'ideas', 'portfolio'].includes(r.id)).map((r) => (
                  <button key={r.id} role="menuitem" className={r.on ? 'on' : ''} onClick={() => { setMoreOpen(false); setShowWatch(false); r.go() }}>
                    <span className="ico"><Icon name={r.icon} size={24} />{!!r.badge && <span className="redot" />}</span>
                    <span>{r.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <nav className="bottomnav" aria-label="Main">
            {rail.filter((r) => ['watch', 'chart', 'ideas', 'portfolio'].includes(r.id)).map((r) => (
              <button key={r.id} className={r.on ? 'on' : ''} onClick={() => { setMoreOpen(false); if (r.id !== 'watch') setShowWatch(false); r.go() }}>
                <span className="ico"><Icon name={r.icon} size={24} /></span><span>{r.id === 'ideas' ? 'Ideas' : r.label}</span>
              </button>
            ))}
            <button className={moreOpen || ['home', 'spikes', 'ratings', 'us', 'newopp', 'ipo', 'results', 'options', 'opps', 'sectors', 'alerts', 'backtest', 'users', 'settings', 'help'].some((id) => rail.find((r) => r.id === id)?.on) ? 'on' : ''} onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen}>
              <span className="ico"><Icon name="more" size={24} />{rail.some((r) => r.badge) && <span className="redot" />}</span><span>More</span>
            </button>
          </nav>
        </>
      )}

      {cmpOpen && (
        <ComparePopup symbols={cmpSel} theme={theme} marketOpen={marketOpen} cache={candleCache} onClose={() => setCmpOpen(false)} onRemove={toggleCmp}
          onOpen={(s) => { stopCmp(); open(s) }} onBuy={(symbol, price) => { stopCmp(); setCheckFor({ symbol, price }) }} />
      )}

      {checkFor && (
        <BuyCheck symbol={checkFor.symbol} onClose={() => setCheckFor(null)}
          onProceed={() => { setBuyFor({ ...checkFor, at: Date.now() }); setCheckFor(null); setView('portfolio') }} />
      )}

      {peek && (
        <ChartPopup symbol={peek} theme={theme} marketOpen={marketOpen} cache={candleCache} onClose={() => setPeek('')}
          actions={<>
            {addErr && <span className="down">{addErr}</span>}
            <button className="idbtn" disabled={adding} onClick={() => addSymbol(peek)}>{adding ? 'Adding…' : `+ Add to ${activeList?.name ?? 'watchlist'}`}</button>
          </>} />
      )}
      {alerts.toast && (
        <div className="toast" onClick={() => { alerts.dismissToast(); setView('alerts') }}>
          <b>{alerts.toast.title}</b>
          <div className="muted">{alerts.toast.body.split('\n')[0]}</div>
        </div>
      )}
    </div>
  )
}
