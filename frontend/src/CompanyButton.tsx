import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api, type Analysis, type Company, type Slice, type Upcoming } from './api'
import { readStructure, type Structure } from './structure'
import { useBackClose } from './backNav'
import Icon from './Icon'
import { isUs, short } from './util'

type Tab = 'about' | 'money' | 'quarters' | 'rating'
const n1 = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? '–' : n.toLocaleString('en-IN', { maximumFractionDigits: d }))
const pct = (n: number | null | undefined) => (n === null || n === undefined ? '–' : `${n > 0 ? '+' : ''}${n}%`)
const PIE = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#64748b']

/** Grouped bars: one group per period, one bar per series. Values print above the bars; hover (or tap) a group for its details. Upcoming periods are drawn hollow. */
function Bars({ years, series, unit, sub, upcoming, tips }: { years: string[]; series: { name: string; color: string; vals: (number | null)[] }[]; unit: string; sub?: string[]; upcoming?: boolean[]; tips?: ReactNode[] }) {
  const W = 420, H = sub ? 206 : 190, L = 6, B = sub ? 38 : 24, T = 18
  const [hot, setHot] = useState<number | null>(null)
  const all = series.flatMap((s) => s.vals).filter((v): v is number => v !== null)
  if (!all.length) return <div className="muted">No figures</div>
  const hi = Math.max(0, ...all), lo = Math.min(0, ...all), span = hi - lo || 1
  const y = (v: number) => T + ((hi - v) / span) * (H - T - B)
  const gw = (W - L) / years.length, bw = Math.min(34, (gw - 14) / series.length)
  return (
    <figure className="cochart" onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHot(null) }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.name).join(' and ') + ' by period'}>
        <line x1={L} x2={W} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        {years.map((yr, i) => {
          const x0 = L + i * gw + (gw - bw * series.length) / 2
          const up = !!upcoming?.[i]
          return (
            <g key={yr + i} className={hot === i ? 'cohot' : ''}>
              {hot === i && <rect x={L + i * gw + 1} y={2} width={gw - 2} height={H - 4} rx={6} fill="var(--blue-soft)" />}
              {series.map((s, k) => {
                const v = s.vals[i]
                if (v === null) return null
                const top = Math.min(y(v), y(0)), h = Math.max(1, Math.abs(y(v) - y(0)))
                return (
                  <g key={s.name}>
                    <rect x={x0 + k * bw} y={top} width={bw - 3} height={h} rx={3} fill={s.color} fillOpacity={up ? 0.18 : 1} stroke={up ? s.color : 'none'} strokeDasharray={up ? '4 3' : undefined} strokeWidth={up ? 1.5 : 0} />
                    <text x={x0 + k * bw + (bw - 3) / 2} y={v >= 0 ? top - 4 : top + h + 11} textAnchor="middle" fontSize="9.5" fill="var(--muted)">{up ? '~' : ''}{n1(v, 0)}</text>
                  </g>
                )
              })}
              <text x={L + i * gw + gw / 2} y={H - (sub ? 21 : 7)} textAnchor="middle" fontSize="12" fontWeight={sub ? 700 : 400} fill="var(--text)">{yr}</text>
              {sub && <text x={L + i * gw + gw / 2} y={H - 7} textAnchor="middle" fontSize="9.5" fill="var(--muted)">{sub[i]}</text>}
              {series.every((s) => s.vals[i] === null) && <text x={L + i * gw + gw / 2} y={y(0) - 6} textAnchor="middle" fontSize="9.5" fill="var(--muted)">not listed</text>}
              {/* a transparent target over the whole group: easy to hover with a mouse and to tap on a phone */}
              <rect x={L + i * gw} y={0} width={gw} height={H} fill="transparent" style={{ cursor: tips?.[i] ? 'pointer' : 'default' }}
                onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHot(i) }} onClick={() => setHot(hot === i ? null : i)} />
            </g>
          )
        })}
      </svg>
      {hot !== null && tips?.[hot] && (
        <div className="cotip" role="status" style={{ left: `${Math.min(86, Math.max(14, ((L + hot * gw + gw / 2) / W) * 100))}%` }}>{tips[hot]}</div>
      )}
      <figcaption>{series.map((s) => <span key={s.name} className="colegend"><i style={{ background: s.color }} />{s.name}</span>)}{upcoming?.some(Boolean) && <span className="colegend"><i className="cohollow" />Expected</span>}<span className="muted"> · {unit}</span></figcaption>
    </figure>
  )
}

/** A donut with its values listed beside it, so colour is never the only way to tell the slices apart. */
function Pie({ title, data, suffix = '%', note }: { title: string; data: Slice[]; suffix?: string; note?: string }) {
  const tot = data.reduce((a, s) => a + s.value, 0) || 1
  const R = 52, C = 2 * Math.PI * R
  let off = 0
  return (
    <figure className="copie">
      <b>{title}</b>
      <div className="copiebody">
        <svg viewBox="0 0 140 140" role="img" aria-label={title}>
          <g transform="rotate(-90 70 70)">
            {data.map((s, i) => {
              const len = (s.value / tot) * C
              const el = <circle key={s.name} cx="70" cy="70" r={R} fill="none" stroke={PIE[i % PIE.length]} strokeWidth="22" strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-off}><title>{`${s.name}: ${n1(s.value)}${suffix}`}</title></circle>
              off += len
              return el
            })}
          </g>
        </svg>
        <ul>{data.map((s, i) => <li key={s.name}><i style={{ background: PIE[i % PIE.length] }} />{s.name}<b>{n1(s.value)}{suffix}</b></li>)}</ul>
      </div>
      {note && <figcaption className="muted">{note}</figcaption>}
    </figure>
  )
}

type Verdict = 'good' | 'average' | 'bad' | 'unknown'
/** One plain stance from the business rating (is it a good company?) and the chart (is now a good time?). */
function stance(biz: Verdict, st: Structure | null, sw: Analysis['swing'] | null): { text: string; cls: 'buy' | 'watch' | 'sell'; why: string } {
  const bad = !!st && (st.trend === 'down' || st.call === 'AVOID' || st.call === 'SELL') || sw?.action === 'SELL'
  const good = !!st && st.trend === 'up' && (st.call === 'BUY_PULLBACK' || st.call === 'HOLD') && sw?.action !== 'SELL'
  const tech = good ? 'the chart is in an uptrend' : bad ? 'the chart is weak' : 'the chart is sideways or undecided'
  if (biz === 'good') {
    if (good) return { text: st!.call === 'BUY_PULLBACK' ? 'Buy on pull-back / Accumulate' : 'Hold / Accumulate on dips', cls: 'buy', why: `A good business and ${tech}: add in small parts on dips, not in one go.` }
    if (bad) return { text: 'Hold, accumulate only near support', cls: 'watch', why: `A good business but ${tech}: wait for the price to settle near support before adding.` }
    return { text: 'Accumulate gradually', cls: 'buy', why: `A good business and ${tech}: build the position slowly.` }
  }
  if (biz === 'average') {
    if (good) return { text: 'Hold', cls: 'watch', why: `An average business and ${tech}: keep it, but do not add heavily.` }
    if (bad) return { text: 'Reduce on rallies', cls: 'sell', why: `An average business and ${tech}: use rallies to trim.` }
    return { text: 'Hold / Wait', cls: 'watch', why: `An average business and ${tech}: no strong reason to act.` }
  }
  if (biz === 'bad') {
    if (good) return { text: 'Trade only, tight stop', cls: 'watch', why: `A weak business although ${tech}: treat it as a short trade with a stop, not as an investment.` }
    return { text: bad ? 'Avoid / Exit' : 'Avoid', cls: 'sell', why: `A weak business and ${tech}: better left alone.` }
  }
  return { text: good ? 'Chart is positive' : bad ? 'Chart is weak' : 'Wait', cls: good ? 'buy' : bad ? 'sell' : 'watch', why: `Company numbers are not available, so this follows the chart only: ${tech}.` }
}

const when = (iso: string | null) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '–')
type QRow = NonNullable<Company['quarterly']>['rows'][number]

/** What the hover / tap box shows for one quarter. */
function quarterTip(q: QRow, up: Upcoming | null, unit: string): ReactNode {
  const head = <b>{q.qn ? `Q${q.qn} · ` : ''}{q.span}</b>
  if (q.missing) return <>{head}<div className="muted">The data source has no figures for this quarter.</div></>
  if (q.upcoming && up) {
    const c = up.currency
    return (
      <>
        {head}<span className="cotag">Result expected</span>
        <div>Date: <b>{when(up.date)}</b>{up.days !== null ? ` (${up.days >= 0 ? `in ${up.days} days` : `${-up.days} days ago`})` : ''}<span className="muted">{up.source === 'calendar' ? ' · tentative' : ' · latest legal date'}</span></div>
        {up.eps.avg !== null && <div>Expected EPS: <b>{c}{up.eps.avg.toFixed(2)}</b>{up.eps.low !== null && up.eps.high !== null && up.eps.low !== up.eps.high ? ` (${up.eps.low.toFixed(2)} to ${up.eps.high.toFixed(2)})` : ''}{up.eps_year_ago ? ` · a year ago ${c}${up.eps_year_ago.toFixed(2)}` : ''}</div>}
        {q.revenue !== null && <div>Expected sales: <b>{n1(q.revenue, 0)}</b> {unit}{q.rev_yoy !== null ? ` (${pct(q.rev_yoy)} on a year ago)` : ''}</div>}
        {q.net_income !== null && <div>Profit about <b>{n1(q.net_income, 0)}</b> {unit} <span className="muted">(estimate × shares)</span></div>}
        <div>Dividend: {up.dividend.next_ex_date ? <b>ex-date {when(up.dividend.next_ex_date)}</b> : <span className="muted">none announced yet</span>}{up.dividend.history.length ? ` · last ${c}${up.dividend.history[up.dividend.history.length - 1].amount} on ${when(up.dividend.history[up.dividend.history.length - 1].date)}` : ''}</div>
        <div className="muted">Analyst estimates change until the day.</div>
      </>
    )
  }
  return (
    <>
      {head}<span className="cotag done">Reported</span>
      <div>Sales <b>{n1(q.revenue, 0)}</b> · Net profit <b>{n1(q.net_income, 0)}</b> {unit}</div>
      {q.op_margin !== null && <div>Operating margin {q.op_margin}% · net margin {q.net_margin ?? '–'}%</div>}
      <div>Year on year: sales <b className={(q.rev_yoy ?? 0) >= 0 ? 'up' : 'down'}>{pct(q.rev_yoy)}</b>, profit <b className={(q.profit_yoy ?? 0) >= 0 ? 'up' : 'down'}>{pct(q.profit_yoy)}</b></div>
      <div>Against the quarter before: sales {pct(q.rev_qoq)}, profit {pct(q.profit_qoq)}</div>
    </>
  )
}

/** The next result: the tentative date, what analysts expect, and the dividend picture. */
function UpcomingCard({ up, unit, row }: { up: Upcoming; unit: string; row: QRow | undefined }) {
  const c = up.currency
  const dv = up.dividend
  const last = dv.history[dv.history.length - 1]
  return (
    <section className="coup" aria-label="Next result">
      <div className="couphead">
        <div><span className="muted">Next result{row ? ` · ${row.qn ? `Q${row.qn} ` : ''}${row.span}` : ''}</span><b className="coupdate">{when(up.date)}</b></div>
        {up.days !== null && <span className={`anbadge ${up.days <= 7 ? 'watch' : 'buy'}`}>{up.days > 0 ? `in ${up.days} days` : up.days === 0 ? 'today' : `${-up.days} days ago`}</span>}
        <span className="cotag">{up.source === 'calendar' ? 'Tentative date' : 'Latest legal date'}</span>
      </div>
      <div className="muted coupnote">{up.source === 'calendar' ? "From the data provider's calendar. Companies confirm the board meeting date a few days before." : 'No date is listed yet. Indian listed companies must report within 45 days of the quarter end.'}</div>
      <div className="coupgrid">
        <div><span className="muted">Expected EPS</span><b>{up.eps.avg === null ? '–' : `${c}${up.eps.avg.toFixed(2)}`}</b><small className="muted">{up.eps.low !== null && up.eps.high !== null && up.eps.low !== up.eps.high ? `range ${up.eps.low.toFixed(2)} to ${up.eps.high.toFixed(2)}` : up.eps_year_ago ? `a year ago ${c}${up.eps_year_ago.toFixed(2)}` : ''}{up.eps_growth !== null && up.eps_growth !== undefined ? ` · ${pct(Math.round(up.eps_growth * 1000) / 10)}` : ''}</small></div>
        <div><span className="muted">Expected sales</span><b>{up.revenue.avg === null ? '–' : n1(up.revenue.avg, 0)}</b><small className="muted">{unit}{up.rev_growth !== null && up.rev_growth !== undefined ? ` · ${pct(Math.round(up.rev_growth * 1000) / 10)} on a year ago` : ''}</small></div>
        <div><span className="muted">Profit (approx.)</span><b>{up.profit_estimate === null ? '–' : n1(up.profit_estimate, 0)}</b><small className="muted">EPS estimate × shares</small></div>
        <div><span className="muted">Analysts</span><b>{up.analysts ?? '–'}</b><small className="muted">{up.analysts === 1 ? 'only one estimate: treat with care' : 'giving estimates'}</small></div>
      </div>
      <div className="coupdiv">
        <b>Dividend</b>
        <span>{dv.next_ex_date ? <>Next ex-date <b>{when(dv.next_ex_date)}</b>{dv.next_pay_date ? `, paid ${when(dv.next_pay_date)}` : ''}</> : 'Nothing announced yet: companies usually declare it with the result.'}</span>
        <span className="muted">{last ? `Last ${c}${last.amount} (ex-date ${when(last.date)})` : ''}{dv.annual_rate ? ` · ${c}${dv.annual_rate} a year` : ''}{dv.yield_pct ? ` · yield ${dv.yield_pct}%` : ''}{dv.payout_pct ? ` · pays out ${dv.payout_pct}% of profit` : ''}</span>
        {dv.history.length > 0 && <span className="muted">Past payouts: {dv.history.map((h) => `${c}${h.amount} (${when(h.date)})`).join(', ')}</span>}
      </div>
    </section>
  )
}

const sym = (s: string) => (isUs(s) ? '$' : '₹')
const fx = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** The chart side of the call: today's trend, the swing (weeks) and long-term (months to years) readings, and one overall stance. */
function TrendBlock({ biz, tech, symbol }: { biz: Verdict; tech: { st: Structure | null; an: Analysis | null }; symbol: string }) {
  const { st, an } = tech
  const cur = sym(symbol)
  const sw = an?.swing ?? null, lt = an?.long_term ?? null
  const cls = (a?: string) => (a === 'BUY' ? 'buy' : a === 'SELL' ? 'sell' : 'watch')
  if (!st && !an) return <div className="muted">Not enough price history to read the trend.</div>
  const trend = st ? (st.trend === 'up' ? 'Uptrend' : st.trend === 'down' ? 'Downtrend' : 'Sideways') : null
  const full = !!an // the buy / hold calls belong to full-access accounts, like the rest of the app's verdicts
  const s = full ? stance(biz, st, sw) : null
  return (
    <>
      {s && (
        <div className={`costance ${s.cls}`}>
          <span className="muted">Overall stance (business quality + chart)</span>
          <b>{s.text}</b>
          <span>{s.why}</span>
        </div>
      )}
      <div className="cotrends">
        {st && (
          <div>
            <span className="muted">Current trend · daily, 6 months</span>
            <b className={st.trend === 'up' ? 'up' : st.trend === 'down' ? 'down' : ''}>{trend}</b>
            <small>{st.headline}</small>
          </div>
        )}
        <div>
          <span className="muted">Swing trend · {sw?.horizon ?? 'days to weeks'}</span>
          {sw ? <><span className={`anbadge ${cls(sw.action)}`}>{sw.action === 'WATCH' ? 'HOLD / WAIT' : sw.action}</span>
            <small>{sw.levels ? `Entry ${cur}${fx(sw.levels.entry)}${sw.levels.stop ? ` · stop ${cur}${fx(sw.levels.stop)}` : ''} · target ${cur}${fx(sw.levels.target)}` : `score ${sw.score >= 0 ? '+' : ''}${sw.score.toFixed(2)}`}</small></>
            : <small className="muted">{full ? 'Not available' : 'Part of full access'}</small>}
        </div>
        <div>
          <span className="muted">Long-term trend · {lt?.horizon ?? 'months to years'}</span>
          {lt ? <><span className={`anbadge ${cls(lt.action)}`}>{lt.label ?? lt.action}</span>
            <small>{lt.levels?.accumulate_zone ? (lt.levels.accumulate_zone[0] === lt.levels.accumulate_zone[1] ? `Accumulate near ${cur}${fx(lt.levels.accumulate_zone[0])}` : `Accumulate between ${cur}${fx(lt.levels.accumulate_zone[0])} and ${cur}${fx(lt.levels.accumulate_zone[1])}`) : `${lt.confidence}% of the measures agree`}</small></>
            : <small className="muted">{full ? 'Not available' : 'Part of full access'}</small>}
        </div>
      </div>
      {st && st.plan && <div className="muted cotrendnote">Chart plan: entry zone {cur}{fx(st.plan.entryLow)} to {cur}{fx(st.plan.entryHigh)}, stop {cur}{fx(st.plan.stop)}, target {cur}{fx(st.plan.target)} (about {st.plan.rr.toFixed(1)} to 1 reward to risk).</div>}
      {!full && <div className="muted cotrendnote">The buy / hold stance and the swing and long-term calls are part of full access. The trend above is a plain reading of the chart.</div>}
    </>
  )
}

/** "Company": who the company is, who owns it, three years of results as graphs and pies, a performance rating and a growth read. */
export default function CompanyButton({ symbol, className = 'tbtn' }: { symbol: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('about')
  const [tech, setTech] = useState<{ st: Structure | null; an: Analysis | null } | undefined>() // undefined: loading
  const [more, setMore] = useState(false)
  const [d, setD] = useState<Company | null | undefined>() // undefined: loading
  useBackClose(open, () => setOpen(false))
  useEffect(() => { setOpen(false) }, [symbol])
  useEffect(() => {
    if (!open) return
    setTab('about'); setMore(false); setD(undefined)
    let live = true
    api.company(symbol).then((r) => { if (live) setD(r) }).catch(() => { if (live) setD(null) })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('keydown', key, true)
    return () => { live = false; document.removeEventListener('keydown', key, true) }
  }, [open, symbol])

  // the chart and indicator reading is fetched only when the rating tab is opened
  useEffect(() => {
    if (!open || tab !== 'rating' || !d) return
    let live = true
    setTech(undefined)
    Promise.all([
      api.candles(symbol, '1d').then((c) => readStructure(c, Number(localStorage.getItem('ls-zz-mult')) || 2.5)).catch(() => null),
      api.analysis(symbol).catch(() => null), // refused in education mode
    ]).then(([st, an]) => { if (live) setTech({ st, an }) })
    return () => { live = false }
  }, [open, tab, d, symbol])

  const p = d?.profile, m = d?.metrics, r = d?.rating
  const yrs = d?.years ?? []
  const where = [p?.city, p?.state, p?.country].filter(Boolean).join(', ')
  const vcls = r?.verdict === 'good' ? 'buy' : r?.verdict === 'bad' ? 'sell' : 'watch'
  const verdict = r?.verdict === 'good' ? 'Good performer' : r?.verdict === 'bad' ? 'Weak performer' : r?.verdict === 'average' ? 'Average performer' : 'Not enough data'

  return (
    <>
      <button className={`${className} analbtn`} onClick={() => setOpen(true)} title="Company: profile, owners, three years of sales, profit and debt, a performance rating and a growth read">
        <Icon name="building" size={15} /><span className="tbl show">Company</span>
      </button>
      {open && createPortal(
        <div className="modalback" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setOpen(false) }}>
          <div className="modalbox anbox cobox" role="dialog" aria-label="Company" onPointerDown={(e) => e.stopPropagation()}>
            <div className="modalhead"><b>Company · {d?.name ?? short(symbol)}</b><button className="iconbtn sm" title="Close" onClick={() => setOpen(false)}>×</button></div>
            <div className="anbody">
              <div className="antabs" role="tablist" aria-label="Company sections">
                {([['about', 'About'], ['money', 'Sales, profit and debt'], ['quarters', 'Quarterly results'], ['rating', 'Rating and growth path']] as const).map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
                ))}
              </div>
              {d === undefined && <div className="muted">Reading the company's reports…</div>}
              {d === null && <div className="fielderr">Company details are not available for this symbol.</div>}
              {d && tab === 'about' && p && (
                <>
                  <div className="cofacts">
                    {where && <div><span className="muted">Head office</span><b>{where}</b></div>}
                    {p.founded && <div><span className="muted">Started</span><b>{p.founded}</b></div>}
                    {p.sector && <div><span className="muted">Sector</span><b>{p.sector}</b></div>}
                    {p.industry && <div><span className="muted">Industry</span><b>{p.industry}</b></div>}
                    {p.employees ? <div><span className="muted">Employees</span><b>{p.employees.toLocaleString('en-IN')}</b></div> : null}
                    {m?.market_cap ? <div><span className="muted">Market value</span><b>{d.currency_unit.startsWith('₹') ? `₹${n1(m.market_cap, 0)} crore` : `${n1(m.market_cap, 0)} ${d.currency_unit}`}</b></div> : null}
                    {p.website && <div><span className="muted">Website</span><b><a href={p.website} target="_blank" rel="noopener noreferrer">{p.website.replace(/^https?:\/\/(www\.)?/, '')}</a></b></div>}
                  </div>
                  {p.summary ? <><h4 className="coh">What the company does</h4><p className={`cotext ${more ? '' : 'clamp'}`}>{p.summary}</p>{p.summary.length > 420 && <button className="colink" onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read more'}</button>}</> : <div className="muted">No company profile was found.</div>}
                  {d.holders && <Pie title="Who owns it" data={d.holders} note="Promoters and insiders are the founders and their families or the group that controls the company. Institutions are funds and insurers." />}
                  {p.officers.length > 0 && (
                    <>
                      <h4 className="coh">Leadership</h4>
                      <ul className="coofficers">{p.officers.map((o) => <li key={o.name}><b>{o.name}</b><span className="muted"> · {o.title}</span></li>)}</ul>
                    </>
                  )}
                </>
              )}
              {d && tab === 'money' && (
                yrs.length < 2 ? <div className="muted">The yearly results for this company are not available.</div> : (
                  <>
                    <div className="cocards">
                      <div><span className="muted">Sales growth a year</span><b className={(m?.revenue_cagr ?? 0) >= 0 ? 'up' : 'down'}>{pct(m?.revenue_cagr)}</b><small className="muted">CAGR, {m?.span_years} years</small></div>
                      <div><span className="muted">Profit growth a year</span><b className={(m?.profit_cagr ?? 0) >= 0 ? 'up' : 'down'}>{pct(m?.profit_cagr)}</b><small className="muted">CAGR, {m?.span_years} years</small></div>
                      <div><span className="muted">Profit margin</span><b>{m?.net_margin === null || m?.net_margin === undefined ? '–' : `${m.net_margin}%`}</b><small className="muted">latest year</small></div>
                      <div><span className="muted">Debt to equity</span><b>{m?.debt_to_equity === null || m?.debt_to_equity === undefined ? '–' : `${m.debt_to_equity}%`}</b><small className="muted">latest year</small></div>
                    </div>
                    <h4 className="coh">Sales and net profit</h4>
                    <Bars years={yrs.map((y) => `FY${y.year}`)} unit={d.currency_unit} series={[{ name: 'Sales', color: '#2563eb', vals: yrs.map((y) => y.revenue) }, { name: 'Net profit', color: '#16a34a', vals: yrs.map((y) => y.net_income) }]} />
                    {yrs.some((y) => y.debt !== null) && (
                      <>
                        <h4 className="coh">Debt and shareholders' money</h4>
                        <Bars years={yrs.map((y) => `FY${y.year}`)} unit={d.currency_unit} series={[{ name: 'Debt', color: '#dc2626', vals: yrs.map((y) => y.debt) }, { name: "Shareholders' equity", color: '#7c3aed', vals: yrs.map((y) => y.equity) }]} />
                      </>
                    )}
                    <div className="copies">
                      {d.sales_split && <Pie title="Where each 100 of sales went (latest year)" data={d.sales_split} note="What is left after costs, interest and tax is the net profit." />}
                      {d.capital && <Pie title="How it is funded (latest year)" data={d.capital} suffix="" note={`In ${d.currency_unit}. More debt than equity means more risk in a slowdown.`} />}
                    </div>
                    <table className="antable cotable">
                      <thead><tr><th /> {yrs.map((y) => <th key={y.year}>FY{y.year}</th>)}</tr></thead>
                      <tbody>
                        {([['Sales', 'revenue'], ['Net profit', 'net_income'], ['Operating profit', 'operating_income'], ['Cash from business', 'ocf'], ['Debt', 'debt']] as const).map(([l, k]) => (
                          <tr key={k}><td>{l}</td>{yrs.map((y) => <td key={y.year}>{n1(y[k], 0)}</td>)}</tr>
                        ))}
                        <tr><td>Profit margin</td>{yrs.map((y) => <td key={y.year}>{y.net_margin === null ? '–' : `${y.net_margin}%`}</td>)}</tr>
                      </tbody>
                    </table>
                    <div className="muted anfoot">Amounts in {d.currency_unit}, financial years ending March (Indian companies). CAGR is the steady yearly growth that turns the first year into the last.</div>
                  </>
                )
              )}
              {d && tab === 'quarters' && (
                !d.quarterly ? <div className="muted">Quarterly results are not available for this company.</div> : (
                  <>
                    {d.quarterly.ytd && (
                      <div className="cocards">
                        <div><span className="muted">{d.quarterly.ytd.fy} so far</span><b>{d.quarterly.ytd.quarters} of {d.quarterly.ytd.of}</b><small className="muted">quarters reported</small></div>
                        <div><span className="muted">Sales, {d.quarterly.ytd.fy} so far</span><b>{n1(d.quarterly.ytd.revenue, 0)}</b><small className={(d.quarterly.ytd.rev_yoy ?? 0) >= 0 ? 'up' : 'down'}>{d.quarterly.ytd.rev_yoy === null || d.quarterly.ytd.rev_yoy === undefined ? <span className="muted">no year-ago figure</span> : `${pct(d.quarterly.ytd.rev_yoy)} on last year`}</small></div>
                        <div><span className="muted">Net profit, {d.quarterly.ytd.fy} so far</span><b>{n1(d.quarterly.ytd.net_income, 0)}</b><small className={(d.quarterly.ytd.profit_yoy ?? 0) >= 0 ? 'up' : 'down'}>{d.quarterly.ytd.profit_yoy === null || d.quarterly.ytd.profit_yoy === undefined ? <span className="muted">no year-ago figure</span> : `${pct(d.quarterly.ytd.profit_yoy)} on last year`}</small></div>
                        <div><span className="muted">Latest quarter profit</span><b>{n1(d.quarterly.rows[d.quarterly.rows.length - 1].net_income, 0)}</b><small className={(d.quarterly.rows[d.quarterly.rows.length - 1].profit_yoy ?? 0) >= 0 ? 'up' : 'down'}>{d.quarterly.rows[d.quarterly.rows.length - 1].profit_yoy === null ? <span className="muted">no year-ago figure</span> : `${pct(d.quarterly.rows[d.quarterly.rows.length - 1].profit_yoy)} year on year`}</small></div>
                      </div>
                    )}
                    <h4 className="coh">Sales and net profit by quarter</h4>
                    <Bars years={d.quarterly.rows.map((q) => (q.qn ? `Q${q.qn}` : q.short))} sub={d.quarterly.rows.map((q) => (q.upcoming ? 'expected' : q.qn ? q.span.replace(' 20', ' ’') : ''))} upcoming={d.quarterly.rows.map((q) => q.upcoming)}
                      tips={d.quarterly.rows.map((q) => quarterTip(q, d.quarterly!.upcoming, d.currency_unit))} unit={d.currency_unit}
                      series={[{ name: 'Sales', color: '#2563eb', vals: d.quarterly.rows.map((q) => q.revenue) }, { name: 'Net profit', color: '#16a34a', vals: d.quarterly.rows.map((q) => q.net_income) }]} />
                    <div className="muted cohint">Hover over a bar (tap on a phone) for that quarter's details.</div>
                    {d.quarterly.upcoming && <UpcomingCard up={d.quarterly.upcoming} unit={d.currency_unit} row={d.quarterly.rows.find((q) => q.upcoming)} />}
                    <div className="coscroll">
                      <table className="antable cotable coq">
                        <thead><tr><th>Quarter</th><th>Sales</th><th>Net profit</th><th>Op. margin</th><th>Sales YoY</th><th>Profit YoY</th><th>Sales QoQ</th><th>Profit QoQ</th></tr></thead>
                        <tbody>
                          {d.quarterly.rows.map((q) => (
                            <tr key={q.end} className={q.upcoming ? 'coupcoming' : ''}>
                              <td>{q.label.split(' · ')[0]}{q.upcoming && <span className="cotag">expected</span>}<br /><small className="muted">{q.label.split(' · ')[1]}{q.missing ? ' · not listed by the data source' : ''}</small></td><td>{n1(q.revenue, 0)}</td><td>{n1(q.net_income, 0)}</td><td>{q.op_margin === null ? '–' : `${q.op_margin}%`}</td>
                              {[q.rev_yoy, q.profit_yoy, q.rev_qoq, q.profit_qoq].map((v, i) => <td key={i} className={v === null ? 'muted' : v >= 0 ? 'up' : 'down'}>{pct(v)}</td>)}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {d.quarterly.notes.length > 0 && <><h4 className="coh">How the quarters are going</h4><ul className="anlist">{d.quarterly.notes.map((t, i) => <li key={i}>{t}</li>)}</ul></>}
                    <div className="muted anfoot">YoY compares with the same quarter a year earlier, QoQ with the quarter before. Amounts in {d.currency_unit}. A year-ago or earlier figure is blank when Yahoo does not list that quarter. The financial year runs April to March for Indian companies.</div>
                  </>
                )
              )}
              {d && tab === 'rating' && r && (
                <>
                  <div className="corate">
                    <div className={`coscore ${vcls}`}><b>{r.score ?? '–'}</b><span>out of 100</span></div>
                    <div>
                      <span className={`anbadge ${vcls}`}>{verdict}</span>
                      <div className="muted">Rated <b>{r.label}</b> from sales and profit growth, margin, return on equity, debt and cash flow.</div>
                    </div>
                  </div>
                  {r.factors.length > 0 && (
                    <table className="antable">
                      <tbody>{r.factors.map((f) => (
                        <tr key={f.name}>
                          <td>{f.name}</td><td className="muted">{f.weight}%</td>
                          <td><span className="cobar" aria-hidden="true"><i style={{ width: `${Math.round(f.score * 100)}%`, background: f.score >= 0.6 ? 'var(--up)' : f.score >= 0.35 ? 'var(--amber)' : 'var(--down)' }} /></span></td>
                          <td>{f.text}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  )}
                  <h4 className="coh">Trend and action</h4>
                  {tech === undefined ? <div className="muted">Reading the chart and indicators…</div> : <TrendBlock biz={r.verdict} tech={tech} symbol={symbol} />}
                  <h4 className="coh">Growth path</h4>
                  {d.outlook.length ? <ul className="anlist">{d.outlook.map((t, i) => <li key={i}>{t}</li>)}</ul> : <div className="muted">Not enough results to read a growth path.</div>}
                  <div className="muted anfoot">The rating and the growth path are produced automatically by fixed rules from the company's reported annual figures (Yahoo Finance). They describe the past, not the future, and are not financial advice.</div>
                </>
              )}
            </div>
          </div>
        </div>, document.body)}
    </>
  )
}
