import LangSelect from './LangSelect'
import Brand from './Brand'
import { Backdrop, InfoPanel, SlidesPanel, Tape } from './AuthSlides'
import { useEffect, useState } from 'react'
import { LegalFooter } from './LegalPages'
import ForgotPassword from './ForgotPassword'
import { greetOnce, playWelcome, setSoundMuted, soundMuted } from './welcomeSound'
import { profileErrors, signIn, signUp, type AuthStatus, type ProfileInput } from './auth'

type Errs = { user?: string; pw?: string; again?: string; code?: string; form?: string } & Partial<Record<keyof ProfileInput, string>>

/** Shown before the app when the server needs a sign-in and this device has no valid token. Also creates an account when the server allows it. */
export default function LoginPage({ status, onDone }: { status: AuthStatus; onDone: () => void }) {
  const [mode, setMode] = useState<'in' | 'up'>(status.has_users ? 'in' : 'up') // no account yet: start on sign-up
  const [user, setUser] = useState('')
  const [pw, setPw] = useState('')
  const [again, setAgain] = useState('')
  const [code, setCode] = useState('')
  const [prof, setProf] = useState<ProfileInput>({ first_name: '', last_name: '', mobile: '', email: '' })
  const setP = (k: keyof ProfileInput, v: string) => { setProf({ ...prof, [k]: v }); setErrs({}) }
  const [errs, setErrs] = useState<Errs>({})
  const [busy, setBusy] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const up = mode === 'up'
  const [muted, setMuted] = useState(soundMuted)
  useEffect(() => greetOnce(), [])
  const toggleSound = () => { const m = !muted; setMuted(m); setSoundMuted(m); if (!m) playWelcome(); else window.speechSynthesis?.cancel() }

  function switchTo(m: 'in' | 'up') { setMode(m); setErrs({}); setPw(''); setAgain('') }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const f: Errs = {}
    if (!user.trim()) f.user = 'Enter a username'
    else if (up && !/^[A-Za-z0-9._@-]{3,40}$/.test(user.trim())) f.user = '3 to 40 letters, digits or . _ - @'
    if (!pw) f.pw = up ? 'Choose a password' : 'Enter your password'
    else if (up && pw.length < 8) f.pw = 'At least 8 characters'
    if (up && !f.pw && again !== pw) f.again = 'The two do not match'
    if (up && status.needs_code && !code.trim()) f.code = 'Enter the sign-up code'
    if (up) Object.assign(f, profileErrors(prof))
    setErrs(f)
    if (Object.keys(f).length) return
    setBusy(true)
    const m = up ? await signUp(user.trim(), pw, code.trim(), prof) : await signIn(user.trim(), pw)
    setBusy(false)
    if (m) { setErrs(/code/i.test(m) ? { code: m } : /email/i.test(m) ? { email: m } : { form: m }); return }
    onDone()
  }

  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />

  return (
    <div className="authshell">
      <div className="authlang"><LangSelect /></div>
    <Backdrop />
    <button type="button" className="soundbtn" onClick={toggleSound} aria-pressed={!muted} title={muted ? 'Turn the welcome sound on' : 'Turn the welcome sound off'} aria-label={muted ? 'Turn the welcome sound on' : 'Turn the welcome sound off'}>{muted ? '🔇' : '🔊'}</button>
    <SlidesPanel />
    <form className="serversetup authform" onSubmit={submit} noValidate>
      <div className="logo"><Brand /> Stocks</div>
      <h2>{up ? (status.has_users ? 'Create an account' : 'Create your account') : 'Sign in'}</h2>
      <p className="auth-sub">{up ? 'Learn to read the market with charts, signals and levels drawn for you.' : 'Welcome back. Sign in to see your watchlist, charts and signals.'}</p>
      {up && !status.has_users && <p className="muted">No account exists yet. The first one you create here becomes the owner's.</p>}
      {up && (<>
        <div className="row2">
          <label className="field"><span className="flabel">First name</span>
            <input className={errs.first_name ? 'bad' : ''} value={prof.first_name} placeholder="First name" autoComplete="given-name" onChange={(e) => setP('first_name', e.target.value)} />
            {errs.first_name && <span className="fielderr">{errs.first_name}</span>}</label>
          <label className="field"><span className="flabel">Last name</span>
            <input className={errs.last_name ? 'bad' : ''} value={prof.last_name} placeholder="Last name" autoComplete="family-name" onChange={(e) => setP('last_name', e.target.value)} />
            {errs.last_name && <span className="fielderr">{errs.last_name}</span>}</label>
        </div>
        <label className="field"><span className="flabel">Mobile number</span>
          <input className={errs.mobile ? 'bad' : ''} type="tel" value={prof.mobile} placeholder="10-digit mobile number" autoComplete="tel" onChange={(e) => setP('mobile', e.target.value)} />
          {errs.mobile && <span className="fielderr">{errs.mobile}</span>}</label>
        <label className="field"><span className="flabel">Email address</span>
          <input className={errs.email ? 'bad' : ''} type="email" value={prof.email} placeholder="you@example.com" autoComplete="email" autoCapitalize="none" spellCheck={false} onChange={(e) => setP('email', e.target.value)} />
          {errs.email && <span className="fielderr">{errs.email}</span>}</label>
      </>)}
      <label className="field">
        <span className="flabel">Username</span>
        <input className={errs.user ? 'bad' : ''} value={user} placeholder="Your username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setUser(e.target.value); setErrs({}) }} />
        {errs.user && <span className="fielderr">{errs.user}</span>}
      </label>
      <label className="field">
        <span className="flabel">{up ? 'Password (8 or more characters)' : 'Password'}</span>
        <span className="pwwrap">
          <input className={errs.pw ? 'bad' : ''} type={showPw ? 'text' : 'password'} value={pw} placeholder={up ? 'At least 8 characters' : 'Your password'} autoComplete={up ? 'new-password' : 'current-password'}
            onChange={(e) => { setPw(e.target.value); setErrs({}) }} />
          <button type="button" className="pweye" aria-label={showPw ? 'Hide the password' : 'Show the password'} aria-pressed={showPw} onClick={() => setShowPw(!showPw)}>{showPw ? 'Hide' : 'Show'}</button>
        </span>
        {errs.pw && <span className="fielderr">{errs.pw}</span>}
      </label>
      {up && (
        <label className="field">
          <span className="flabel">Password again</span>
          <input className={errs.again ? 'bad' : ''} type="password" value={again} autoComplete="new-password"
            onChange={(e) => { setAgain(e.target.value); setErrs({}) }} />
          {errs.again && <span className="fielderr">{errs.again}</span>}
        </label>
      )}
      {up && status.needs_code && (
        <label className="field">
          <span className="flabel">Sign-up code</span>
          <input className={errs.code ? 'bad' : ''} value={code} autoComplete="off" autoCapitalize="none" spellCheck={false}
            onChange={(e) => { setCode(e.target.value); setErrs({}) }} />
          {errs.code ? <span className="fielderr">{errs.code}</span> : <span className="muted hint">Ask the owner for it.</span>}
        </label>
      )}
      {errs.form && <div className="banner" role="alert">{errs.form}</div>}
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : up ? 'Create account' : 'Sign in'}</button>
      {!up && <button type="button" className="linkbtn" onClick={() => setForgot(true)}>Forgot password?</button>}
      {!up && status.signup_open && <button type="button" className="linkbtn" onClick={() => switchTo('up')}>New here? Create an account</button>}
      {up && status.has_users && <button type="button" className="linkbtn" onClick={() => switchTo('in')}>Already have an account? Sign in</button>}
      {!up && !status.signup_open && <p className="muted hint">To add an account, ask the owner (on the PC: <b>create-user.cmd</b>).</p>}
      {up && <p className="muted hint">By creating an account you agree to the <a href="/legal/terms" target="_blank" rel="noreferrer">Terms</a> and the <a href="/legal/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</p>}
      <LegalFooter />
    </form>
    <InfoPanel />
    <Tape />
    </div>
  )
}
