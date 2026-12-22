import { useState } from 'react'
import { apiUrl } from './server'
import { authHeader, type Profile } from './auth'

/** Ask the owner for full access. Nothing unlocks here: the admin reviews the request and grants it. */
export default function RequestAccess({ profile, onSent }: { profile: Profile; onSent: (p: Profile) => void }) {
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function send() {
    setBusy(true); setErr('')
    try {
      const r = await fetch(apiUrl('/api/auth/request-access'), { method: 'POST', headers: authHeader() })
      const b = await r.json().catch(() => null)
      if (r.ok) onSent(b)
      else setErr(typeof b?.detail === 'string' ? b.detail : `Failed (${r.status})`)
    } catch { setErr('Cannot reach the server') }
    setBusy(false)
  }

  if (profile.requested_plan) return <div className="okbox">Your request for full access has been sent. You will have it once the owner approves it.</div>
  return (
    <div className="subscribe">
      <div className="muted">Send a request to the owner for full access. They will contact you on {profile.mobile || profile.email || 'your registered details'}.</div>
      {err && <div className="fielderr" role="alert">{err}</div>}
      <button type="button" className="primary" disabled={busy} onClick={() => void send()}>{busy ? 'Sending…' : 'Request full access'}</button>
    </div>
  )
}
