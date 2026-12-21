import { useState } from 'react'
import { signIn } from './auth'

/** Shown before the app when the server needs a sign-in and this device has no valid token. */
export default function LoginPage({ hasUsers, onDone }: { hasUsers: boolean; onDone: () => void }) {
  const [user, setUser] = useState('')
  const [pw, setPw] = useState('')
  const [errs, setErrs] = useState<{ user?: string; pw?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const found: typeof errs = {}
    if (!user.trim()) found.user = 'Enter your username'
    if (!pw) found.pw = 'Enter your password'
    setErrs(found)
    if (found.user || found.pw) return
    setBusy(true)
    const m = await signIn(user.trim(), pw)
    setBusy(false)
    if (m) { setErrs({ form: m }); return }
    onDone()
  }
  return (
    <form className="serversetup" onSubmit={submit} noValidate>
      <div className="logo"><span className="mark">LS</span> Stocks</div>
      <h2>Sign in</h2>
      {!hasUsers && (
        <div className="banner">There is no account yet. On the PC that runs the program, double-click <b>create-user.cmd</b> (in the LS_Stocks folder), then sign in here.</div>
      )}
      <label className="field">
        <span className="flabel">Username</span>
        <input className={errs.user ? 'bad' : ''} value={user} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setUser(e.target.value); setErrs({}) }} />
        {errs.user && <span className="fielderr">{errs.user}</span>}
      </label>
      <label className="field">
        <span className="flabel">Password</span>
        <input className={errs.pw ? 'bad' : ''} type="password" value={pw} autoComplete="current-password"
          onChange={(e) => { setPw(e.target.value); setErrs({}) }} />
        {errs.pw && <span className="fielderr">{errs.pw}</span>}
      </label>
      {errs.form && <div className="banner" role="alert">{errs.form}</div>}
      <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  )
}
