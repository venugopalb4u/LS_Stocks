import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { readStructure, type Structure } from './structure'

const TTL = 5 * 60 * 1000
const memo = new Map<string, { at: number; v: Structure | null }>()

/** The structure call (HH / HL on the 6-month daily chart) for each symbol, read a few at a time and kept for 5 minutes. */
export function useStructures(symbols: string[]) {
  const [out, setOut] = useState<Record<string, Structure | null>>(() => Object.fromEntries([...memo].map(([k, x]) => [k, x.v])))
  const key = symbols.join(',')
  const busy = useRef(false)
  useEffect(() => {
    let off = false
    const run = async () => {
      if (busy.current) return
      busy.current = true
      try {
        const mult = Number(localStorage.getItem('ls-zz-mult')) || 2.5
        const todo = symbols.filter((s) => { const m = memo.get(s); return !m || Date.now() - m.at > TTL })
        let next = 0
        const worker = async () => {
          while (!off && next < todo.length) {
            const s = todo[next++]
            let v: Structure | null = null
            try { v = readStructure(await api.candles(s, '1d'), mult) } catch { /* no data: leave it blank */ }
            memo.set(s, { at: Date.now(), v })
            if (!off) setOut((o) => ({ ...o, [s]: v }))
          }
        }
        await Promise.all([worker(), worker(), worker()])
      } finally { busy.current = false }
    }
    run()
    const t = window.setInterval(run, 60000)
    return () => { off = true; window.clearInterval(t) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return out
}
