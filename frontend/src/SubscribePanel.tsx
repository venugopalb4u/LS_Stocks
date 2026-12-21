import { useEffect, useState } from 'react'
import { apiUrl } from './server'
import { authHeader, type Profile } from './auth'

interface Offer { plans: { id: string; label: string; days: number; price: string }[]; contact: string }

/** Choose a plan and send a payment reference. Nothing unlocks here: the admin checks the payment (up to 48 hours) and starts the plan. */
export default function SubscribePanel({ profile, onSent }: { profile: Profile; onSent: (p: Profile) => void }) {
  const [offer, setOffer] = useState<Offer | null>(null)
  const [plan, setPlan] = useState(profile.requested_plan || '1m')
  const [ref, setRef] = useState(profile.payment_ref || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [change, setChange] = useState(false)
  useEffect(() => { fetch(apiUrl('/api/auth/plans'), { headers: authHeader() }).then((r) => r.json()).then(setOffer).catch(() => setErr('Could not load the plans')) }, [])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!ref.trim()) { setErr('Enter your payment reference (UPI transaction id or similar)'); return }
    setBusy(true); setErr('')
    try {
      const r = await fetch(apiUrl('/api/auth/subscribe'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify({ plan, payment_ref: ref }) })
      const b = await r.json().catch(() => null)
      if (r.ok) { onSent(b); setChange(false) } else setErr(typeof b?.detail === 'string' ? b.detail : `Failed (${r.status})`)
    } catch { setErr('Cannot reach the server') }
    setBusy(false)
  }

  const pending = profile.requested_plan && !change
  const label = offer?.plans.find((p) => p.id === profile.requested_plan)?.label ?? profile.requested_plan
  return (
    <div className="subscribe">
      {pending ? (
        <div className="okbox">
          Request received: <b>{label}</b>, payment reference <b>{profile.payment_ref}</b>. Payments are checked within 48 hours; your access opens as soon as the plan is approved.
          <div><button type="button" className="linkbtn" onClick={() => setChange(true)}>Change the request</button></div>
        </div>
      ) : (
        <form onSubmit={send} noValidate>
          <b>Choose a plan</b>
          {offer?.plans.map((p) => (
            <label key={p.id} className={`plancard ${plan === p.id ? 'on' : ''}`}>
              <input type="radio" name="plan" checked={plan === p.id} onChange={() => setPlan(p.id)} />
              <span><b>{p.label}</b> <span className="muted">· {p.days} days</span></span>
              <span className="planprice">{p.price || ''}</span>
            </label>
          ))}
          {offer?.contact && <p className="muted hint">Pay using: <b>{offer.contact}</b></p>}
          <label className="field"><span className="flabel">Payment reference</span>
            <input className={err && !ref.trim() ? 'bad' : ''} value={ref} maxLength={80} placeholder="UPI transaction id, receipt number…" onChange={(e) => { setRef(e.target.value); setErr('') }} />
          </label>
          {err && <div className="fielderr" role="alert">{err}</div>}
          <p className="muted hint">After you pay, send this request. The owner checks the payment, which can take up to 48 hours, and then opens your access.</p>
          <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'I have paid: request access'}</button>
        </form>
      )}
    </div>
  )
}
