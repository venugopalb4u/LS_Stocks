import { useBackClose } from './backNav'
import { useEffect } from 'react'
import type { Profile } from './auth'
import SubscriptionBar from './SubscriptionBar'
import SubscribePanel from './SubscribePanel'
import RequestAccess from './RequestAccess'
import { ONLINE_PAYMENTS } from './business'

/** The plans and the payment, in a window over whatever the person is doing. */
export default function SubscribeModal({ profile, onSent, onClose }: { profile: Profile; onSent: (p: Profile) => void; onClose: () => void }) {
  useBackClose(true, onClose)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  const trial = profile.subscription.plan === 'trial'
  return (
    <div className="modalback" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modalbox" role="dialog" aria-modal="true" aria-label="Full access">
        <div className="modalhead">
          <b>{!ONLINE_PAYMENTS ? 'Request full access' : trial ? 'Subscribe to keep your access' : 'Renew your subscription'}</b>
          <button className="iconbtn" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        {!profile.subscription.permanent && <SubscriptionBar sub={profile.subscription} />}
        {ONLINE_PAYMENTS ? <SubscribePanel profile={profile} onSent={onSent} onPaid={onClose} /> : <RequestAccess profile={profile} onSent={onSent} />}
      </div>
    </div>
  )
}
