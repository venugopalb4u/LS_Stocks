import { useState } from 'react'
import Brand from './Brand'
import { LegalFooter } from './LegalPages'
import { apiUrl } from './server'

type Step = 'user' | 'email' | 'code' | 'done'
type Errs = { user?: string; email?: string; code?: string; pw?: string; again?: string }

async function call(path: string, body: object): Promise<{ ok: boolean; data: Record<string, string | number>; error: string }> {
  try {
    const r = await fetch(apiUrl(`/api/auth/forgot/${path}`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await r.json().catch(() => ({}))
    return { ok: r.ok, data, error: r.ok ? '' : String(data.detail ?? `Something went wrong (${r.status})`) }
  } catch {
    return { ok: false, data: {}, error: 'Cannot reach the server. Check your connection and try again.' }
  }
}

/** Forgotten password: confirm the email on the account (shown masked), get a 6-digit code by email, choose a new password.
 *  The old password cannot be sent: it is stored as a one-way hash. */
export default function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState<Step>('user')
  const [user, setUser] = useState('')
  const [hint, setHint] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [again, setAgain] = useState('')
  const [minutes, setMinutes] = useState(15)
  const [errs, setErrs] = useState<Errs>({})
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (step === 'user') {
      if (!user.trim()) return setErrs({ user: 'Enter your username' })
      setBusy(true)
      const r = await call('hint', { username: user.trim() })
      setBusy(false)
      if (!r.ok) return setErrs({ user: r.error })
      setHint(String(r.data.hint)); setErrs({}); setStep('email')
    } else if (step === 'email') {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErrs({ email: 'Type the full email address' })
      setBusy(true)
      const r = await call('send', { username: user.trim(), email: email.trim() })
      setBusy(false)
      if (!r.ok) return setErrs({ email: r.error })
      setMinutes(Number(r.data.minutes) || 15); setErrs({}); setStep('code')
    } else if (step === 'code') {
      const f: Errs = {}
      if (!/^\d{6}$/.test(code.trim())) f.code = 'Enter the 6-digit code from the email'
      if (pw.length < 8) f.pw = 'At least 8 characters'
      else if (again !== pw) f.again = 'The two do not match'
      setErrs(f)
      if (Object.keys(f).length) return
      setBusy(true)
      const r = await call('reset', { username: user.trim(), code: code.trim(), new_password: pw })
      setBusy(false)
      if (!r.ok) return setErrs(/password/i.test(r.error) ? { pw: r.error } : { code: r.error })
      setErrs({}); setStep('done')
    }
  }

  async function resend() {
    setBusy(true)
    const r = await call('send', { username: user.trim(), email: email.trim() })
    setBusy(false)
    setErrs(r.ok ? {} : { code: r.error })
  }

  return (
    <form className="serversetup" onSubmit={submit} noValidate>
      <div className="logo"><Brand /> Stocks</div>
      <h2>Forgot your password?</h2>
      {step === 'user' && (<>
        <p className="muted">Type your username. We will show where the reset code can be sent.</p>
        <label className="field"><span className="flabel">Username</span>
          <input className={errs.user ? 'bad' : ''} value={user} placeholder="Your username" autoComplete="username" autoCapitalize="none" spellCheck={false}
            onChange={(e) => { setUser(e.target.value); setErrs({}) }} />
          {errs.user && <span className="fielderr">{errs.user}</span>}
        </label>
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : 'Continue'}</button>
      </>)}
      {step === 'email' && (<>
        <p className="muted">The email on this account is <b>{hint}</b>. Type the full address to receive a reset code.</p>
        <label className="field"><span className="flabel">Your email address</span>
          <input className={errs.email ? 'bad' : ''} type="email" value={email} placeholder="you@gmail.com" autoComplete="email" autoCapitalize="none" spellCheck={false}
            onChange={(e) => { setEmail(e.target.value); setErrs({}) }} />
          {errs.email && <span className="fielderr">{errs.email}</span>}
        </label>
        <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'Send me a code'}</button>
      </>)}
      {step === 'code' && (<>
        <p className="muted">We sent a 6-digit code to <b>{hint}</b>. It works for {minutes} minutes. Check the spam folder if it does not arrive.</p>
        <label className="field"><span className="flabel">Code from the email</span>
          <input className={errs.code ? 'bad' : ''} value={code} placeholder="6-digit code" inputMode="numeric" maxLength={6} autoComplete="one-time-code"
            onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setErrs({}) }} />
          {errs.code && <span className="fielderr">{errs.code}</span>}
        </label>
        <label className="field"><span className="flabel">New password (8 or more characters)</span>
          <input className={errs.pw ? 'bad' : ''} type="password" value={pw} placeholder="At least 8 characters" autoComplete="new-password"
            onChange={(e) => { setPw(e.target.value); setErrs({}) }} />
          {errs.pw && <span className="fielderr">{errs.pw}</span>}
        </label>
        <label className="field"><span className="flabel">New password again</span>
          <input className={errs.again ? 'bad' : ''} type="password" value={again} placeholder="Type it again" autoComplete="new-password"
            onChange={(e) => { setAgain(e.target.value); setErrs({}) }} />
          {errs.again && <span className="fielderr">{errs.again}</span>}
        </label>
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : 'Set new password'}</button>
        <button type="button" className="linkbtn" disabled={busy} onClick={resend}>Send the code again</button>
      </>)}
      {step === 'done' && (<>
        <p>Your password has been changed. Sign in with the new one.</p>
        <button type="button" className="primary" onClick={onBack}>Go to sign in</button>
      </>)}
      {step !== 'done' && <button type="button" className="linkbtn" onClick={onBack}>Back to sign in</button>}
      <LegalFooter />
    </form>
  )
}
