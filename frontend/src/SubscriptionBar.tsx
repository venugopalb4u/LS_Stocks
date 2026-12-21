import type { Subscription } from './auth'

const fmtDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Plan name, a bar showing how much of the subscription is left, and "ends in N days". */
export default function SubscriptionBar({ sub }: { sub: Subscription }) {
  if (sub.permanent) {
    return (
      <div className="subinfo">
        <div><b>{sub.label} plan</b> <span className="muted">· no expiry</span></div>
      </div>
    )
  }
  const left = sub.days_left ?? 0
  const total = sub.total_days ?? 1
  const pct = Math.max(0, Math.min(100, (left / total) * 100))
  const tone = left <= 0 ? 'gone' : left <= 5 ? 'low' : left <= 14 ? 'soon' : 'ok'
  return (
    <div className="subinfo">
      <div><b>{sub.label} plan</b> <span className="muted">· {left > 0 ? `until ${fmtDate(sub.expires_at!)}` : `ended ${fmtDate(sub.expires_at!)}`}</span></div>
      <div className="subbar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={left} aria-label="Subscription time left">
        <div className={`subfill ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <div className={`subtext ${tone}`}>{left <= 0 ? 'Ended' : left === 1 ? 'Ends tomorrow (1 day left)' : `Ends in ${left} days`}{left > 0 && <span className="muted"> of {total}</span>}</div>
    </div>
  )
}
