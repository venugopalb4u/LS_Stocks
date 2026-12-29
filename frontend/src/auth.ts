import { apiUrl } from './server'

/** Sign-in token (kept on this device) and the calls around it. The backend refuses everything else without it. */
const KEY = 'ls-token'
const USER = 'ls-user'
export const AUTH_LOST = 'ls-auth-lost'
export const SUB_ENDED = 'ls-sub-ended'
/** A storage key that belongs to the signed-in account, for choices tied to its own watchlists (lists have different ids per account). */
export const mine = (key: string) => `${key}:${localStorage.getItem(USER) ?? ''}`

/** Set from the profile before the app is shown. Education accounts get explanations only; the server refuses the rest anyway. */
export const access = { edu: false, admin: true, sub: true } // admin: may see the broker login (always true when sign-in is off). sub: a paid plan or an admin (the IPO page)
export const PAID_PLANS = ['1m', '3m', '6m']
export const isSubscriber = (p: { role: string; subscription: { plan: string; active: boolean } }) => p.role === 'admin' || (PAID_PLANS.includes(p.subscription.plan) && p.subscription.active)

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

export interface AuthStatus { required: boolean; has_users: boolean; signup_open: boolean; needs_code: boolean }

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
export const signIn = (username: string, password: string) => post('/api/auth/login', { username, password })

/** Creates an account and signs it in. Resolves to an error message, or ''. */
export const signUp = (username: string, password: string, code: string, p: ProfileInput) => post('/api/auth/signup', { username, password, code, ...p })

export interface ProfileInput { first_name: string; last_name: string; mobile: string; email: string }
export interface Subscription { plan: string; label: string; permanent: boolean; active: boolean; days_left: number | null; total_days: number | null; expires_at: string | null }
export interface Profile extends ProfileInput { username: string; member_since: string; role: 'admin' | 'user'; mode: 'full' | 'education'; requested_plan: string; payment_ref: string; subscription: Subscription }

/** The signed-in account's profile; null when it cannot be read (a bad token too). With `strict`, a network failure throws instead,
 *  so a server that is down is not mistaken for a signed-out user. */
export async function getProfile(strict = false): Promise<Profile | null> {
  try {
    const r = await fetch(apiUrl('/api/auth/me'), { headers: authHeader() })
    return r.ok ? r.json() : null
  } catch (e) { if (strict) throw e; return null }
}

/** Saves the profile. Resolves to the saved profile, or an error message. */
export async function saveProfile(p: ProfileInput): Promise<Profile | string> {
  try {
    const r = await fetch(apiUrl('/api/auth/profile'), { method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify(p) })
    const b = await r.json().catch(() => null)
    return r.ok ? b : typeof b?.detail === 'string' ? b.detail : `Failed (${r.status})`
  } catch { return 'Cannot reach the server' }
}

/** The same checks the server makes, so a mistake shows next to its field before anything is sent. */
export function profileErrors(p: ProfileInput): Partial<Record<keyof ProfileInput, string>> {
  const e: Partial<Record<keyof ProfileInput, string>> = {}
  if (!p.first_name.trim()) e.first_name = 'Enter your first name'
  if (!p.last_name.trim()) e.last_name = 'Enter your last name'
  if (!/^\+?\d{10,15}$/.test(p.mobile.replace(/[\s()-]/g, ''))) e.mobile = '10 to 15 digits, e.g. +919876543210'
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email.trim())) e.email = 'Enter a valid email address'
  return e
}

async function post(path: string, payload: object): Promise<string> {
  let r: Response
  try {
    r = await fetch(apiUrl(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  } catch {
    return 'Cannot reach the server. Is the program running, and are you on the right network?'
  }
  const b = await r.json().catch(() => null)
  if (!r.ok) return typeof b?.detail === 'string' ? b.detail : `Sign-in failed (${r.status})`
  token.set(b.token, b.username)
  return ''
}
