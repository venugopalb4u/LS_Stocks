import { useCallback, useEffect, useState } from 'react'
import { api, type AlertItem } from './api'

/** Alert history plus live pushes over WebSocket. `toast` holds the newest unseen alert. */
export function useAlerts() {
  const [items, setItems] = useState<AlertItem[]>([])
  const [unread, setUnread] = useState(0)
  const [toast, setToast] = useState<AlertItem | null>(null)

  const reload = useCallback(() => api.alerts().then((r) => { setItems(r.items); setUnread(r.unread) }).catch(() => {}), [])

  useEffect(() => { reload() }, [reload])

  useEffect(() => {
    let ws: WebSocket | null = null
    let timer: number | undefined
    let stopped = false
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}/ws/alerts`)
      ws.onmessage = (e) => {
        const a = JSON.parse(e.data) as AlertItem
        setItems((prev) => [a, ...prev.filter((x) => x.id !== a.id)])
        setUnread((n) => n + 1)
        setToast(a)
      }
      ws.onclose = () => { if (!stopped) timer = window.setTimeout(connect, 3000) }
    }
    connect()
    return () => { stopped = true; window.clearTimeout(timer); ws?.close() }
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 9000)
    return () => window.clearTimeout(t)
  }, [toast])

  const markRead = async () => {
    await api.markRead()
    setItems((p) => p.map((a) => ({ ...a, is_read: true })))
    setUnread(0)
  }

  return { items, unread, toast, dismissToast: () => setToast(null), markRead, reload }
}
