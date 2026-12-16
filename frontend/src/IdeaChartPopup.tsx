import type { MutableRefObject } from 'react'
import type { Candles, Idea } from './api'
import ChartPopup from './ChartPopup'
import type { Theme } from './theme'
import { fmt } from './util'

/** A look at an idea's chart, with its entry / stop / target drawn, before deciding to add it to a watchlist. */
export default function IdeaChartPopup({ idea, theme, marketOpen, cache, addLabel, busy, error, onAdd, onOpen, onClose }: {
  idea: Idea; theme: Theme; marketOpen: boolean; cache: MutableRefObject<Map<string, Candles>>
  addLabel: string; busy: boolean; error?: string; onAdd: () => void; onOpen: () => void; onClose: () => void
}) {
  return (
    <ChartPopup symbol={idea.symbol} levels={{ entry: idea.entry, stop: idea.stop, target: idea.target }}
      theme={theme} marketOpen={marketOpen} cache={cache} onClose={onClose}
      header={<>
        <span className="muted">{idea.name}</span>
        <span className={`badge ${idea.action === 'BUY' ? 'buy' : idea.action === 'SELL' ? 'sell' : 'watch'}`}>{idea.action}</span>
        <span className="muted">Stop {fmt(idea.stop)} · Entry {fmt(idea.entry)} · Target {fmt(idea.target)}</span>
      </>}
      actions={<>
        {error && <span className="down">{error}</span>}
        {idea.in_watchlist
          ? <button className="idbtn open" onClick={onOpen}>✓ In watchlist · Open</button>
          : <button className="idbtn" disabled={busy} onClick={onAdd}>{busy ? 'Adding…' : addLabel}</button>}
      </>} />
  )
}
