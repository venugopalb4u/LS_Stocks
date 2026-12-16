import { ColorType, LineSeries, createChart, type UTCTimestamp } from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'
import { api, FieldErrors, type BacktestResult } from './api'
import { chartColors, type Theme } from './theme'
import { cls, pct, short } from './util'

const WEIGHTS = ['trend', 'rsi', 'macd', 'pivots', 'volume', 'news', 'sector'] as const
const DEFAULT_W: Record<string, string> = { trend: '0.20', rsi: '0.15', macd: '0.20', pivots: '0.15', volume: '0.10', news: '0.10', sector: '0.10' }

function CurveChart({ r, theme }: { r: BacktestResult; theme: Theme }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current) return
    const pal = chartColors(theme)
    const chart = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: pal.bg }, textColor: pal.text },
      grid: { vertLines: { color: pal.grid }, horzLines: { color: pal.grid } },
      rightPriceScale: { borderColor: pal.border }, timeScale: { borderColor: pal.border },
    })
    const mk = (vals: number[], color: string, title: string) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: 2, title, priceLineVisible: false })
      s.setData(r.curve.time.map((t, i) => ({ time: t as UTCTimestamp, value: vals[i] * 100 })))
    }
    mk(r.curve.buyhold, pal.muted, 'Buy & hold')
    mk(r.curve.strategy, pal.accent, 'Strategy')
    chart.timeScale().fitContent()
    return () => chart.remove()
  }, [r, theme])
  return <div ref={box} className="btchart" />
}

const num = (v?: number | null, d = 1) => (v === undefined || v === null ? '–' : v.toFixed(d))

export default function BacktestPage({ theme }: { theme: Theme }) {
  const [f, setF] = useState({ years: '5', threshold: '0.30', min_rr: '1.5', max_hold: '15', cost_pct: '0.15', symbols: '' })
  const [w, setW] = useState<Record<string, string>>(DEFAULT_W)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [fail, setFail] = useState('')
  const [busy, setBusy] = useState(false)
  const [r, setR] = useState<BacktestResult | null>(null)
  const [showTrades, setShowTrades] = useState(false)

  async function run() {
    setBusy(true); setErrs({}); setFail('')
    try {
      const symbols = f.symbols.split(/[\s,]+/).filter(Boolean)
      setR(await api.backtest({ ...f, symbols: symbols.length ? symbols : undefined, weights: w }))
    } catch (e) {
      if (e instanceof FieldErrors) setErrs(e.errors); else setFail((e as Error).message)
    } finally { setBusy(false) }
  }
  const inp = (k: keyof typeof f, label: string, hint?: string) => (
    <label className="field">
      <span className="flabel">{label}</span>
      <input className={errs[k] ? 'bad' : ''} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
      {errs[k] ? <span className="fielderr">{errs[k]}</span> : hint ? <span className="muted hint">{hint}</span> : null}
    </label>
  )
  const s = r?.summary

  return (
    <div className="page">
      <h2>Backtest</h2>
      <div className="muted">Replays the swing signal on past NSE data, day by day, without peeking ahead. BUY signals are entered at the next day's open and exited at stop, target, or after the maximum holding days.</div>

      <section className="box">
        <div className="grid2">
          {inp('years', 'Years of history', '1 to 10')}
          {inp('threshold', 'BUY threshold (score)', 'Live default 0.30')}
          {inp('min_rr', 'Minimum reward:risk', 'Live default 1.5')}
          {inp('max_hold', 'Maximum holding days', 'Then exit at the close')}
          {inp('cost_pct', 'Cost per side (%)', 'Brokerage, taxes, slippage')}
          {inp('symbols', 'Stocks (blank = your watchlist)', 'e.g. TCS, INFY, SBIN')}
        </div>
        <details>
          <summary className="muted">Factor weights (advanced)</summary>
          <div className="grid2 wgrid">
            {WEIGHTS.map((k) => (
              <label key={k} className="field"><span className="flabel">{k}</span>
                <input className={errs.weights ? 'bad' : ''} value={w[k]} onChange={(e) => setW({ ...w, [k]: e.target.value })} /></label>
            ))}
          </div>
          {errs.weights && <div className="fielderr">{errs.weights}</div>}
          <div className="muted hint">News is always neutral in a backtest (there is no news history), so its weight only lowers the scores.</div>
        </details>
        {errs.symbols && <div className="fielderr">{errs.symbols}</div>}
        {fail && <div className="banner">{fail}</div>}
        <div className="row">
          <button className="primary" disabled={busy} onClick={run}>{busy ? 'Running… (up to a minute)' : 'Run backtest'}</button>
          <button onClick={() => { setW(DEFAULT_W); setF({ ...f, threshold: '0.30', min_rr: '1.5', max_hold: '15', cost_pct: '0.15' }) }}>Reset to live settings</button>
        </div>
      </section>

      {r?.error && <div className="banner">{r.error}</div>}
      {r && s && (
        <>
          {s.trades < 30 && <div className="warn">Only {s.trades} trades: too few to draw conclusions. Use more stocks or more years.</div>}
          <div className="stats">
            <div><span className="muted">Trades</span><b>{s.trades}</b></div>
            <div><span className="muted">Win rate</span><b>{num(s.win_rate)}%</b></div>
            <div><span className="muted">Avg trade</span><b className={cls(s.avg_return)}>{pct(s.avg_return ?? null)}</b></div>
            <div><span className="muted">Avg win / loss</span><b><span className="up">{pct(s.avg_win ?? null)}</span> / <span className="down">{pct(s.avg_loss ?? null)}</span></b></div>
            <div><span className="muted">Profit factor</span><b className={s.profit_factor && s.profit_factor > 1 ? 'up' : 'down'}>{num(s.profit_factor, 2)}</b></div>
            <div><span className="muted">Strategy return</span><b className={cls(s.strategy_return)}>{pct(s.strategy_return ?? null)}</b></div>
            <div><span className="muted">Buy & hold</span><b className={cls(s.buyhold_return)}>{pct(s.buyhold_return ?? null)}</b></div>
            <div><span className="muted">Max drawdown</span><b>{pct(s.max_drawdown ?? null)} <small className="muted">vs {pct(s.buyhold_drawdown ?? null)}</small></b></div>
            <div><span className="muted">Avg hold</span><b>{num(s.avg_days)} days</b></div>
            <div><span className="muted">Exits</span><b className="small">{Object.entries(s.exits ?? {}).map(([k, v]) => `${k} ${v}`).join(' · ')}</b></div>
          </div>
          <div className="muted hint">Returns are the average of the stocks tested, each fully invested only while it holds a trade (100 = starting value).</div>
          <CurveChart r={r} theme={theme} />

          <h3>By stock</h3>
          <table className="grid rank"><thead><tr><th>Stock</th><th>Trades</th><th>Win rate</th><th>Strategy</th><th>Buy & hold</th><th>Max drawdown</th><th>Time in market</th></tr></thead>
            <tbody>{r.per_stock.map((p) => (
              <tr key={p.symbol} style={{ cursor: 'default' }}><td><b>{short(p.symbol)}</b></td>
                {p.error ? <td colSpan={6} className="down">{p.error}</td> : <>
                  <td>{p.trades}</td><td>{num(p.win_rate)}%</td>
                  <td className={cls(p.strategy_return)}>{pct(p.strategy_return)}</td><td className={cls(p.buyhold_return)}>{pct(p.buyhold_return)}</td>
                  <td>{pct(p.max_drawdown)}</td><td>{p.time_in_market}%</td></>}
              </tr>))}</tbody></table>

          <h3>Which factors helped?</h3>
          <div className="muted">Average trade result when a factor was clearly bullish (score 0.3 or more) at entry, compared with when it wasn't. Use it to decide which weights to raise or cut.</div>
          <table className="grid rank"><thead><tr><th>Factor</th><th>Bullish: trades</th><th>Win rate</th><th>Avg trade</th><th>Otherwise: trades</th><th>Win rate</th><th>Avg trade</th></tr></thead>
            <tbody>{r.factors.map((x) => (
              <tr key={x.factor} style={{ cursor: 'default' }}><td style={{ textTransform: 'capitalize' }}>{x.factor}</td>
                <td>{x.bullish.n}</td><td>{num(x.bullish.win)}%</td><td className={cls(x.bullish.avg)}>{pct(x.bullish.avg)}</td>
                <td>{x.other.n}</td><td>{num(x.other.win)}%</td><td className={cls(x.other.avg)}>{pct(x.other.avg)}</td></tr>))}</tbody></table>

          <button onClick={() => setShowTrades(!showTrades)}>{showTrades ? 'Hide' : 'Show'} the last {r.trades.length} trades</button>
          {showTrades && (
            <table className="grid rank"><thead><tr><th>Stock</th><th>Entry</th><th>Exit</th><th>Buy at</th><th>Sold at</th><th>Why</th><th>Days</th><th>Result</th></tr></thead>
              <tbody>{[...r.trades].reverse().map((t, i) => (
                <tr key={i} style={{ cursor: 'default' }}><td>{short(t.symbol)}</td><td>{t.entry_date}</td><td>{t.exit_date}</td><td>{t.entry}</td><td>{t.exit}</td>
                  <td>{t.reason}</td><td>{t.days}</td><td className={cls(t.return_pct)}>{pct(t.return_pct)}</td></tr>))}</tbody></table>
          )}
          <ul className="muted notes">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </>
      )}
    </div>
  )
}
