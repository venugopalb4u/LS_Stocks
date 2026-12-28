import { access } from './auth'
import { useState } from 'react'
import { api, type AlertItem } from './api'

const KIND: Record<string, string> = { signal: 'Signal', earnings: 'Results', digest: 'Digest', test: 'Test', price: 'Price' }

function Delivery({ d }: { d: Record<string, string> }) {
  const parts = Object.entries(d)
  if (!parts.length) return null
  return (
    <span className="deliv">
      {parts.map(([ch, v]) => (
        <span key={ch} className={v === 'sent' ? 'ok' : v === 'queued' ? 'q' : 'bad'} title={v}>
          {ch} {v === 'sent' ? '✓' : v === 'queued' ? '(held for quiet hours)' : '✗ ' + v.replace(/^error: /, '')}
        </span>
      ))}
    </span>
  )
}

export default function AlertsPage({ items, unread, markRead, reload, onOpen }: {
  items: AlertItem[]; unread: number; markRead: () => Promise<void>; reload: () => Promise<void>; onOpen: (s: string) => void
}) {
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function run(name: string, fn: () => Promise<string>) {
    setBusy(name); setErr(''); setMsg('')
    try { setMsg(await fn()); await reload() } catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  return (
    <div className="page alertspage">
      <div className="pagehead">
        <h2>Alerts</h2>
        <div className="row">
          {!access.edu && <><button disabled={!!busy} onClick={() => run('scan', async () => {
            const r = await api.scanNow()
            return r.created ? `${r.created} new alert(s)` : 'Scan finished: no new opportunities since the last check'
          })}>{busy === 'scan' ? 'Scanning…' : 'Scan watchlist now'}</button>
          <button disabled={!!busy} onClick={() => run('digest', async () => { await api.digestNow(); return 'Digest created' })}>
            {busy === 'digest' ? '…' : 'Send digest now'}
          </button></>}
          <button disabled={!unread} onClick={markRead}>Mark all read</button>
        </div>
      </div>
      {msg && <div className="okbox">{msg}</div>}
      {err && <div className="banner">{err}</div>}
      <div className="muted">{access.edu ? 'In education mode you are alerted when a company in your watchlist is about to publish results.' : "An alert fires when a stock's signal changes to BUY or SELL, when results are close, and in the morning digest."}</div>
      <ul className="alerts">
        {items.length === 0 && <li className="muted">No alerts yet. They appear here, and are also sent by email/WhatsApp if you turn those on in Settings.</li>}
        {items.map((a) => (
          <li key={a.id} className={a.is_read ? '' : 'unread'}>
            <div className="ahead">
              <span className={`badge ${a.action === 'BUY' ? 'buy' : a.action === 'SELL' ? 'sell' : 'watch'}`}>{KIND[a.kind] ?? a.kind}{a.action ? ` ${a.action}` : ''}</span>
              <b className={a.symbol ? 'link' : ''} onClick={() => a.symbol && onOpen(a.symbol)}>{a.title}</b>
              <span className="muted when">{new Date(a.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
            </div>
            <pre className="abody">{a.body}</pre>
            <Delivery d={a.delivery} />
          </li>
        ))}
      </ul>
    </div>
  )
}
