import { useEffect, useRef, useState } from 'react'
import { api, type BrokersInfo } from './api'
import { apiUrl } from './server'
import { withToken } from './auth'

/** Top-right broker button: shows the broker in use and lets you switch, log in or open setup. */
export default function BrokerMenu({ onSettings, refreshKey }: { onSettings: () => void; refreshKey: string }) {
  const [info, setInfo] = useState<BrokersInfo | null>(null)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const box = useRef<HTMLDivElement>(null)

  const load = () => api.brokers().then(setInfo).catch(() => {})
  useEffect(() => { load() }, [refreshKey])
  useEffect(() => {
    if (!open) return
    load()
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const active = info?.brokers.find((b) => b.name === info.active)

  async function use(name: string) {
    setErr('')
    try { await api.brokerUse(name); await load(); setOpen(false) }
    catch (e) { setErr((e as Error).message) }
  }

  return (
    <div className="brokermenu" ref={box}>
      <button className={`brokerbtn ${active ? 'on' : ''}`} onClick={() => setOpen(!open)} title="Switch broker">
        <span className="dot" /> {active ? active.label : 'Connect broker'} <span className="caret">▾</span>
      </button>
      {open && info && (
        <div className="brokerpop">
          <div className="brokerhead">Live prices from</div>
          {info.brokers.map((b) => (
            <div key={b.name} className="brokeritem">
              <span className={`dot ${b.connected ? 'ok' : ''}`} />
              <span className="bname">{b.label}</span>
              {b.connected ? (
                info.active === b.name
                  ? <span className="up">In use</span>
                  : <button onClick={() => use(b.name)}>Use</button>
              ) : b.configured ? (
                <a className="btn" href={withToken(apiUrl(`/api/brokers/${b.name}/login`))}>Log in</a>
              ) : (
                <button onClick={() => { setOpen(false); onSettings() }}>Set up</button>
              )}
            </div>
          ))}
          {err && <div className="fielderr">{err}</div>}
          <button className="linkbtn" onClick={() => { setOpen(false); onSettings() }}>Broker settings…</button>
        </div>
      )}
    </div>
  )
}
