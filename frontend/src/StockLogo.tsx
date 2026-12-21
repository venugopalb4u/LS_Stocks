import { useState } from 'react'
import { apiUrl } from './server'
import { withToken } from './auth'
import { short } from './util'

const COLORS = ['#2563eb', '#0f766e', '#b45309', '#7c3aed', '#be123c', '#15803d']

// The company's logo, or a coloured square with its initials when there is none.
export default function StockLogo({ symbol }: { symbol: string }) {
  const [failed, setFailed] = useState('')
  const name = short(symbol)
  const stock = /\.(NS|BO)$/i.test(symbol)
  if (stock && failed !== symbol)
    return <img className="slogo" src={withToken(apiUrl(`/api/logo/${encodeURIComponent(symbol)}`))} alt="" loading="lazy" onError={() => setFailed(symbol)} />
  const color = COLORS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length]
  return <span className="slogo initials" style={{ background: color }} aria-hidden="true">{name.replace(/[^A-Z0-9]/gi, '').slice(0, 2)}</span>
}
