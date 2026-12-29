import Brand from './Brand'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AUTH_LOST, SUB_ENDED, access, authStatus, getProfile, isSubscriber, token, type AuthStatus, type Profile } from './auth'
import SubscriptionEnded from './SubscriptionEnded'
import { clearServer, isApp } from './server'
import LoginPage from './LoginPage'
import Splash from './Splash'

type State = { kind: 'checking' } | { kind: 'login'; st: AuthStatus } | { kind: 'ready' } | { kind: 'ended'; profile: Profile | null } | { kind: 'down' }

/** Lets the app through when sign-in is switched off or this device holds a valid token; otherwise asks for the password. */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'checking' })
  const [attempt, setAttempt] = useState(0)
  const check = useCallback(async () => {
    setState({ kind: 'checking' })
    try {
      // a sleeping server (free hosting) can refuse the first requests while it starts: keep trying for about a minute
      let st: AuthStatus | null = null
      for (let i = 1; i <= 8 && !st; i++) {
        setAttempt(i)
        try { st = await authStatus() } catch (e) { if (i === 8 || isApp()) throw e; await new Promise((r) => setTimeout(r, 6000)) }
      }
      if (!st) throw new Error('no answer')
      access.edu = false; access.admin = true; access.sub = true
      if (!st.required) return setState({ kind: 'ready' })
      if (token.get()) {
        const p = await getProfile(true) // null: the token is no longer good
        if (p) { access.edu = p.mode === 'education'; access.admin = p.role === 'admin'; access.sub = isSubscriber(p) }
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
  if (state.kind === 'checking') return <Splash attempt={attempt} />
  return (
    <div className="serversetup">
      <div className="logo"><Brand /> Stocks</div>
      <div className="banner" role="alert">Cannot reach the server. {isApp() ? 'Check that the program is running and that the phone is on the same Wi-Fi.' : 'It may be starting up or offline. Wait a moment and try again.'}</div>
      <button className="primary" onClick={() => void check()}>Try again</button>
      {isApp() && <button onClick={() => { clearServer(); location.reload() }}>Change server address</button>}
    </div>
  )
}
