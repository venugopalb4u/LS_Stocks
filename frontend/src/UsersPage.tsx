import { useCallback, useEffect, useState } from 'react'
import { apiUrl } from './server'
import { authHeader, token, type Profile } from './auth'
import SubscriptionBar from './SubscriptionBar'
import { ONLINE_PAYMENTS } from './business'

type Tab = 'requests' | 'near' | 'active' | 'expired' | 'all'
interface Pay { id: number; user: string; plan: string; amount: number; status: string; payment_id: string; created_at: string; paid_at: string }
interface Data { plans: Record<string, string>; roles: Record<string, string>; near_days: number; users: Profile[]; total: number; page: number; pages: number; counts: Record<Tab, number> }

const TABS: { id: Tab; label: string }[] = [
  { id: 'requests', label: 'Access requests' },
  { id: 'near', label: 'Near to expire' },
  { id: 'active', label: 'Active' },
  { id: 'expired', label: 'Expired' },
  { id: 'all', label: 'All users' },
]
const EMPTY: Record<Tab, string> = {
  requests: 'No one is waiting for full access.',
  near: 'No plan ends soon.',
  active: 'No running plans.',
  expired: 'No expired accounts.',
  all: 'No users found.',
}

/** The admin's Users page: tabs for full-access requests, plans about to end, active and expired ones, with search by name, mobile or email. */
export default function UsersPage() {
  const [tab, setTab] = useState<Tab>('requests')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('') // the search sent to the server, a moment after typing stops
  const [page, setPage] = useState(1)
  const [role, setRole] = useState('') // '' = every role
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [payments, setPayments] = useState<Pay[] | null>(null) // the Payments view, which is not a filter of users
  const [first, setFirst] = useState(true) // open on the first tab that has something in it

  useEffect(() => { const t = window.setTimeout(() => { setTerm(q.trim()); setPage(1); if (q.trim()) setTab('all') }, 300); return () => window.clearTimeout(t) }, [q])

  const load = useCallback(async () => {
    try {
      const u = new URLSearchParams({ tab, q: term, role, page: String(page), size: '15' })
      const r = await fetch(apiUrl(`/api/admin/users?${u}`), { headers: authHeader() })
      if (!r.ok) throw new Error()
      const d: Data = await r.json()
      setData(d); setErr('')
      if (first) { setFirst(false); if (tab === 'requests' && d.counts.requests === 0) setTab(d.counts.near ? 'near' : 'all') }
    } catch { setErr('Could not load the users') }
  }, [tab, term, role, page, first])
  useEffect(() => { void load() }, [load])

  const showPayments = () => { setPayments([]); fetch(apiUrl('/api/admin/payments'), { headers: authHeader() }).then((r) => r.json()).then(setPayments).catch(() => setErr('Could not load the payments')) }

  async function send(path: string, body: object, method = 'PUT') {
    setBusy(true); setErr('')
    try {
      const r = await fetch(apiUrl(path), { method, headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify(body) })
      if (!r.ok) { const b = await r.json().catch(() => null); setErr(typeof b?.detail === 'string' ? b.detail : `Failed (${r.status})`) }
      else await load()
    } catch { setErr('Cannot reach the server') }
    setBusy(false)
  }

  return (
    <div className="page userspage">
      <h2>Users</h2>
      {ONLINE_PAYMENTS && <div className="usertabs" role="tablist" aria-label="View">
        <button role="tab" aria-selected={!payments} className={!payments ? 'on' : ''} onClick={() => setPayments(null)}>Users</button>
        <button role="tab" aria-selected={!!payments} className={payments ? 'on' : ''} onClick={showPayments}>Payments</button>
      </div>}
      {payments ? (
        <div className="payments">
          {payments.length === 0 ? <div className="muted usersempty">No payments yet.</div> : (
            <table><thead><tr><th>When</th><th>User</th><th>Plan</th><th>Amount</th><th>Status</th><th>Payment id</th></tr></thead>
              <tbody>{payments.map((p) => (
                <tr key={p.id}><td>{new Date(p.paid_at || p.created_at).toLocaleString()}</td><td>{p.user}</td><td>{data?.plans[p.plan] ?? p.plan}</td><td>₹{p.amount.toLocaleString()}</td>
                  <td className={p.status === 'paid' ? 'up' : 'muted'}>{p.status === 'paid' ? 'Paid' : 'Not completed'}</td><td className="muted">{p.payment_id}</td></tr>
              ))}</tbody></table>
          )}
        </div>
      ) : (<>
      <div className="userfilters">
        <input className="usersearch" type="search" value={q} placeholder="Search by name, mobile or email" aria-label="Search users"
          onChange={(e) => setQ(e.target.value)} />
        <select className="rolefilter" value={role} aria-label="Filter by role" onChange={(e) => { setRole(e.target.value); setPage(1) }}>
          <option value="">All roles</option>
          {Object.entries(data?.roles ?? { admin: 'Admin', user: 'User' }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="usertabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`${tab === t.id ? 'on' : ''} ${t.id === 'requests' && data?.counts.requests ? 'hot' : ''}`}
            onClick={() => { setTab(t.id); setPage(1) }}>
            {t.label}{data && <span className="cnt">{data.counts[t.id]}</span>}
          </button>
        ))}
      </div>
      <div className="muted hint">
        {tab === 'near' ? `Plans with ${data?.near_days ?? 7} days or fewer left, the closest to ending first. ` : ''}
        {tab === 'requests' ? 'Grant full access once you are satisfied, or dismiss the request. ' : ''}A plan starts now; Extend adds its length to the time left.
      </div>
      {err && <div className="banner" role="alert">{err}</div>}
      {!data ? <div className="muted">Loading…</div> : data.users.length === 0 ? <div className="muted usersempty">{term ? `Nobody matches “${term}”.` : role ? `No ${(data.roles[role] ?? role).toLowerCase()} accounts here.` : EMPTY[tab]}</div> : data.users.map((u) => {
        const p = pick[u.username] ?? ((['ended', 'trial'].includes(u.subscription.plan) ? '1m' : u.subscription.plan))
        const who = `${u.first_name} ${u.last_name}`.trim() || u.username
        const self = u.username === token.user()
        return (
          <div className="usrow" key={u.username}>
            <div>
              <b>{who}</b> <span className="rolechip">{u.role}</span> {u.mode === 'education' && <span className="rolechip edu">education</span>}
              <div className="muted hint">{u.username}{u.email && u.email !== u.username && ` · ${u.email}`}{u.mobile && ` · ${u.mobile}`}</div>
              <div className="muted hint">Member since {u.member_since}</div>
            </div>
            <SubscriptionBar sub={u.subscription} />
            {u.role !== 'admin' && (
              <label className="row accessrow">Access
                <select value={u.mode} disabled={busy} aria-label={`Access for ${u.username}`} onChange={(e) => send(`/api/admin/users/${u.username}/mode`, { mode: e.target.value })}>
                  <option value="education">Education only</option>
                  <option value="full">Full features</option>
                </select>
              </label>
            )}
            {u.requested_plan && (
              <div className="banner reqrow">
                <span>Asked for <b>full access</b>.{u.payment_ref && <> Reference: <b>{u.payment_ref}</b>.</>}</span>
                <span className="row">
                  <button className="primary" disabled={busy} onClick={() => send(`/api/admin/users/${u.username}/mode`, { mode: 'full' })}>Grant full access</button>
                  <button disabled={busy} onClick={() => send(`/api/admin/users/${u.username}/request`, {}, 'DELETE')}>Dismiss</button>
                </span>
              </div>
            )}
            <div className="row">
              <select value={p} onChange={(e) => setPick({ ...pick, [u.username]: e.target.value })} aria-label={`Plan for ${u.username}`}>
                {Object.entries(data.plans).filter(([k]) => k !== 'trial' || u.subscription.plan === 'trial').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button disabled={busy} onClick={() => send(`/api/admin/users/${u.username}/plan`, { plan: p })}>Start</button>
              <button disabled={busy || ['free', 'ended', 'trial'].includes(p)} onClick={() => send(`/api/admin/users/${u.username}/plan`, { plan: p, extend: true })}>Extend</button>
              {!self && <button disabled={busy} onClick={() => send(`/api/admin/users/${u.username}/role`, { role: u.role === 'admin' ? 'user' : 'admin' })}>{u.role === 'admin' ? 'Make user' : 'Make admin'}</button>}
            </div>
          </div>
        )
      })}
      </>)}
      {!payments && data && data.pages > 1 && (
        <div className="row pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Previous</button>
          <span className="muted">Page {data.page} of {data.pages} · {data.total} users</span>
          <button disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next ›</button>
        </div>
      )}
    </div>
  )
}
