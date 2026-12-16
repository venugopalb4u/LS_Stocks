import type { Signal } from './api'
import { actionClass } from './util'

export default function Badge({ s, long }: { s?: Signal; long?: boolean }) {
  if (!s) return <span className="badge watch">…</span>
  const text = long ? (s.label ?? s.action) : s.action
  return <span className={`badge ${actionClass(s.action)}`} title={`score ${s.score}, ${s.confidence}% of weight agrees`}>{text}</span>
}
