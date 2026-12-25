import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_IND, macdReading, rsiReading, validateMacd, validateRsi, type IndSettings } from './indicatorCalc'
import { useDrag } from './useDrag'
import { defaultParams, validateParams, type IndDef, type Out, type Params } from './indicatorLib'

export type Which = 'rsi' | 'macd'
export interface OpenPop { which: string; kind: 'menu' | 'info' } // which: 'rsi' | 'macd' | 'x:<extra id>'
export interface ExtraRow { id: string; name: string; shown: boolean; latest: string }

const Eye = ({ off }: { off?: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
    {off && <path d="M3 3l18 18" />}
  </svg>
)

/** TradingView-style legend at the top-left of the chart: one row per indicator with 👁 show/hide, ⋯ settings, ⓘ how to read. */
export function IndLegend({ ind, rsiNow, macdNow, onToggle, onOpen, extras, onToggleExtra, onRemoveExtra, slot, top, mode, onMode }: {
  mode?: 'min' | 'max'; onMode?: (m: 'min' | 'max' | undefined) => void // a panel row can minimise or maximise its own panel
  slot?: 'rsi' | 'macd'; top?: number // slot: the row sits inside that indicator's own pane (at `top` px); without it this is the top-left legend
  ind: IndSettings; rsiNow: number | null; macdNow: { m?: number; s?: number }
  onToggle: (w: Which) => void; onOpen: (p: OpenPop) => void
  extras: ExtraRow[]; onToggleExtra: (id: string) => void; onRemoveExtra: (id: string) => void
}) {
  const [collapsed, setCollapsed] = useState(true) // minimised until the user opens it
  const row = (which: string, shown: boolean, name: string, values: string, toggle: () => void, remove?: () => void, closeLeft = false) => {
    const tag = which.startsWith('x:') ? name : which.toUpperCase()
    return (
      <div className={`indrow ${shown ? '' : 'off'}`} data-ind key={which}>
        {closeLeft && <button className="indclose" title={`Close ${tag} (hide this panel)`} aria-label={`Close ${tag}`} onClick={toggle}>×</button>}
        <span className="indname">{name}</span>
        {shown && <span className="indvals">{values}</span>}
        <button title={shown ? `Hide ${tag}` : `Show ${tag}`} onClick={toggle}><Eye off={!shown} /></button>
        <button title={`${tag} settings`} onClick={() => onOpen({ which, kind: 'menu' })}>⋯</button>
        <button title={`How to read ${tag} to decide buy or sell`} onClick={() => onOpen({ which, kind: 'info' })}>ⓘ</button>
        {closeLeft && onMode && <>
          <button className="indwin" title={mode === 'min' ? 'Restore the panel' : 'Minimise the panel'} onClick={() => onMode(mode === 'min' ? undefined : 'min')}>{mode === 'min' ? '▢' : '–'}</button>
          <button className="indwin" title={mode === 'max' ? 'Restore the panel' : 'Maximise the panel'} onClick={() => onMode(mode === 'max' ? undefined : 'max')}>{mode === 'max' ? '❐' : '☐'}</button>
        </>}
        {remove && <button title={`Remove ${tag}`} onClick={remove}>×</button>}
      </div>
    )
  }
  const rsiRow = () => row('rsi', ind.showRsi, `RSI (${ind.rsiPeriod})  ${ind.rsiLow}/${ind.rsiHigh}`, rsiNow === null ? '' : rsiNow.toFixed(2), () => onToggle('rsi'), undefined, !!slot)
  const macdRow = () => row('macd', ind.showMacd, `MACD (${ind.macdFast}, ${ind.macdSlow}, ${ind.macdSignal})`, macdNow.m === undefined ? '' : `${macdNow.m.toFixed(2)}  ${macdNow.s?.toFixed(2)}`, () => onToggle('macd'), undefined, !!slot)
  if (slot) return <div className="indlegend inpane" style={{ top }}>{slot === 'rsi' ? rsiRow() : macdRow()}</div>
  return (
    <div className="indlegend">
      <button className="indcollapse" data-ind title={collapsed ? 'Show indicator controls' : 'Collapse'} onClick={() => setCollapsed(!collapsed)}>{collapsed ? '▾ Indicators' : '▴'}</button>
      {!collapsed && (
        <>
          {!ind.showRsi && rsiRow()}
          {!ind.showMacd && macdRow()}
          {extras.map((x) => row(`x:${x.id}`, x.shown, x.name, x.latest, () => onToggleExtra(x.id), () => onRemoveExtra(x.id)))}
        </>
      )}
    </div>
  )
}

/** Settings popover with inline validation (red-bordered fields, message under each). */
function Menu({ which, ind, onApply, onClose, drag }: { which: Which; ind: IndSettings; onApply: (p: Partial<IndSettings>) => void; onClose: () => void; drag: object }) {
  const keys = which === 'rsi' ? (['rsiPeriod', 'rsiHigh', 'rsiLow'] as const) : (['macdFast', 'macdSlow', 'macdSignal'] as const)
  const labels: Record<string, string> = {
    rsiPeriod: 'Period (bars)', rsiHigh: 'Overbought level', rsiLow: 'Oversold level',
    macdFast: 'Fast EMA', macdSlow: 'Slow EMA', macdSignal: 'Signal EMA',
  }
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(keys.map((k) => [k, String(ind[k])])))
  const [errs, setErrs] = useState<Record<string, string>>({})

  function apply() {
    const e = which === 'rsi' ? validateRsi(draft as never) : validateMacd(draft as never)
    setErrs(e)
    if (Object.keys(e).length) return
    onApply(Object.fromEntries(keys.map((k) => [k, Number(draft[k])])))
    onClose()
  }
  function reset() {
    const d = Object.fromEntries(keys.map((k) => [k, String(DEFAULT_IND[k])]))
    setDraft(d); setErrs({})
    onApply(Object.fromEntries(keys.map((k) => [k, DEFAULT_IND[k]])))
  }
  return (
    <>
      <div className="indpophead" {...drag}><b>{which === 'rsi' ? 'RSI settings' : 'MACD settings'}</b><button className="iconbtn sm" onClick={onClose} title="Close">×</button></div>
      {keys.map((k) => (
        <label key={k} className="field">
          <span className="flabel">{labels[k]}</span>
          <input className={errs[k] ? 'bad' : ''} value={draft[k]} inputMode="decimal"
            onChange={(e) => { setDraft({ ...draft, [k]: e.target.value }); setErrs({ ...errs, [k]: '' }) }}
            onKeyDown={(e) => e.key === 'Enter' && apply()} />
          {errs[k] && <span className="fielderr">{errs[k]}</span>}
        </label>
      ))}
      {which === 'rsi'
        ? <div className="muted hint">The dashed lines on the RSI chart move to these levels. Common: 70/30; stricter 80/20.</div>
        : <div className="muted hint">Standard is 12, 26, 9. Smaller numbers react faster but give more false signals.</div>}
      <div className="row"><button className="primary" onClick={apply}>Apply</button><button onClick={reset}>Reset to default</button></div>
    </>
  )
}

function Info({ which, ind, reading, onClose, drag }: { which: Which; ind: IndSettings; reading: { tone: string; text: string }; onClose: () => void; drag: object }) {
  return (
    <>
      <div className="indpophead" {...drag}><b>{which === 'rsi' ? 'How to use RSI' : 'How to use MACD'}</b><button className="iconbtn sm" onClick={onClose} title="Close">×</button></div>
      <div className={`indnow ${reading.tone}`}><b>Right now:</b> {reading.text}</div>
      {which === 'rsi' ? (
        <ul className="indlist">
          <li><b>What it is:</b> a 0 to 100 score of how fast price has moved lately (over {ind.rsiPeriod} bars).</li>
          <li><b className="down">Sell / book profit:</b> RSI above <b>{ind.rsiHigh}</b> (overbought), best when price is also at resistance or RSI turns down from there.</li>
          <li><b className="up">Buy:</b> RSI below <b>{ind.rsiLow}</b> (oversold), best after it turns back up and price forms a green candle at support.</li>
          <li><b>40 to 60:</b> neutral. In an uptrend RSI mostly stays 40 to 80, so a dip to 40 to 50 is a buy-the-dip zone. In a downtrend it stays 20 to 60, so a rise to 50 to 60 is a selling zone.</li>
          <li><b>Divergence:</b> price makes a new high but RSI makes a lower high: the rally is weakening (sell warning). The reverse at lows is a buy warning.</li>
          <li><b>Tip:</b> trending stocks can stay overbought for weeks. Use RSI to time entries inside the trend line and channel, not alone.</li>
        </ul>
      ) : (
        <ul className="indlist">
          <li><b>What it is:</b> the gap between a fast ({ind.macdFast}) and slow ({ind.macdSlow}) average (blue line), its {ind.macdSignal}-bar average (orange signal line), and the difference as bars (histogram).</li>
          <li><b className="up">Buy:</b> MACD crosses <b>above</b> the signal line. Strongest when it happens below zero (a turn up from a low) or just after the histogram flips from red to green.</li>
          <li><b className="down">Sell:</b> MACD crosses <b>below</b> the signal line, especially from well above zero, or the green bars keep shrinking.</li>
          <li><b>Zero line:</b> MACD above zero means the uptrend has the upper hand; below zero, the downtrend.</li>
          <li><b>Divergence:</b> price makes a higher high while MACD makes a lower high: momentum is fading.</li>
          <li><b>Tip:</b> MACD lags and gives false crosses in sideways markets. Confirm with the trend line, pivots and volume.</li>
        </ul>
      )}
      <div className="muted hint">A guide to reading the indicator, not financial advice.</div>
    </>
  )
}

function ExtraMenu({ def, params, onApply, onRemove, onClose, drag }: { def: IndDef; params: Params; onApply: (p: Params) => void; onRemove: () => void; onClose: () => void; drag: object }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(def.params.map((x) => [x.key, String(params[x.key])])))
  const [errs, setErrs] = useState<Record<string, string>>({})
  const num = () => Object.fromEntries(def.params.map((x) => [x.key, draft[x.key].trim() === '' ? NaN : Number(draft[x.key])])) as Params
  function apply() {
    const e = validateParams(def, num())
    setErrs(e)
    if (Object.keys(e).length) return
    onApply(num()); onClose()
  }
  return (
    <>
      <div className="indpophead" {...drag}><b>{def.name} settings</b><button className="iconbtn sm" onClick={onClose} title="Close">×</button></div>
      {def.params.length === 0 && <div className="muted hint">{def.name} has no settings.</div>}
      {def.params.map((x) => (
        <label key={x.key} className="field">
          <span className="flabel">{x.label}</span>
          <input className={errs[x.key] ? 'bad' : ''} value={draft[x.key]} inputMode="decimal"
            onChange={(e) => { setDraft({ ...draft, [x.key]: e.target.value }); setErrs({ ...errs, [x.key]: '' }) }}
            onKeyDown={(e) => e.key === 'Enter' && apply()} />
          {errs[x.key] && <span className="fielderr">{errs[x.key]}</span>}
        </label>
      ))}
      <div className="row">
        {def.params.length > 0 && <button className="primary" onClick={apply}>Apply</button>}
        {def.params.length > 0 && <button onClick={() => { onApply(defaultParams(def)); setDraft(Object.fromEntries(def.params.map((x) => [x.key, String(x.def)]))); setErrs({}) }}>Reset to default</button>}
        <button onClick={() => { onRemove(); onClose() }}>Remove</button>
      </div>
    </>
  )
}

function ExtraInfo({ def, out, onClose, drag }: { def: IndDef; out: Out; onClose: () => void; drag: object }) {
  return (
    <>
      <div className="indpophead" {...drag}><b>How to use {def.name}</b><button className="iconbtn sm" onClick={onClose} title="Close">×</button></div>
      <div className="muted hint">{def.blurb}</div>
      <div className={`indnow ${out.reading.tone}`}><b>Right now:</b> {out.reading.text}</div>
      <ul className="indlist">{def.howto.map((h) => <li key={h}>{h}</li>)}</ul>
      <div className="muted hint">A guide to reading the indicator, not financial advice.</div>
    </>
  )
}

/** One popover (settings or info) near the pane it belongs to; closes on an outside click or Escape. */
export function IndPopover({ pop, ind, top, rsiNow, macdNow, onApply, onClose, extra, onApplyExtra, onRemoveExtra }: {
  pop: OpenPop; ind: IndSettings; top: number
  rsiNow: number | null; macdNow: { m?: number; s?: number; h: number[] }
  onApply: (p: Partial<IndSettings>) => void; onClose: () => void
  extra?: { def: IndDef; params: Params; out: Out }; onApplyExtra: (id: string, p: Params) => void; onRemoveExtra: (id: string) => void
}) {
  const { ref, pos, handle: drag } = useDrag('ls-indpop-pos', { x: 8, y: top + 28 })
  useEffect(() => {
    const down = (e: MouseEvent) => {
      const el = e.target as HTMLElement
      if (!ref.current?.contains(el) && !el.closest('[data-ind]')) onClose()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [onClose])

  // drag the bottom-right corner to resize; the settings popup and the "how to read" popup each remember their own size
  const sizeKey = `ls-indpop-size-${pop.kind}`
  const size = useMemo<{ width?: number; height?: number }>(() => {
    try { return JSON.parse(localStorage.getItem(sizeKey) ?? '{}') } catch { return {} }
  }, [sizeKey])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const first = `${el.style.width}|${el.style.height}`
    const ro = new ResizeObserver(() => {
      // width / height appear on the element only once it has been resized by hand (or restored)
      if (el.style.width && el.style.height && `${el.style.width}|${el.style.height}` !== first)
        localStorage.setItem(sizeKey, JSON.stringify({ width: parseInt(el.style.width), height: parseInt(el.style.height) }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [sizeKey, ref])

  const which = pop.which as Which
  const reading = which === 'rsi' ? rsiReading(rsiNow, ind.rsiHigh, ind.rsiLow) : macdReading(macdNow.m, macdNow.s, macdNow.h)
  return (
    <div ref={ref} key={pop.kind} className="indpop" style={{ left: pos.x, top: pos.y, ...size, maxHeight: `calc(100% - ${pos.y + 8}px)` }}>
      {extra
        ? (pop.kind === 'menu'
          ? <ExtraMenu drag={drag} key={extra.def.id} def={extra.def} params={extra.params} onApply={(p) => onApplyExtra(extra.def.id, p)} onRemove={() => onRemoveExtra(extra.def.id)} onClose={onClose} />
          : <ExtraInfo drag={drag} def={extra.def} out={extra.out} onClose={onClose} />)
        : pop.kind === 'menu'
          ? <Menu drag={drag} key={which} which={which} ind={ind} onApply={onApply} onClose={onClose} />
          : <Info drag={drag} which={which} ind={ind} reading={reading} onClose={onClose} />}
    </div>
  )
}
