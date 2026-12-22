import { useEffect, useState } from 'react'
import { apiUrl } from './server'
import { authHeader, type Profile } from './auth'
import { LegalFooter } from './LegalPages'

interface Offer { plans: { id: string; label: string; days: number; price: string; payable: boolean }[]; contact: string; online: boolean }
interface Order { key: string; order_id: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string> }
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, f: (r: { error?: { description?: string } }) => void) => void } } }

/** Razorpay's checkout script, loaded the first time someone pays. */
function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true)
  return new Promise((ok) => {
    const s = document.createElement('script')
    s.src = 'https://checkout.razorpay.com/v1/checkout.js'
    s.onload = () => ok(true); s.onerror = () => ok(false)
    document.head.appendChild(s)
  })
}

/** Choose a plan and send a payment reference. Nothing unlocks here: the admin checks the payment (up to 48 hours) and starts the plan. */
export default function SubscribePanel({ profile, onSent, onPaid }: { profile: Profile; onSent: (p: Profile) => void; onPaid?: (p: Profile) => void }) {
  const [offer, setOffer] = useState<Offer | null>(null)
  const [plan, setPlan] = useState(profile.requested_plan || '1m')
  const [ref, setRef] = useState(profile.payment_ref || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [change, setChange] = useState(false)
  const [manual, setManual] = useState(false) // the payment-reference form, for people who paid another way
  const [paid, setPaid] = useState(false)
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

  async function pay() {
    setBusy(true); setErr('')
    try {
      const r = await fetch(apiUrl('/api/pay/order'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify({ plan }) })
      const o = await r.json().catch(() => null)
      if (!r.ok) { setErr(typeof o?.detail === 'string' ? o.detail : `Failed (${r.status})`); setBusy(false); return }
      if (!(await loadCheckout()) || !window.Razorpay) { setErr('Could not load the payment window. Check your connection and try again.'); setBusy(false); return }
      const order = o as Order
      const rz = new window.Razorpay({
        key: order.key, order_id: order.order_id, amount: order.amount, currency: order.currency, name: order.name, description: order.description, prefill: order.prefill,
        theme: { color: '#1a6cf0' },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (res: Record<string, string>) => { // paid: the server checks the signature before it opens anything
          try {
            const v = await fetch(apiUrl('/api/pay/verify'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify(res) })
            const b = await v.json().catch(() => null)
            if (v.ok) { setPaid(true); onSent(b); window.setTimeout(() => onPaid?.(b), 1500) }
            else setErr((typeof b?.detail === 'string' ? b.detail : 'The payment could not be verified') + '. If money was taken, it is not lost: contact the owner with your payment id ' + (res.razorpay_payment_id ?? '') + '.')
          } catch { setErr('Paid, but the server could not be reached to confirm it. Wait a minute and press "Check my access again". Payment id: ' + (res.razorpay_payment_id ?? '')) }
          setBusy(false)
        },
      })
      rz.on('payment.failed', (f) => { setErr(f.error?.description ?? 'The payment failed. You have not been charged, or the amount will be returned.'); setBusy(false) })
      rz.open()
    } catch { setErr('Cannot reach the server'); setBusy(false) }
  }

  const online = !!offer?.online
  const chosen = offer?.plans.find((p) => p.id === plan)
  const pending = profile.requested_plan && !change
  const label = offer?.plans.find((p) => p.id === profile.requested_plan)?.label ?? profile.requested_plan
  if (paid) return <div className="okbox">Payment received. Your plan is active now. Opening the app…</div>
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
              <input type="radio" name="plan" checked={plan === p.id} disabled={online && !p.payable} onChange={() => setPlan(p.id)} />
              <span><b>{p.label}</b> <span className="muted">· {p.days} days</span></span>
              <span className="planprice">{p.price || ''}</span>
            </label>
          ))}
          {online && !manual ? (
            <>
              {err && <div className="fielderr" role="alert">{err}</div>}
              <button type="button" className="primary" disabled={busy || !chosen?.payable} onClick={() => void pay()}>{busy ? 'Opening payment…' : `Pay ${chosen?.price ?? ''} securely`}</button>
              <p className="muted hint">UPI, cards and net banking through Razorpay. Your plan starts as soon as the payment is confirmed.</p>
              <button type="button" className="linkbtn" onClick={() => { setManual(true); setErr('') }}>Paid another way? Send a payment reference</button>
            </>
          ) : (
            <>
              {offer?.contact && <p className="muted hint">Pay using: <b>{offer.contact}</b></p>}
              <label className="field"><span className="flabel">Payment reference</span>
                <input className={err && !ref.trim() ? 'bad' : ''} value={ref} maxLength={80} placeholder="UPI transaction id, receipt number…" onChange={(e) => { setRef(e.target.value); setErr('') }} />
              </label>
              {err && <div className="fielderr" role="alert">{err}</div>}
              <p className="muted hint">After you pay, send this request. The owner checks the payment, which can take up to 48 hours, and then opens your access.</p>
              <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'I have paid: request access'}</button>
              {online && <button type="button" className="linkbtn" onClick={() => { setManual(false); setErr('') }}>Back to online payment</button>}
            </>
          )}
        </form>
      )}
      <LegalFooter />
    </div>
  )
}
