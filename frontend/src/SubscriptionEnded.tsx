import Brand from './Brand'
import { signOut, type Profile } from './auth'
import { useState } from 'react'
import SubscriptionBar from './SubscriptionBar'
import SubscribePanel from './SubscribePanel'
import RequestAccess from './RequestAccess'
import { ONLINE_PAYMENTS } from './business'

/** Shown instead of the app when the account's subscription has ended. */
export default function SubscriptionEnded({ profile: first, onRecheck }: { profile: Profile | null; onRecheck: () => void }) {
  const [profile, setProfile] = useState(first)
  return (
    <div className="serversetup">
      <div className="logo"><Brand /> Stocks</div>
      <h2>Your access has ended</h2>
      {ONLINE_PAYMENTS && profile && <SubscriptionBar sub={profile.subscription} />}
      <p className="muted">Your portfolio, watchlists and alerts are kept.</p>
      {profile && (ONLINE_PAYMENTS ? <SubscribePanel profile={profile} onSent={setProfile} onPaid={onRecheck} /> : <RequestAccess profile={profile} onSent={setProfile} />)}
      <button onClick={onRecheck}>Check my access again</button>
      <button onClick={signOut}>Sign out</button>
    </div>
  )
}
