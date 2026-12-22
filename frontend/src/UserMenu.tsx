import { useEffect, useRef, useState } from 'react'
import { getProfile, signOut, token, type Profile } from './auth'
import SubscriptionBar from './SubscriptionBar'
import SubscribeModal from './SubscribeModal'

/** The round button at the top right. Hover (or tap) shows who is signed in and the plan, without opening Settings. */
export default function UserMenu({ onSettings }: { onSettings: () => void }) {
  const [p, setP] = useState<Profile | null>(null)
  const [open, setOpen] = useState(false)
  const [buying, setBuying] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const timer = useRef<number>(0)
  const signedIn = !!token.get()

  const load = () => { if (signedIn) getProfile().then((x) => x && setP(x)) }
  useEffect(load, [signedIn]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    load()
    const down = (e: MouseEvent | TouchEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down); document.addEventListener('touchstart', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('touchstart', down); document.removeEventListener('keydown', key) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!signedIn) return <div className="avatar">LS</div>
  const initials = p ? ((p.first_name[0] ?? '') + (p.last_name[0] ?? '')).toUpperCase() || p.username[0]?.toUpperCase() : 'LS'
  const name = p ? `${p.first_name} ${p.last_name}`.trim() || p.username : token.user()
  const hover = (on: boolean) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(on), on ? 120 : 250) }

  const sub = p?.subscription
  // someone with basic access, or whose access is about to run out
  const nudge = !!p && p.role !== 'admin' && (p.mode === 'education' || (!sub!.permanent && (sub!.days_left ?? 99) <= 7))
  const asked = !!p?.requested_plan
  const nudgeText = asked ? 'Access requested' : 'Request full access'
  const buy = () => { setOpen(false); setBuying(true) }

  return (
    <>
    {nudge && p && <button className={`subpill ${asked ? 'sent' : ''}`} onClick={buy} title={asked ? 'The owner has your request' : 'Ask the owner for full access'}>{nudgeText}</button>}
    <div className="menuwrap usermenu" ref={wrap} onMouseEnter={() => matchMedia('(hover: hover)').matches && hover(true)} onMouseLeave={() => hover(false)}>
      <button className="usertrigger" aria-haspopup="true" aria-expanded={open} aria-label={`Account: ${name}`} onClick={() => setOpen((o) => !o)}>
        <span className="username">{name}</span>
        <span className="avatar">{initials}</span>
      </button>
      {open && (
        <div className="userpop" role="dialog" aria-label="Your account">
          <div className="upname">{name}</div>
          {p && <div className="muted hint">{p.email}{p.mobile && ` · ${p.mobile}`}</div>}
          <div className="muted hint">Signed in as {token.user()}{p?.role === 'admin' ? ' · Admin' : ''}</div>
          {p && !(p.mode === 'education' && p.subscription.permanent) && <SubscriptionBar sub={p.subscription} />}
          {p?.mode === 'education' && <div className="muted hint">Education access</div>}
          {nudge && <button className={`primary subpill big ${asked ? 'sent' : ''}`} onClick={buy}>{nudgeText}</button>}
          <div className="row">
            <button onClick={() => { setOpen(false); onSettings() }}>Account settings</button>
            <button onClick={signOut}>Sign out</button>
          </div>
        </div>
      )}
    </div>
    {buying && p && <SubscribeModal profile={p} onSent={setP} onClose={() => { setBuying(false); load() }} />}
    </>
  )
}
