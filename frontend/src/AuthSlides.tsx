import { useEffect, useState, type ReactNode } from 'react'

const up = '#26a69a', down = '#ef5350'

/** Small drawings for each slide (inline SVG, they follow the theme colours). */
const ART: Record<string, ReactNode> = {
  chart: (
    <svg viewBox="0 0 240 120" role="img" aria-label="A chart with a trend channel">
      <path d="M10 92 L230 30" stroke={up} strokeWidth="2.5" fill="none" /><path d="M10 62 L230 4" stroke={up} strokeWidth="2.5" fill="none" strokeDasharray="1 5" strokeLinecap="round" />
      <path d="M10 112 L230 56" stroke={up} strokeWidth="2.5" fill="none" strokeDasharray="1 5" strokeLinecap="round" />
      {[[28, 84, 14, 'u'], [58, 74, 18, 'd'], [88, 70, 16, 'u'], [118, 56, 20, 'u'], [148, 60, 14, 'd'], [178, 44, 22, 'u'], [208, 36, 16, 'u']].map(([x, y, h, k], i) => (
        <g key={i}><line x1={x as number} x2={x as number} y1={(y as number) - 8} y2={(y as number) + (h as number) + 8} stroke={k === 'u' ? up : down} strokeWidth="1.5" /><rect x={(x as number) - 5} y={y as number} width="10" height={h as number} rx="2" fill={k === 'u' ? up : down} /></g>
      ))}
    </svg>
  ),
  signal: (
    <svg viewBox="0 0 240 120" role="img" aria-label="A swing signal with entry, stop and target">
      <rect x="20" y="10" width="200" height="100" rx="12" fill="color-mix(in srgb, var(--panel) 70%, transparent)" stroke="var(--line)" />
      <rect x="34" y="18" width="96" height="22" rx="11" fill={up} /><text x="82" y="33" textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">SWING BUY</text>
      {[['Target', up, 66], ['Entry', '#2962ff', 83], ['Stop', down, 100]].map(([t, c, y]) => (
        <g key={t as string}><line x1="34" x2="206" y1={y as number} y2={y as number} stroke={c as string} strokeWidth="2" /><text x="38" y={(y as number) - 4} fontSize="10" fill={c as string} fontWeight="700">{t as string}</text></g>
      ))}
    </svg>
  ),
  sectors: (
    <svg viewBox="0 0 240 120" role="img" aria-label="Sector strength bars">
      <line x1="130" x2="130" y1="8" y2="112" stroke="var(--line)" strokeWidth="1.5" />
      {[['IT', 150, up], ['Bank', 120, up], ['Auto', 80, up], ['Pharma', -40, down], ['Metal', -90, down]].map(([n, v, c], i) => (
        <g key={n as string}><text x="14" y={26 + i * 20} fontSize="10.5" fill="var(--muted)">{n as string}</text>
          <rect x={(v as number) >= 0 ? 130 : 130 - Math.abs(v as number) * 0.6} y={16 + i * 20} width={Math.abs(v as number) * 0.6} height="12" rx="3" fill={c as string} /></g>
      ))}
    </svg>
  ),
  options: (
    <svg viewBox="0 0 240 120" role="img" aria-label="An option chain table">
      {[0, 1, 2, 3, 4].map((r) => (
        <g key={r}><rect x="16" y={10 + r * 21} width="208" height="18" rx="4" fill={r === 2 ? 'color-mix(in srgb, #f59e0b 35%, transparent)' : 'color-mix(in srgb, var(--text) 7%, transparent)'} />
          <rect x="22" y={14 + r * 21} width={30 + ((r * 17) % 40)} height="10" rx="2" fill={up} opacity=".55" /><text x="120" y={23 + r * 21} fontSize="10.5" fontWeight="700" textAnchor="middle" fill="var(--text)">{22400 + r * 100}</text>
          <rect x={218 - (30 + ((r * 29) % 40))} y={14 + r * 21} width={30 + ((r * 29) % 40)} height="10" rx="2" fill={down} opacity=".55" /></g>
      ))}
    </svg>
  ),
  markets: (
    <svg viewBox="0 0 240 120" role="img" aria-label="Market tiles">
      {[['NIFTY', '25,358', '-0.4%', down], ['GOLD', '1,23,900', '+0.1%', up], ['AAPL', '$342', '+1.3%', up], ['USD/INR', '92.9', '+0.6%', up]].map(([n, v, c, col], i) => (
        <g key={n as string} transform={`translate(${14 + (i % 2) * 110} ${10 + Math.floor(i / 2) * 52})`}>
          <rect width="102" height="44" rx="9" fill="color-mix(in srgb, var(--panel) 75%, transparent)" stroke="var(--line)" />
          <text x="10" y="16" fontSize="10" fill="var(--muted)">{n as string}</text><text x="92" y="16" fontSize="10" fontWeight="700" textAnchor="end" fill={col as string}>{c as string}</text>
          <text x="10" y="35" fontSize="14" fontWeight="800" fill="var(--text)">{v as string}</text></g>
      ))}
    </svg>
  ),
  alerts: (
    <svg viewBox="0 0 240 120" role="img" aria-label="An alert and portfolio profit">
      <path d="M52 78V54a22 22 0 1144 0v24l6 8H46zM66 92h16" fill="none" stroke="#f59e0b" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><circle cx="92" cy="36" r="6" fill={down} />
      <rect x="124" y="30" width="96" height="60" rx="10" fill="color-mix(in srgb, var(--panel) 75%, transparent)" stroke="var(--line)" />
      <text x="134" y="50" fontSize="10" fill="var(--muted)">Portfolio P&amp;L</text><text x="134" y="72" fontSize="17" fontWeight="800" fill={up}>+₹12,480</text><text x="134" y="84" fontSize="9.5" fill={up}>▲ +8.2%</text>
    </svg>
  ),
}

const ICON: Record<string, string> = { chart: '📈', signal: '🎯', sectors: '🔥', options: '🧩', markets: '🌍', alerts: '🔔' }

export const SLIDES = [
  { art: 'chart', title: 'Charts that explain themselves', text: 'Trend channels projected 100 candles ahead, ZigZag swings, pivots, RSI, MACD and volume spikes are drawn for you, with dividend, result and split markers.' },
  { art: 'signal', title: 'Swing and long-term signals', text: 'A clear BUY, WATCH or SELL with entry, stop and target levels, and a checklist to run before you put money in.' },
  { art: 'sectors', title: 'Sectors and trade ideas', text: 'See which sectors lead the market and which stocks inside them sit at good points of their swings. Open any idea in a chart and add it to your watchlist.' },
  { art: 'options', title: 'Option chain and OI analysis', text: 'Put-call ratio, max pain and open-interest support and resistance, shown on the chart and in a live option chain.' },
  { art: 'markets', title: 'India, US, gold and crude', text: 'NSE and US stocks, MCX gold, silver and crude in rupees or dollars, the dollar index and USD/INR on one Home page.' },
  { art: 'alerts', title: 'Alerts and portfolio', text: 'Get told when a setup appears, keep your buys with live profit and loss drawn on the chart, and revisit stocks you looked at recently.' },
]

/** Decorative, animated background: a chart line that keeps drawing itself, floating candles and a soft grid. */
export function Backdrop() {
  const bars = [[6, 62, 14, 1], [14, 54, 18, 0], [22, 58, 12, 1], [30, 44, 20, 1], [38, 48, 14, 0], [46, 36, 22, 1], [54, 40, 12, 1], [62, 28, 20, 1], [70, 32, 14, 0], [78, 20, 22, 1], [86, 24, 12, 1], [94, 12, 18, 1]]
  return (
    <div className="auth-bg" aria-hidden="true">
      <svg className="auth-bgsvg" viewBox="0 0 100 80" preserveAspectRatio="none">
        <defs><linearGradient id="abg" x1="0" x2="1"><stop offset="0" stopColor="#2962ff" /><stop offset=".55" stopColor="#26a69a" /><stop offset="1" stopColor="#b8e24c" /></linearGradient></defs>
        {bars.map(([x, y, h, u], i) => <rect key={i} className="auth-bgbar" style={{ animationDelay: `${i * 0.35}s` }} x={x - 1.6} y={y} width="3.2" height={h} rx=".8" fill={u ? '#26a69a' : '#ef5350'} />)}
        <path className="auth-bgline" d="M2 66 L14 56 L24 60 L38 46 L50 50 L64 32 L78 22 L98 8" fill="none" stroke="url(#abg)" strokeWidth=".9" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  )
}

const TAPE = ['Trend channels', 'ZigZag swings', 'Pivots', 'RSI & MACD', 'Option chain', 'Open interest', 'Sector strength', 'Trade ideas', 'Swing signals', 'Portfolio P&L', 'Alerts', 'NSE · US · MCX']
/** A slow ticker of what the app covers, along the bottom of the page. */
export function Tape() {
  const row = [...TAPE, ...TAPE]
  return <div className="auth-tape" aria-hidden="true"><div className="auth-tapetrack">{row.map((t, i) => <span key={i}>{t}</span>)}</div></div>
}

/** The slideshow beside the sign-in form: it turns by itself, pauses under the pointer and can be moved with the dots. */
export function SlidesPanel() {
  const [i, setI] = useState(0)
  const [hold, setHold] = useState(false)
  useEffect(() => {
    if (hold) return
    const t = window.setInterval(() => setI((x) => (x + 1) % SLIDES.length), 5200)
    return () => window.clearInterval(t)
  }, [hold])
  const s = SLIDES[i]
  return (
    <aside className="auth-slides" aria-label="About LS Stocks" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <h2 className="auth-hero">Understand the market <span>before you trade it.</span></h2>
      <p className="auth-kicker">What you can do with LS Stocks</p>
      <div className="auth-slide" key={i}>
        <div className="auth-art">{ART[s.art]}</div>
        <div className="splash-tip auth-tip">
          <span className="splash-ico" aria-hidden="true">{ICON[s.art]}</span>
          <div><b>{s.title}</b><p>{s.text}</p></div>
        </div>
      </div>
      <div className="splash-dots auth-dots" role="tablist">
        {SLIDES.map((x, k) => <button key={x.title} type="button" role="tab" aria-selected={k === i} aria-label={x.title} className={k === i ? 'on' : ''} onClick={() => setI(k)} />)}
      </div>
      <div className={`auth-progress ${hold ? 'held' : ''}`} key={`p${i}`}><i /></div>
    </aside>
  )
}

const STEPS = [
  ['1', 'Create your free account', 'Takes a minute. You start in education mode: every chart and lesson, no trading calls.'],
  ['2', 'Build a watchlist', 'Search an NSE or US stock and add it, or pick from Trade ideas and Sectors.'],
  ['3', 'Open a chart and read it', 'Overlays, signals and levels are drawn for you. Open Overview for the reasons behind them.'],
]
const FACTS = ['NSE and US stocks, MCX gold, silver and crude', 'Live option chain, PCR and max pain', 'Entry, stop and target on every signal', 'Works on phone, tablet and desktop', 'Alerts and a portfolio with live P&L']

export function InfoPanel() {
  return (
    <aside className="auth-info" aria-label="Getting started">
      <p className="auth-kicker">Get started in three steps</p>
      <ol className="auth-steps">{STEPS.map(([n, t, d]) => <li key={n}><span className="auth-num">{n}</span><div><b>{t}</b><p>{d}</p></div></li>)}</ol>
      <p className="auth-kicker" style={{ marginTop: 18 }}>What is inside</p>
      <ul className="auth-facts">{FACTS.map((f) => <li key={f}>{f}</li>)}</ul>
      <p className="auth-note">LS Stocks is a learning and analysis tool, not financial advice. Decisions and risk stay with you.</p>
    </aside>
  )
}
