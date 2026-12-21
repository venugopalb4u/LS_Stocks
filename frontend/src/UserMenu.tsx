import { useEffect, useRef, useState } from 'react'
import { getProfile, signOut, token, type Profile } from './auth'
import SubscriptionBar from './SubscriptionBar'

/** The round button at the top right. Hover (or tap) shows who is signed in and the plan, without opening Settings. */
export default function UserMenu({ onSettings }: { onSettings: () => void }) {
  const [p, setP] = useState<Profile | null>(null)
  const [open, setOpen] = useState(false)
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

  return (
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
          {p && <SubscriptionBar sub={p.subscription} />}
          <div className="row">
            <button onClick={() => { setOpen(false); onSettings() }}>Account settings</button>
            <button onClick={signOut}>Sign out</button>
          </div>
        </div>
      )}
    </div>
  )
}
