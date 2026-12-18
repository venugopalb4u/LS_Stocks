import { Capacitor } from '@capacitor/core'

/** In the Android app the page is served from the phone itself, so every request must go to the PC's address (typed once). On the website the address is empty and paths stay relative. */
const KEY = 'ls-server'
export const isApp = () => Capacitor.isNativePlatform()
export const getServer = () => (isApp() ? (localStorage.getItem(KEY) ?? '').replace(/\/+$/, '') : '')
export const setServer = (v: string) => localStorage.setItem(KEY, v.trim().replace(/\/+$/, ''))
export const clearServer = () => localStorage.removeItem(KEY)
/** `/api/...` on the website; `http://192.168.0.105:8201/api/...` in the app. */
export const apiUrl = (path: string) => getServer() + path
/** `ws://host/ws/...` for the website's own address, or for the typed server address in the app. */
export const wsUrl = (path: string) => {
  const s = getServer()
  if (s) return s.replace(/^http/i, 'ws') + path
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`
}
/** Does something answer at this address as LS Stocks? Resolves to an error message, or '' when it does. */
export async function checkServer(address: string): Promise<string> {
  const a = address.trim().replace(/\/+$/, '')
  if (!/^https?:\/\/[^\s/]+(:\d+)?$/i.test(a)) return 'Type the address like http://192.168.0.105:8201'
  try {
    const ctl = new AbortController()
    const t = window.setTimeout(() => ctl.abort(), 6000)
    const r = await fetch(`${a}/api/health`, { signal: ctl.signal })
    window.clearTimeout(t)
    const b = await r.json()
    return r.ok && b.ok ? '' : 'Something answered, but it is not LS Stocks.'
  } catch {
    return 'Cannot reach it. Is the program running on the PC (run-backend-phone.cmd), the phone on the same Wi-Fi, and the address right?'
  }
}
