import { useEffect, useState } from 'react'
import { api, type Analysis, type NewsResp, type Signal, type StockRatings } from './api'
import { CallRow } from './RatingsPage'
import Badge from './Badge'
import { cls, fmt, pct } from './util'

function SignalCard({ title, s, long }: { title: string; s: Signal; long?: boolean }) {
  const lv = s.levels
  return (
    <div className="card">
      <div className="cardhead">
        <b>{title}</b> <Badge s={s} long={long} />
        <span className="muted"> score {s.score > 0 ? '+' : ''}{s.score} · {s.confidence}% of weight agrees · {s.horizon}</span>
      </div>
      {lv && !long && (
        <div className="lvls">
          <span>Entry <b>{fmt(lv.entry)}</b></span>
          <span className="down">Stop <b>{fmt(lv.stop)}</b></span>
          <span className="up">Target <b>{fmt(lv.target)}</b></span>
          <span>R:R <b>{lv.rr ?? '–'}</b></span>
        </div>
      )}
      {lv && long && lv.accumulate_zone && (
        <div className="lvls">
          <span className="up">Accumulate zone <b>{fmt(lv.accumulate_zone[0])} – {fmt(lv.accumulate_zone[1])}</b></span>
          <span className="down">Invalidation <b>{fmt(lv.invalidation)}</b></span>
          <span className="up">12-mo target <b>{fmt(lv.target)}</b></span>
        </div>
      )}
      {s.warnings.map((w) => <div key={w} className="warn">⚠ {w}</div>)}
      <table className="factors"><tbody>
        {s.factors.map((f) => (
          <tr key={f.name}>
            <td className="fname">{f.name}</td>
            <td className="fbar"><span className={`bar ${f.score >= 0 ? 'pos' : 'neg'}`} style={{ width: `${Math.abs(f.score) * 50}%`, [f.score >= 0 ? 'left' : 'right']: '50%' }} /></td>
            <td className="ftext">{f.text}</td>
          </tr>
        ))}
      </tbody></table>
    </div>
  )
}

export default function SignalPanel({ symbol, a, err }: { symbol: string; a: Analysis | null; err: string }) {
  const [tab, setTab] = useState<'signals' | 'ratings' | 'news' | 'events' | 'sector'>('signals')
  const [rt, setRt] = useState<StockRatings | null>(null)
  const [news, setNews] = useState<NewsResp | null>(null)

  useEffect(() => {
    setNews(null); setRt(null)
    let off = false
    api.stockRatings(symbol).then((x) => !off && setRt(x)).catch(() => {})
    api.news(symbol).then((x) => !off && setNews(x)).catch(() => {})
    return () => { off = true }
  }, [symbol])

  return (
    <div className="panel">
      <div className="seg tabs">
        {(['signals', 'ratings', 'news', 'events', 'sector'] as const).filter((t) => t !== 'sector' || a?.sector).map((t) => (
          <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>
      {err && <div className="banner">{err}</div>}
      {!a && !err && <div className="muted pad">Analysing…</div>}
      {a && tab === 'signals' && (
        <div className="cards">
          <SignalCard title="Swing" s={a.swing} />
          <SignalCard title="Long-term" s={a.long_term} long />
        </div>
      )}
      {tab === 'ratings' && (
        <div className="pad">
          {!rt && <div className="muted">Reading brokerage calls from the news…</div>}
          {rt && rt.items.length === 0 && <div className="muted">No brokerage rating found in the recent headlines for this stock.</div>}
          {rt && rt.items.length > 0 && (
            <>
              <div className="ratesum">
                <span className="rtag buy">Buy {rt.counts.Buy}</span><span className="rtag hold">Hold {rt.counts.Hold}</span><span className="rtag sell">Sell {rt.counts.Sell}</span>
                {rt.avg_target && <span className="muted">Average target <b>₹{rt.avg_target.toLocaleString('en-IN')}</b></span>}
                {rt.avg_upside !== null && <span className="muted">Average upside <b className={rt.avg_upside >= 0 ? 'up' : 'down'}>{rt.avg_upside >= 0 ? '+' : ''}{rt.avg_upside}%</b></span>}
              </div>
              <ul className="calls">{rt.items.map((c) => <CallRow key={c.link + c.broker} c={c} showStock={false} />)}</ul>
              <div className="muted callsrc">Read from recent news headlines; a guide, not advice.</div>
            </>
          )}
        </div>
      )}
      {tab === 'news' && (
        <div className="pad">
          {news && <div className="muted">Sentiment: <b className={cls(news.summary.score)}>{news.summary.label} ({news.summary.score})</b> from {news.summary.count} headlines (last 14 days)</div>}
          <ul className="news">
            {news?.items.map((n) => (
              <li key={n.link}>
                <span className={`dot ${cls(n.sentiment)}`}>●</span>
                <a href={n.link} target="_blank" rel="noreferrer">{n.title}</a>
                <div className="muted">{n.source} · {new Date(n.published).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div>
              </li>
            ))}
            {news && news.items.length === 0 && <li className="muted">No recent headlines found.</li>}
          </ul>
        </div>
      )}
      {a && tab === 'events' && (
        <div className="pad">
          {a.events.length === 0 && <div className="muted">No upcoming or recent events found.</div>}
          <ul className="events">
            {a.events.map((e) => (
              <li key={e.type + e.date}>
                <b>{e.title}</b> <span className={`tag ${e.impact}`}>{e.impact}</span>
                <div className="muted">{e.date} · {e.days_until > 0 ? `in ${e.days_until} days` : e.days_until === 0 ? 'today' : `${-e.days_until} days ago`}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {a && a.sector && tab === 'sector' && (
        <div className="pad">
          <div><b>{a.sector.sector}</b> <span className="muted">(sector proxy: Nifty sector index)</span></div>
          <table className="rets"><thead><tr><th></th><th>1D</th><th>1W</th><th>1M</th><th>3M</th></tr></thead><tbody>
            {([['Stock', a.sector.stock], [a.sector.sector, a.sector.sector_returns], ['Nifty 50', a.sector.nifty]] as const).map(([n, r]) => (
              <tr key={n}><td>{n}</td>{(['1d', '1w', '1m', '3m'] as const).map((k) => <td key={k} className={cls(r[k])}>{pct(r[k])}</td>)}</tr>
            ))}
          </tbody></table>
          <div className="muted">Sector vs Nifty (1W): <b className={cls(a.sector.sector_vs_nifty_1w)}>{pct(a.sector.sector_vs_nifty_1w)}</b> · Stock vs sector (1M): <b className={cls(a.sector.stock_vs_sector_1m)}>{pct(a.sector.stock_vs_sector_1m)}</b></div>
        </div>
      )}
    </div>
  )
}
