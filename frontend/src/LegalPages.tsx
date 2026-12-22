import Brand from './Brand'
import { useEffect, useState, type ReactNode } from 'react'
import { BUSINESS as B, ONLINE_PAYMENTS } from './business'
import { apiUrl } from './server'

/** Public pages, readable without signing in: /legal/terms, /legal/privacy, /legal/refunds, /legal/contact, /legal/pricing. */
export const LEGAL_LINKS = [
  { id: 'pricing', label: 'Pricing' },
  { id: 'terms', label: 'Terms and Conditions' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'refunds', label: 'Refunds and Cancellation' },
  { id: 'contact', label: 'Contact us' },
].filter((l) => ONLINE_PAYMENTS || !['pricing', 'refunds'].includes(l.id)) // no prices or refunds while nothing is sold online

export function LegalFooter() {
  return (
    <nav className="legalfoot" aria-label="Policies">
      {LEGAL_LINKS.map((l) => <a key={l.id} href={`/legal/${l.id}`} target="_blank" rel="noreferrer">{l.label}</a>)}
      <span className="muted">© {new Date().getFullYear()} LS Stocks &amp; Venustechnosoft</span>
    </nav>
  )
}

const v = (x: string) => x || <mark>[to be added]</mark>

function Pricing() {
  const [plans, setPlans] = useState<{ id: string; label: string; days: number; price: string }[] | null>(null)
  useEffect(() => { fetch(apiUrl('/api/auth/plans')).then((r) => (r.ok ? r.json() : null)).then((d) => setPlans(d?.plans ?? [])).catch(() => setPlans([])) }, [])
  return (
    <>
      <p>New accounts get a free 3-day trial. After that, {B.product} is a prepaid subscription. Prices are in Indian rupees. There is no automatic renewal: you pay only when you choose to.</p>
      {plans === null ? <p>Loading prices…</p> : plans.length === 0 ? <p>Current prices are shown on the Subscribe screen inside the app.</p> : (
        <table><thead><tr><th>Plan</th><th>Access</th><th>Price</th></tr></thead>
          <tbody>{plans.map((p) => <tr key={p.id}><td>{p.label}</td><td>{p.days} days</td><td>{p.price || 'Shown in the app'}</td></tr>)}</tbody></table>
      )}
      <h3>Delivery</h3>
      <p>This is an online service; nothing is shipped. Access starts as soon as an online payment is confirmed. For payments made another way, access starts after we check them, within 48 hours.</p>
    </>
  )
}

const PAGES: Record<string, () => ReactNode> = {
  pricing: () => <Pricing />,
  terms: () => (
    <>
      <p>These terms apply when you use {B.product}, run by {v(B.legalName)} (“we”). By creating an account you accept them.</p>
      <h3>The service</h3>
      <p>{B.product} shows stock charts, indicators, scans, alerts and a record of your own portfolio. Prices and data come from third parties and can be delayed, incomplete or wrong. The service may be unavailable at times.</p>
      <h3>Not investment advice</h3>
      <p>Signals, ratings, entry, stop-loss and target levels are produced by automated rules for information and education. They are not a recommendation to buy or sell and do not take your circumstances into account. We are not acting as your investment adviser or research analyst. Trading and investing carry a risk of loss. You make your own decisions and are responsible for them.</p>
      <h3>Your account</h3>
      <p>Give correct details, keep your password private and do not share your account. You must be at least 18. We may suspend an account that is misused, shared, or used to copy or resell the data or the service.</p>
      <h3>Access levels</h3>
      {!ONLINE_PAYMENTS && <p>New accounts have education access. Full access is given by us on request, and we may set an end date for it or withdraw it if these terms are broken.</p>}
      {ONLINE_PAYMENTS && <p>Plans are prepaid for a fixed number of days and do not renew automatically. Renewing before a plan ends adds to the remaining time. See <a href="/legal/refunds">Refunds and Cancellation</a>.</p>}
      <h3>Liability</h3>
      <p>To the extent the law allows, we are not liable for trading losses or indirect damage from using the service, and our total liability is limited to any amount you paid us for your current access.</p>
      <h3>Changes and law</h3>
      <p>We may update these terms; the date above shows the latest version. Indian law applies, and courts at {v(B.city)} have jurisdiction.</p>
    </>
  ),
  privacy: () => (
    <>
      <p>This says what {v(B.legalName)} keeps when you use {B.product}, and why.</p>
      <h3>What we keep</h3>
      <ul>
        <li>Account: first and last name, mobile number, email address, username. Your password is stored only as a one-way hash.</li>
        <li>What you enter in the app: watchlists, portfolio purchases, alert settings and the alerts generated for you.</li>
        <li>Access: your access level, any request for full access and its dates{ONLINE_PAYMENTS ? ', payment or order ids. We never see or store your card, UPI PIN or bank login' : ''}.</li>
        <li>On your device: a sign-in token and your screen preferences, in browser storage. We do not use advertising cookies.</li>
      </ul>
      <h3>Why, and who else sees it</h3>
      <p>We use it to run your account, send the alerts you switch on, and handle access requests and support. We do not sell it. It is shared only with the services needed to do those things: {ONLINE_PAYMENTS ? 'the payment gateway (Razorpay), ' : ''}our hosting provider, and the email or WhatsApp provider that delivers your alerts; and with authorities when the law requires it.</p>
      <h3>How long, and your choices</h3>
      <p>We keep it while you have an account. Payment records are kept as long as tax and accounting law requires. You can edit your profile in Settings, and ask us to correct or delete your data by writing to {v(B.email)}. We answer within 30 days.</p>
    </>
  ),
  refunds: () => (
    <>
      <p>You can try {B.product} free for 3 days before paying.</p>
      <h3>Cancellation</h3>
      <p>Plans do not renew automatically, so there is nothing to cancel: a plan simply ends on its expiry date.</p>
      <h3>Refunds</h3>
      <p>Because access is given immediately, a plan that has been activated is not refundable. We refund in full when:</p>
      <ul>
        <li>money was taken but your plan was not activated, and we cannot activate it;</li>
        <li>you were charged more than once for the same purchase.</li>
      </ul>
      <p>Write to {v(B.email)} within 7 days of the payment with your username and payment id. Approved refunds go back to the original payment method within 5 to 7 working days.</p>
    </>
  ),
  contact: () => (
    <>
      <p>For help with your account or access:</p>
      <p><b>{v(B.legalName)}</b><br />{v(B.address)}</p>
      <p>Email: {B.email ? <a href={`mailto:${B.email}`}>{B.email}</a> : v('')}<br />Phone: {v(B.phone)}</p>
      <p>We reply within 2 working days.</p>
    </>
  ),
}

export default function LegalPage({ page }: { page: string }) {
  const id = LEGAL_LINKS.some((x) => x.id === page) ? page : 'terms'
  const title = LEGAL_LINKS.find((l) => l.id === id)!.label
  useEffect(() => { document.title = `${title} · ${B.product}` }, [title])
  return (
    <div className="legalpage">
      <article>
        <a className="logo" href="/"><Brand /> Stocks</a>
        <h1>{title}</h1>
        <p className="muted">Last updated: {B.updated}</p>
        {PAGES[id]()}
        <LegalFooter />
      </article>
    </div>
  )
}
