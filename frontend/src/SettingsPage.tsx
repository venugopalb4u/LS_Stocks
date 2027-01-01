import { useEffect, useState } from 'react'
import { clearServer, getServer, isApp, apiUrl } from './server'
import AccountCard from './AccountCard'
import { access } from './auth'
import { withToken } from './auth'
import { api, FieldErrors, type AlertSettings, type SettingsPayload, type BrokersInfo, type MyBroker, type BrokerConn } from './api'

function Field({ label, err, hint, children }: { label: string; err?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="flabel">{label}</span>
      {children}
      {err ? <span className="fielderr">{err}</span> : hint ? <span className="muted hint">{hint}</span> : null}
    </label>
  )
}

export default function SettingsPage({ brokerMsg }: { brokerMsg: { ok?: string; error?: string } }) {
  const [p, setP] = useState<SettingsPayload | null>(null)
  const [s, setS] = useState<AlertSettings | null>(null)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState('')
  const [fail, setFail] = useState('')
  const [tests, setTests] = useState<Record<string, { ok: boolean; text: string }>>({})
  const [br, setBr] = useState<BrokersInfo | null>(null)
  const [mine, setMine] = useState<MyBroker | null>(null)
  const [conns, setConns] = useState<BrokerConn[]>([])
  const [mineErr, setMineErr] = useState('')
  const [mineBusy, setMineBusy] = useState(false)
  useEffect(() => { api.myBroker().then(setMine).catch(() => {}) }, [])
  useEffect(() => { if (access.admin) api.brokerConnections().then(setConns).catch(() => {}) }, [])
  async function connectMine() {
    setMineErr(''); setMineBusy(true)
    try { const r = await api.myBrokerLogin(); window.location.href = r.url } catch (e) { setMineErr((e as Error).message); setMineBusy(false) }
  }

  useEffect(() => { api.settings().then((x) => { setP(x); setS(x.settings) }).catch((e) => setFail(e.message)) }, [])
  useEffect(() => { if (access.admin) api.brokers().then(setBr).catch(() => {}) }, [])

  if (!s || !p) return <div className="page muted">{fail || 'Loading…'}</div>
  const set = (fn: (d: AlertSettings) => void) => { const d = structuredClone(s); fn(d); setS(d); setSaved('') }
  const bad = (k: string) => (errs[k] ? 'bad' : '')

  async function save() {
    setErrs({}); setFail(''); setSaved('')
    try { const r = await api.saveSettings(s!); setP(r); setS(r.settings); setSaved('Settings saved') }
    catch (e) { if (e instanceof FieldErrors) setErrs(e.errors); else setFail((e as Error).message) }
  }
  async function test(ch: string) {
    setTests((t) => ({ ...t, [ch]: { ok: true, text: 'Sending…' } }))
    try { await api.testChannel(ch); setTests((t) => ({ ...t, [ch]: { ok: true, text: 'Test sent' } })) }
    catch (e) { setTests((t) => ({ ...t, [ch]: { ok: false, text: (e as Error).message } })) }
  }
  const T = ({ ch }: { ch: string }) => (
    <div className="row">
      <button type="button" onClick={() => test(ch)}>Send test</button>
      {tests[ch] && <span className={tests[ch].ok ? 'up' : 'fielderr'}>{tests[ch].text}</span>}
    </div>
  )

  return (
    <div className="page settings">
      <h2>Settings</h2>
      <AccountCard />

      {isApp() && (
        <div className="card">
          <b>Server</b>
          <div className="muted">This app is connected to <b>{getServer()}</b>.</div>
          <button onClick={() => { clearServer(); location.reload() }}>Change server address</button>
        </div>
      )}

      {mine?.signed_in && <section className="box">
        <h3>Your broker</h3>
        <div className="muted">Connect your own Upstox account. You sign in on Upstox's own page (this app never sees your password), and from then on the prices, charts and your broker holdings come from <b>your</b> account instead of the shared feed. The app only reads data: it cannot place orders. The login ends every morning (about 3:30 am), so connect again each day; until you do, the shared feed is used.</div>
        {mineErr && <div className="banner">{mineErr}</div>}
        <div className="row">
          <b className="brokername">Upstox</b>
          {mine.connected ? (
            <>
              <span className="up">● Connected{mine.user ? ` as ${mine.user}` : ''}</span>
              {mine.expires_at && <span className="muted">until {new Date(mine.expires_at).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
              <button onClick={async () => { await api.myBrokerDisconnect(); setMine(await api.myBroker()) }}>Disconnect</button>
            </>
          ) : !mine.allowed ? (
            <span className="muted">Available on a paid plan. Ask the admin to enable it for your account.</span>
          ) : !mine.configured ? (
            <span className="muted">Not set up on this server yet.{!access.admin && ' The admin needs to finish the Upstox setup.'}</span>
          ) : (
            <button className="primary" disabled={mineBusy} onClick={() => void connectMine()}>{mine.expired ? 'Reconnect Upstox' : 'Connect Upstox'}</button>
          )}
        </div>
        {!mine.configured && access.admin && (
          <div className="muted hint">
            One-time setup: create an app at <b>account.upstox.com/developer/apps</b> (the Analytics token alone cannot do a user login), set its redirect URL to <code>{mine.redirect_uri}</code>,
            add <code>UPSTOX_API_KEY</code> and <code>UPSTOX_API_SECRET</code> to <code>backend/.env</code> and restart the API. Then every subscriber sees a Connect Upstox button here.
          </div>
        )}
        {mine.expired && <div className="muted">Your login for today has ended. Connect again to use your own account.</div>}
      </section>}

      {access.admin && conns.length > 0 && <section className="box">
        <h3>Connected subscribers</h3>
        <div className="muted">Subscribers who connected their own broker. Remove one to stop using their login.</div>
        {conns.map((c) => (
          <div key={`${c.user}-${c.broker}`} className="row">
            <b>{c.user}</b><span className={c.live ? 'up' : 'muted'}>{c.live ? '● live' : 'expired'}</span>
            <span className="muted">{c.broker_user ? `${c.broker} · ${c.broker_user} · ` : ''}since {new Date(c.connected_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
            <button onClick={async () => { await api.brokerConnectionRemove(c.user); setConns(await api.brokerConnections()) }}>Remove</button>
          </div>
        ))}
      </section>}

      {access.admin && <section className="box">
        <h3>Broker login: live prices</h3>
        <div className="muted">Log in with your broker account and the app uses it for real-time prices and today's candles. Tokens expire each morning, so log in again daily.</div>
        {brokerMsg.ok && <div className="okbox">{brokerMsg.ok}</div>}
        {brokerMsg.error && <div className="banner">{brokerMsg.error}</div>}
        {br?.brokers.map((b) => (
          <div key={b.name} className="brokerrow">
            <div className="row">
              <b className="brokername">{b.label}</b>
              {b.connected ? (
                <>
                  <span className="up">● Connected{b.user ? ` as ${b.user}` : ''}{br.active === b.name ? ' (in use)' : ''}</span>
                  <button onClick={async () => { await api.brokerDisconnect(b.name); setBr(await api.brokers()) }}>Disconnect</button>
                </>
              ) : b.configured ? (
                <a className="btn" href={withToken(apiUrl(`/api/brokers/${b.name}/login`))}>Log in with {b.label}</a>
              ) : (
                <span className="muted">Not set up</span>
              )}
              {!b.supports_options && <span className="muted">· no option chain yet</span>}
            </div>
            {b.error && <div className="fielderr">{b.error}</div>}
            {!b.configured && (
              <div className="muted hint">
                One-time setup: create an app at <b>{b.console}</b>, set its redirect URL to <code>{b.redirect_uri}</code>, add <code>{b.needs}</code> to{' '}
                <code>backend/.env</code> and restart the API.
              </div>
            )}
          </div>
        ))}
      </section>}

      <section className="box">
        <h3>What to alert on</h3>
        {!access.edu && <>
        <label className="chk"><input type="checkbox" checked={s.profiles.swing} onChange={(e) => set((d) => { d.profiles.swing = e.target.checked })} /> Swing signals (3–15 days)</label>
        <label className="chk"><input type="checkbox" checked={s.profiles.long_term} onChange={(e) => set((d) => { d.profiles.long_term = e.target.checked })} /> Long-term signals</label>
        </>}
        <div className="grid2">
          {!access.edu && <Field label="Minimum confidence (%)" err={errs.min_confidence} hint="Only alert when this much of the signal weight agrees">
            <input className={bad('min_confidence')} value={s.min_confidence} onChange={(e) => set((d) => { d.min_confidence = e.target.value as unknown as number })} />
          </Field>}
          <Field label="Warn about results within (days)" err={errs.earnings_days}>
            <input className={bad('earnings_days')} value={s.earnings_days} onChange={(e) => set((d) => { d.earnings_days = e.target.value as unknown as number })} />
          </Field>
          <Field label="Check the watchlist every (minutes)" err={errs.scan_minutes} hint="Runs on weekdays 9:00–16:00 IST">
            <input className={bad('scan_minutes')} value={s.scan_minutes} onChange={(e) => set((d) => { d.scan_minutes = e.target.value as unknown as number })} />
          </Field>
        </div>
      </section>

      <section className="box">
        <h3>Email</h3>
        <label className="chk"><input type="checkbox" checked={s.channels.email} onChange={(e) => set((d) => { d.channels.email = e.target.checked })} /> Send alerts by email</label>
        {!p.ready.email && <div className="muted hint">Needs SMTP_HOST, SMTP_USER and SMTP_PASSWORD in <code>backend/.env</code> (Gmail: smtp.gmail.com with an app password).</div>}
        <Field label="Send to" err={errs.email_to}>
          <input className={bad('email_to')} value={s.email_to} onChange={(e) => set((d) => { d.email_to = e.target.value })} placeholder="you@example.com" />
        </Field>
        <T ch="email" />
        <div className="muted hint">Save first, then test.</div>
      </section>

      <section className="box">
        <h3>WhatsApp</h3>
        <label className="chk"><input type="checkbox" checked={s.channels.whatsapp} onChange={(e) => set((d) => { d.channels.whatsapp = e.target.checked })} /> Send alerts on WhatsApp</label>
        {!p.ready.whatsapp && <div className="muted hint">Needs WHATSAPP_TOKEN and WHATSAPP_PHONE_ID (Meta WhatsApp Cloud API) in <code>backend/.env</code>.</div>}
        {p.ready.whatsapp && !p.ready.whatsapp_template && <div className="warn">No WHATSAPP_TEMPLATE set: plain messages only reach numbers that messaged your business number in the last 24 hours. Create an approved template with one text variable and put its name in .env.</div>}
        <Field label="Send to (country code + number)" err={errs.whatsapp_to}>
          <input className={bad('whatsapp_to')} value={s.whatsapp_to} onChange={(e) => set((d) => { d.whatsapp_to = e.target.value })} placeholder="919876543210" />
        </Field>
        <T ch="whatsapp" />
      </section>

      <section className="box">
        <h3>Quiet hours and digest</h3>
        <label className="chk"><input type="checkbox" checked={s.quiet.enabled} onChange={(e) => set((d) => { d.quiet.enabled = e.target.checked })} /> Hold email/WhatsApp during quiet hours (in-app alerts always arrive)</label>
        <div className="grid2">
          <Field label="Quiet from" err={errs.quiet_start}><input className={bad('quiet_start')} value={s.quiet.start} onChange={(e) => set((d) => { d.quiet.start = e.target.value })} /></Field>
          <Field label="Quiet until" err={errs.quiet_end}><input className={bad('quiet_end')} value={s.quiet.end} onChange={(e) => set((d) => { d.quiet.end = e.target.value })} /></Field>
        </div>
        {!access.edu && <label className="chk"><input type="checkbox" checked={s.digest.enabled} onChange={(e) => set((d) => { d.digest.enabled = e.target.checked })} /> Morning digest on weekdays</label>}
        {!access.edu && <Field label="Digest time (IST)" err={errs.digest_time}><input className={bad('digest_time')} value={s.digest.time} onChange={(e) => set((d) => { d.digest.time = e.target.value })} /></Field>}
      </section>

      {fail && <div className="banner">{fail}</div>}
      {Object.keys(errs).length > 0 && <div className="fielderr">Please fix the highlighted fields.</div>}
      <div className="row">
        <button className="primary" onClick={save}>Save settings</button>
        {saved && <span className="up">{saved}</span>}
      </div>
    </div>
  )
}
