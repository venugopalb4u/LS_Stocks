import { useEffect, useState } from 'react'
import type { Quote } from './api'

/** Live quotes for the watchlist over WebSocket, with auto-reconnect. */
export function useQuotes() {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  const [marketOpen, setMarketOpen] = useState(false)
  const [connected, setConnected] = useState(false)
  const [liveFeed, setLiveFeed] = useState('')

  useEffect(() => {
    let ws: WebSocket | null = null
    let timer: number | undefined
    let stopped = false

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}/ws/quotes`)
      ws.onopen = () => setConnected(true)
      ws.onmessage = (e) => {
        const data = JSON.parse(e.data) as { market_open: boolean; live_feed: string | false; quotes: Quote[] }
        setMarketOpen(data.market_open)
        setLiveFeed(data.live_feed || '')
        setQuotes((prev) => {
          const next = { ...prev }
          for (const q of data.quotes) if (q.ok) next[q.symbol] = q
          return next
        })
      }
      ws.onclose = () => {
        setConnected(false)
        if (!stopped) timer = window.setTimeout(connect, 3000)
      }
    }
    connect()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      ws?.close()
    }
  }, [])

  return { quotes, marketOpen, connected, liveFeed }
}
