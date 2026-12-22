import Brand from './Brand'
import { useState } from 'react'
import { checkServer, getServer, setServer } from './server'

/** First screen in the phone app: where the program on the PC is. The address is remembered. */
export default function ServerSetup({ onDone }: { onDone: () => void }) {
  const [addr, setAddr] = useState(getServer() || 'http://')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function connect(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    const m = await checkServer(addr)
    setBusy(false)
    if (m) { setErr(m); return }
    setServer(addr)
    onDone()
  }
  return (
    <form className="serversetup" onSubmit={connect} noValidate>
      <div className="logo"><Brand /> Stocks</div>
      <h2>Connect to your PC</h2>
      <p className="muted">Start <b>run-backend-phone.cmd</b> on the PC, keep the phone on the same Wi-Fi, and type the PC's address and port (run <b>ipconfig</b> on the PC and read "IPv4 Address").</p>
      <label className="field">
        <span className="flabel">Server address</span>
        <input className={err ? 'bad' : ''} value={addr} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="http://192.168.0.105:8201"
          onChange={(e) => { setAddr(e.target.value); setErr('') }} />
        {err && <span className="fielderr">{err}</span>}
      </label>
      <button className="primary" disabled={busy}>{busy ? 'Checking…' : 'Connect'}</button>
    </form>
  )
}
