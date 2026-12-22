import { useEffect, useState } from 'react'
import { apiUrl } from './server'
import { authHeader } from './auth'

interface Item { key: string; name: string; what: string; value: string; reading: string }

/** Education mode's Overview tab: what each indicator is and what it reads now. No verdict and no price levels. */
export default function LessonPanel({ symbol }: { symbol: string }) {
  const [data, setData] = useState<{ symbol: string; name: string; items: Item[] } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let off = false
    setData(null); setErr('')
    fetch(apiUrl(`/api/stocks/${encodeURIComponent(symbol)}/lesson`), { headers: authHeader() })
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? `Failed (${r.status})`); return r.json() })
      .then((d) => { if (!off) setData(d) })
      .catch((e) => { if (!off) setErr((e as Error).message) })
    return () => { off = true }
  }, [symbol])
  if (err) return <div className="page"><div className="banner">{err}</div></div>
  if (!data) return <div className="page muted">Loading…</div>
  return (
    <div className="page lessons">
      <h2>{data.name}: reading the indicators</h2>
      <div className="infobox">For learning only. This describes what past prices and volume show. It is not advice to buy, sell or hold anything, and it says nothing about where the price will go.</div>
      {data.items.map((i) => (
        <div className="card" key={i.key}>
          <div className="lessonhead"><b>{i.name}</b><span className="lessonval">{i.value}</span></div>
          <div className="muted">{i.what}</div>
          <div>{i.reading}</div>
        </div>
      ))}
    </div>
  )
}
