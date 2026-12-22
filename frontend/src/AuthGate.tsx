import Brand from './Brand'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AUTH_LOST, SUB_ENDED, access, authStatus, getProfile, token, type AuthStatus, type Profile } from './auth'
import SubscriptionEnded from './SubscriptionEnded'
import { clearServer, isApp } from './server'
import LoginPage from './LoginPage'

type State = { kind: 'checking' } | { kind: 'login'; st: AuthStatus } | { kind: 'ready' } | { kind: 'ended'; profile: Profile | null } | { kind: 'down' }

/** Lets the app through when sign-in is switched off or this device holds a valid token; otherwise asks for the password. */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'checking' })
  const check = useCallback(async () => {
    setState({ kind: 'checking' })
    try {
      const st = await authStatus()
      access.edu = false; access.admin = true
      if (!st.required) return setState({ kind: 'ready' })
      if (token.get()) {
        const p = await getProfile(true) // null: the token is no longer good
        if (p) { access.edu = p.mode === 'education'; access.admin = p.role === 'admin' }
        if (p) return setState(p.subscription.active ? { kind: 'ready' } : { kind: 'ended', profile: p })
      }
      token.clear()
      setState({ kind: 'login', st })
    } catch {
      setState({ kind: 'down' })
    }
  }, [])
  useEffect(() => { void check() }, [check])
  useEffect(() => {
    window.addEventListener(AUTH_LOST, check)
    window.addEventListener(SUB_ENDED, check)
    return () => { window.removeEventListener(AUTH_LOST, check); window.removeEventListener(SUB_ENDED, check) }
  }, [check])

  if (state.kind === 'ready') return <>{children}</>
  if (state.kind === 'login') return <LoginPage status={state.st} onDone={() => void check()} />
  if (state.kind === 'ended') return <SubscriptionEnded profile={state.profile} onRecheck={() => void check()} />
  return (
    <div className="serversetup">
      <div className="logo"><Brand /> Stocks</div>
      {state.kind === 'checking' ? <p className="muted">Connecting…</p> : (
        <>
          <div className="banner" role="alert">Cannot reach the server. Check that the program is running{isApp() ? ' and that the phone is on the same Wi-Fi' : ''}.</div>
          <button className="primary" onClick={() => void check()}>Try again</button>
          {isApp() && <button onClick={() => { clearServer(); location.reload() }}>Change server address</button>}
        </>
      )}
    </div>
  )
}
