import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { LANGS, setLang, useLang } from './i18n'

/** Language picker: English (default), తెలుగు, हिन्दी. A compact button so it fits the top bar on a phone too. */
export default function LangSelect({ className = '' }: { className?: string }) {
  const lang = useLang()
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState({ top: 0, right: 8 })
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!btn.current?.contains(t) && !menu.current?.contains(t)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc) }
  }, [open])
  const cur = LANGS.find((l) => l.id === lang) ?? LANGS[0]
  return (
    <>
      <button ref={btn} className={`langbtn ${className}`} translate="no" aria-haspopup="menu" aria-expanded={open} title="Language / భాష / भाषा"
        onClick={() => { const b = btn.current!.getBoundingClientRect(); setAt({ top: b.bottom + 6, right: Math.max(8, window.innerWidth - b.right) }); setOpen((v) => !v) }}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></svg>
        <span>{cur.short}</span>
      </button>
      {open && createPortal(
        <div className="langmenu" role="menu" translate="no" ref={menu} style={{ top: at.top, right: at.right }}>
          {LANGS.map((l) => (
            <button key={l.id} role="menuitemradio" aria-checked={l.id === lang} className={l.id === lang ? 'on' : ''} onClick={() => { setLang(l.id); setOpen(false) }}>
              <span>{l.name}</span>{l.id === lang && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
