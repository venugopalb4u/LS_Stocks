import { useState } from 'react'
import { api, type WatchList } from './api'

/** The watchlist switcher: one tab per list, ✎ to rename or delete the current one, + to add another. */
export default function WatchTabs({ lists, active, onSelect, onChanged, market = 'in' }: {
  market?: string; lists: WatchList[]; active: number; onSelect: (id: number) => void; onChanged: () => Promise<void>
}) {
  const [edit, setEdit] = useState<'rename' | 'new' | null>(null)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const current = lists.find((l) => l.id === active)
  const close = () => { setEdit(null); setErr(''); setConfirmDel(false) }

  async function save() {
    if (!name.trim()) { setErr('Enter a name for the list'); return }
    try {
      if (edit === 'new') { const l = await api.createList(name, market); await onChanged(); onSelect(l.id) }
      else { await api.renameList(active, name); await onChanged() }
      close()
    } catch (e) { setErr((e as Error).message) }
  }
  async function remove() {
    if (!confirmDel) { setConfirmDel(true); return }
    try { await api.deleteList(active); await onChanged(); close() } catch (e) { setErr((e as Error).message); setConfirmDel(false) }
  }

  return (
    <div className="wtabs">
      <div className="wtabrow">
        {lists.map((l) => (
          <button key={l.id} className={l.id === active ? 'on' : ''} title={`${l.symbols.length} stocks. Double-click to rename.`}
            onClick={() => { onSelect(l.id); close() }} onDoubleClick={() => { onSelect(l.id); setName(l.name); setEdit('rename') }}>
            {l.name} <small>{l.symbols.length}</small>
          </button>
        ))}
        <button title="Rename or delete this list" onClick={() => { setName(current?.name ?? ''); setErr(''); setConfirmDel(false); setEdit(edit === 'rename' ? null : 'rename') }}>✎</button>
        <button title="New watchlist" onClick={() => { setName(`List ${lists.length + 1}`); setErr(''); setEdit('new') }}>+</button>
      </div>
      {edit && (
        <div className="wtabedit">
          <input autoFocus className={err ? 'bad' : ''} value={name} maxLength={30} placeholder="List name" onFocus={(e) => e.target.select()}
            onChange={(e) => { setName(e.target.value); setErr('') }}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') close() }} />
          <button onClick={save}>{edit === 'new' ? 'Add' : 'Save'}</button>
          {edit === 'rename' && lists.length > 1 && <button className="del" onClick={remove}>{confirmDel ? 'Confirm delete' : 'Delete'}</button>}
          <button onClick={close}>×</button>
          {err && <div className="fielderr">{err}</div>}
          {confirmDel && <div className="muted wtabnote">Deletes this list. Stocks that are in no other list leave the watchlist.</div>}
        </div>
      )}
    </div>
  )
}
