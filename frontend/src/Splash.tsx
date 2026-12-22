import { useEffect, useState } from 'react'
import Brand from './Brand'

const TIPS = [
  { icon: '📈', title: 'Charts that explain themselves', text: 'Trend channels, ZigZag swings, pivots, RSI, MACD and volume spikes drawn for you, with dividend, result and split markers.' },
  { icon: '🎯', title: 'Swing and long-term signals', text: 'A clear BUY, WATCH or SELL with the entry, stop and target, and a checklist before you buy.' },
  { icon: '🔥', title: 'Sectors and trade ideas', text: 'See which sectors lead the market and the stocks inside them, filtered by where they sit on their swings.' },
  { icon: '🧩', title: 'Option chain and OI analysis', text: 'Put-call ratio, max pain and open-interest support and resistance, shown on the chart.' },
  { icon: '🌍', title: 'India, US, gold and crude', text: 'NSE stocks, US stocks, MCX commodities in rupees or dollars, and the dollar index, all in one place.' },
  { icon: '🔔', title: 'Alerts and portfolio', text: 'Get told when a setup appears, and track your buys with live profit and loss on the chart.' },
]

/** Branded loading screen shown while the site connects to the server and its database (the free server can need up to half a minute to wake). */
export default function Splash({ attempt = 0 }: { attempt?: number }) {
  const [tip, setTip] = useState(0)
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const a = window.setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3800)
    const b = window.setInterval(() => setSecs((s) => s + 1), 1000)
    return () => { window.clearInterval(a); window.clearInterval(b) }
  }, [])
  const t = TIPS[tip]
  const status = secs < 5 ? 'Connecting to the server…'
    : secs < 20 ? 'Waking up the server and the database…'
    : 'Still starting. The first visit after a quiet period can take up to half a minute…'
  return (
    <div className="splash" role="status" aria-live="polite">
      <div className="splash-card">
        <div className="splash-chart" aria-hidden="true">
          <svg viewBox="0 0 220 110" width="220" height="110">
            {[[22, 70, 90, 10], [52, 60, 82, 12], [82, 66, 94, 10], [112, 46, 74, 12], [142, 38, 64, 12], [172, 22, 52, 12]].map(([x, top, bot, w], i) => (
              <g key={x} className="candle" style={{ animationDelay: `${i * 0.18}s` }}>
                <line x1={x + w / 2} x2={x + w / 2} y1={top - 8} y2={bot + 8} stroke="#2E8FB0" strokeWidth="2" strokeLinecap="round" />
                <rect x={x} y={top} width={w} height={bot - top} rx="2.5" fill={i % 3 === 2 ? '#4FB35E' : i % 2 ? '#1E8AA8' : '#3FB6C9'} />
              </g>
            ))}
            <path className="splash-arrow" d="M8 66 L48 44 L82 56 L122 30 L168 12 L204 4" fill="none" stroke="url(#sg)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <path className="splash-head" d="M214 2 L196 2 L206 16Z" fill="#B8E24C" />
            <defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#1E78B4" /><stop offset="1" stopColor="#B8E24C" /></linearGradient></defs>
          </svg>
        </div>
        <div className="splash-brand"><Brand height={38} /> <span>Stocks</span></div>
        <p className="splash-tag">Understand the market before you trade it.</p>
        <div className="splash-tip" key={tip}>
          <span className="splash-ico" aria-hidden="true">{t.icon}</span>
          <div><b>{t.title}</b><p>{t.text}</p></div>
        </div>
        <div className="splash-dots" aria-hidden="true">{TIPS.map((_, i) => <i key={i} className={i === tip ? 'on' : ''} />)}</div>
        <div className="splash-bar" aria-hidden="true"><i /></div>
        <p className="splash-status">{status}{attempt > 1 ? ` (try ${attempt})` : ''}</p>
        <p className="splash-foot">© {new Date().getFullYear()} LS Stocks &amp; Venustechnosoft</p>
      </div>
    </div>
  )
}
