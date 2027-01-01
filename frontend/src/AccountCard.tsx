import { useEffect, useState } from 'react'
import { apiUrl } from './server'
import SubscriptionBar from './SubscriptionBar'
import SubscribePanel from './SubscribePanel'
import RequestAccess from './RequestAccess'
import { ONLINE_PAYMENTS } from './business'
import { authHeader, getProfile, profileErrors, saveProfile, signOut, token, type Profile, type ProfileInput } from './auth'

/** Settings > Account: who is signed in, change the password, sign out. Hidden when the server has sign-in switched off. */
export default function AccountCard() {
  const [open, setOpen] = useState(false)
  const [cur, setCur] = useState('')
  const [nw, setNw] = useState('')
  const [again, setAgain] = useState('')
  const [errs, setErrs] = useState<{ cur?: string; nw?: string; again?: string; form?: string }>({})
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [prof, setProf] = useState<Profile | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ProfileInput>({ first_name: '', last_name: '', mobile: '', email: '' })
  const [perrs, setPerrs] = useState<Partial<Record<keyof ProfileInput | 'form', string>>>({})
  const [saved, setSaved] = useState(false)
  const [subOpen, setSubOpen] = useState(false)
  useEffect(() => { if (token.get()) getProfile().then(setProf) }, [])
  if (!token.get()) return null

  function startEdit() {
    setDraft({ first_name: prof?.first_name ?? '', last_name: prof?.last_name ?? '', mobile: prof?.mobile ?? '', email: prof?.email ?? '' })
    setPerrs({}); setSaved(false); setEditing(true)
  }
  const setD = (k: keyof ProfileInput, v: string) => { setDraft({ ...draft, [k]: v }); setPerrs({}) }
  async function saveProf(e: React.FormEvent) {
    e.preventDefault()
    const f = profileErrors(draft)
    setPerrs(f)
    if (Object.keys(f).length) return
    setBusy(true)
    const r = await saveProfile(draft)
    setBusy(false)
    if (typeof r === 'string') { setPerrs(/email/i.test(r) ? { email: r } : { form: r }); return }
    setProf(r); setEditing(false); setSaved(true)
  }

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
      {prof && (
        <div className="profile">
          {prof.first_name || prof.email ? (<>
            <div><b>{prof.first_name} {prof.last_name}</b></div>
            <div className="muted">{prof.email}{prof.mobile && ` · ${prof.mobile}`}</div>
            {prof.member_since && <div className="muted hint">Member since {prof.member_since}{prof.role === 'admin' ? ' · Admin' : ''}</div>}
          </>) : <div className="muted">Your profile is empty. Add your name, mobile number and email.</div>}
          {prof.mode === 'education' && <div className="muted hint">Education access: indicator explanations.</div>}
          {!(prof.mode === 'education' && prof.subscription.permanent) && <SubscriptionBar sub={prof.subscription} />}
          {ONLINE_PAYMENTS && !prof.subscription.permanent && <button onClick={() => setSubOpen(!subOpen)}>{subOpen ? 'Close' : 'Renew'}</button>}
          {ONLINE_PAYMENTS && subOpen && <SubscribePanel profile={prof} onSent={setProf} onPaid={() => { setSubOpen(false); void getProfile().then((x) => x && setProf(x)) }} />}
          {!ONLINE_PAYMENTS && prof.role !== 'admin' && (prof.mode === 'education' || (!prof.subscription.permanent && (prof.subscription.days_left ?? 99) <= 7)) && <RequestAccess profile={prof} onSent={setProf} />}
          {saved && <div className="okbox">Profile saved.</div>}
          {!editing && <button onClick={startEdit}>{prof.first_name || prof.email ? 'Edit profile' : 'Add profile'}</button>}
        </div>
      )}
      {editing && (
        <form onSubmit={saveProf} noValidate className="acctform">
          <div className="row2">
            <label className="field"><span className="flabel">First name</span>
              <input className={perrs.first_name ? 'bad' : ''} value={draft.first_name} onChange={(e) => setD('first_name', e.target.value)} />
              {perrs.first_name && <span className="fielderr">{perrs.first_name}</span>}</label>
            <label className="field"><span className="flabel">Last name</span>
              <input className={perrs.last_name ? 'bad' : ''} value={draft.last_name} onChange={(e) => setD('last_name', e.target.value)} />
              {perrs.last_name && <span className="fielderr">{perrs.last_name}</span>}</label>
          </div>
          <label className="field"><span className="flabel">Mobile number</span>
            <input className={perrs.mobile ? 'bad' : ''} type="tel" value={draft.mobile} onChange={(e) => setD('mobile', e.target.value)} />
            {perrs.mobile && <span className="fielderr">{perrs.mobile}</span>}</label>
          <label className="field"><span className="flabel">Email address</span>
            <input className={perrs.email ? 'bad' : ''} type="email" value={draft.email} autoCapitalize="none" onChange={(e) => setD('email', e.target.value)} />
            {perrs.email && <span className="fielderr">{perrs.email}</span>}</label>
          {perrs.form && <div className="banner" role="alert">{perrs.form}</div>}
          <div className="row">
            <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
            <button type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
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
