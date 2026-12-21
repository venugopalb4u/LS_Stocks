import { apiUrl } from './server'

/** Sign-in token (kept on this device) and the calls around it. The backend refuses everything else without it. */
const KEY = 'ls-token'
const USER = 'ls-user'
export const AUTH_LOST = 'ls-auth-lost'

export const token = {
  get: () => localStorage.getItem(KEY) ?? '',
  user: () => localStorage.getItem(USER) ?? '',
  set: (t: string, user: string) => { localStorage.setItem(KEY, t); localStorage.setItem(USER, user) },
  clear: () => { localStorage.removeItem(KEY); localStorage.removeItem(USER) },
}

export const authHeader = (): Record<string, string> => (token.get() ? { Authorization: `Bearer ${token.get()}` } : {})

/** For <img> and plain links, which cannot send a header: the token goes in the address. */
export const withToken = (url: string) => (token.get() ? `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token.get())}` : url)

/** The token was refused (expired, password changed): back to the sign-in screen. */
export function lostSignIn() {
  token.clear()
  window.dispatchEvent(new Event(AUTH_LOST))
}

export function signOut() { lostSignIn() }

export interface AuthStatus { required: boolean; has_users: boolean }

export async function authStatus(): Promise<AuthStatus> {
  const r = await fetch(apiUrl('/api/auth/status'))
  if (!r.ok) throw new Error(`status ${r.status}`)
  return r.json()
}

/** Is the saved token still good? A network failure throws, so a down server is not mistaken for a bad token. */
export async function tokenStillGood(): Promise<boolean> {
  const r = await fetch(apiUrl('/api/auth/me'), { headers: authHeader() })
  return r.ok
}

/** Resolves to an error message, or '' once signed in. */
export async function signIn(username: string, password: string): Promise<string> {
  let r: Response
  try {
    r = await fetch(apiUrl('/api/auth/login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
  } catch {
    return 'Cannot reach the server. Is the program running, and are you on the right network?'
  }
  const b = await r.json().catch(() => null)
  if (!r.ok) return typeof b?.detail === 'string' ? b.detail : `Sign-in failed (${r.status})`
  token.set(b.token, b.username)
  return ''
}
