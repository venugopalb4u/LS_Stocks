import { signOut, type Profile } from './auth'
import { useState } from 'react'
import SubscriptionBar from './SubscriptionBar'
import SubscribePanel from './SubscribePanel'

/** Shown instead of the app when the account's subscription has ended. */
export default function SubscriptionEnded({ profile: first, onRecheck }: { profile: Profile | null; onRecheck: () => void }) {
  const [profile, setProfile] = useState(first)
  const trial = profile?.subscription.plan === 'trial'
  return (
    <div className="serversetup">
      <div className="logo"><span className="mark">LS</span> Stocks</div>
      <h2>{trial ? 'Your 3-day trial has ended' : 'Your subscription has ended'}</h2>
      {profile && <SubscriptionBar sub={profile.subscription} />}
      <p className="muted">Subscribe to keep using LS Stocks. Your portfolio, watchlists and alerts are kept.</p>
      {profile && <SubscribePanel profile={profile} onSent={setProfile} />}
      <button onClick={onRecheck}>Check my access again</button>
      <button onClick={signOut}>Sign out</button>
    </div>
  )
}
