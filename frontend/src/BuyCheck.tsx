import { useBackClose } from './backNav'
import { useEffect, useState } from 'react'
import StockLogo from './StockLogo'
import { api, type StockCheck, type BuyCheckItem } from './api'
import { fmt, short } from './util'

const ICON: Record<BuyCheckItem['status'], string> = { good: '✓', warn: '!', bad: '✕', na: '–' }

/** The pre-buy checklist: trend, place in the channel, volume quality, delivery %, RSI / MACD, reward against risk, results date and any sell triggers.
 *  Shown before a buy is recorded; the buyer decides whether to go on. Takes the symbol; calls onProceed when the buyer chooses to go on. */
export default function BuyCheck({ symbol, onProceed, onClose }: { symbol: string; onProceed: () => void; onClose: () => void }) {
  useBackClose(true, onClose)
  const [a, setA] = useState<Partial<StockCheck> | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let off = false
    api.stockCheck([symbol]).then((r) => { if (!off) { const x = r[symbol]; if (x?.error) setErr(x.error); else setA(x ?? {}) } }).catch((e) => { if (!off) setErr((e as Error).message) })
    return () => { off = true }
  }, [symbol])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  const v = a?.check
  return (
    <div className="modalback" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="buycheck" role="dialog" aria-label={`Buy check for ${short(symbol)}`}>
        <div className="bchead">
          <StockLogo symbol={symbol} /><b>{short(symbol)}</b>
          {a?.price !== undefined && <span className="muted">{fmt(a.price)}</span>}
          <div className="grow" />
          <button className="iconbtn sm" title="Close (Esc)" onClick={onClose}>×</button>
        </div>
        {!a && !err && <div className="muted pad">Checking the setup…</div>}
        {err && <div className="fielderr">{err}</div>}
        {v && (
          <>
            <div className={`bcverdict ${v.verdict}`}>
              <b>{v.headline}</b>
              <span title="How many things line up for a buy, 0 to 100">Score {a!.score}/100</span>
            </div>
            <ul className="bclist">
              {v.checks.map((c) => (
                <li key={c.key} className={c.status}>
                  <span className="bcicon" aria-label={c.status}>{ICON[c.status]}</span>
                  <div><b>{c.title}</b><div className="muted">{c.detail}</div></div>
                </li>
              ))}
            </ul>
            <div className="muted bcnote">A checklist, not advice. Heavy buying volume with a high delivery % is the footprint of big buyers; a failed check means the odds are lower, not zero.</div>
          </>
        )}
        <div className="bcactions">
          <button onClick={onClose}>Cancel</button>
          <button className={v?.verdict === 'avoid' ? 'bcwarn' : 'primary'} disabled={!a && !err} onClick={onProceed}>
            {v?.verdict === 'avoid' ? 'Proceed anyway' : v?.verdict === 'wait' ? 'Proceed with care' : 'Proceed to add'}
          </button>
        </div>
      </div>
    </div>
  )
}
