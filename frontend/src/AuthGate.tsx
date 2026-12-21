import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AUTH_LOST, authStatus, token, tokenStillGood } from './auth'
import { clearServer, isApp } from './server'
import LoginPage from './LoginPage'

type State = { kind: 'checking' } | { kind: 'login'; hasUsers: boolean } | { kind: 'ready' } | { kind: 'down' }

/** Lets the app through when sign-in is switched off or this device holds a valid token; otherwise asks for the password. */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'checking' })
  const check = useCallback(async () => {
    setState({ kind: 'checking' })
    try {
      const st = await authStatus()
      if (!st.required) return setState({ kind: 'ready' })
      if (token.get() && (await tokenStillGood())) return setState({ kind: 'ready' })
      token.clear()
      setState({ kind: 'login', hasUsers: st.has_users })
    } catch {
      setState({ kind: 'down' })
    }
  }, [])
  useEffect(() => { void check() }, [check])
  useEffect(() => {
    window.addEventListener(AUTH_LOST, check)
    return () => window.removeEventListener(AUTH_LOST, check)
  }, [check])

  if (state.kind === 'ready') return <>{children}</>
  if (state.kind === 'login') return <LoginPage hasUsers={state.hasUsers} onDone={() => setState({ kind: 'ready' })} />
  return (
    <div className="serversetup">
      <div className="logo"><span className="mark">LS</span> Stocks</div>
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
