import { useState } from 'react'
import { apiUrl } from './server'
import { authHeader, signOut, token } from './auth'

/** Settings > Account: who is signed in, change the password, sign out. Hidden when the server has sign-in switched off. */
export default function AccountCard() {
  const [open, setOpen] = useState(false)
  const [cur, setCur] = useState('')
  const [nw, setNw] = useState('')
  const [again, setAgain] = useState('')
  const [errs, setErrs] = useState<{ cur?: string; nw?: string; again?: string; form?: string }>({})
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!token.get()) return null

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const f: typeof errs = {}
    if (!cur) f.cur = 'Enter your current password'
    if (nw.length < 8) f.nw = 'At least 8 characters'
    if (again !== nw) f.again = 'The two do not match'
    setErrs(f)
    if (f.cur || f.nw || f.again) return
    setBusy(true)
    try {
      const r = await fetch(apiUrl('/api/auth/password'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify({ current: cur, new: nw }) })
      if (r.ok) { setDone(true); window.setTimeout(signOut, 1500); return } // every old sign-in stops working, this one too
      const b = await r.json().catch(() => null)
      setErrs(r.status === 401 || /current/i.test(String(b?.detail)) ? { cur: 'Current password is wrong' } : { form: typeof b?.detail === 'string' ? b.detail : `Failed (${r.status})` })
    } catch {
      setErrs({ form: 'Cannot reach the server' })
    } finally { setBusy(false) }
  }

  return (
    <div className="card">
      <b>Account</b>
      <div className="muted">Signed in as <b>{token.user()}</b>.</div>
      <div className="row">
        <button onClick={() => setOpen(!open)}>{open ? 'Cancel' : 'Change password'}</button>
        <button onClick={signOut}>Sign out</button>
      </div>
      {open && !done && (
        <form onSubmit={save} noValidate className="acctform">
          <label className="field"><span className="flabel">Current password</span>
            <input type="password" className={errs.cur ? 'bad' : ''} value={cur} autoComplete="current-password" onChange={(e) => { setCur(e.target.value); setErrs({}) }} />
            {errs.cur && <span className="fielderr">{errs.cur}</span>}</label>
          <label className="field"><span className="flabel">New password</span>
            <input type="password" className={errs.nw ? 'bad' : ''} value={nw} autoComplete="new-password" onChange={(e) => { setNw(e.target.value); setErrs({}) }} />
            {errs.nw && <span className="fielderr">{errs.nw}</span>}</label>
          <label className="field"><span className="flabel">New password again</span>
            <input type="password" className={errs.again ? 'bad' : ''} value={again} autoComplete="new-password" onChange={(e) => { setAgain(e.target.value); setErrs({}) }} />
            {errs.again && <span className="fielderr">{errs.again}</span>}</label>
          {errs.form && <div className="banner" role="alert">{errs.form}</div>}
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        </form>
      )}
      {done && <div className="okbox">Password changed. Signing you out so you can sign in with it…</div>}
    </div>
  )
}
