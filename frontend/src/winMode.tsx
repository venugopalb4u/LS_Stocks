import { useState, type CSSProperties } from 'react'

/** Same zoom steps as the .shell rules in App.css (large monitors scale the whole app up). */
export const scale = () => (window.innerWidth >= 3000 ? 1.7 : window.innerWidth >= 2300 ? 1.35 : window.innerWidth >= 1800 ? 1.15 : 1)

export type WinMode = 'normal' | 'max' | 'min'

/** Minimise / maximise state for a floating window: `style(normal)` returns the box style for the current mode. */
export function useWinMode() {
  const [mode, setMode] = useState<WinMode>('normal')
  const style = (normal: CSSProperties): CSSProperties => {
    const k = scale(), vw = window.innerWidth / k, vh = window.innerHeight / k
    if (mode === 'max') return { left: 0, top: 0, width: vw, height: vh }
    if (mode === 'min') return { left: Math.max(0, vw - 480), top: 'auto', bottom: 8, width: 460, height: 'auto' }
    return normal
  }
  return { mode, setMode, style }
}

/** The – ☐ × buttons of a window title bar (minimise and maximise are hidden on phones, where windows are bottom sheets). */
export function WinButtons({ mode, setMode, onClose }: { mode: WinMode; setMode: (m: WinMode) => void; onClose: () => void }) {
  return (
    <>
      <button className="iconbtn sm winbtn" title={mode === 'min' ? 'Restore' : 'Minimise to a title bar'} onClick={() => setMode(mode === 'min' ? 'normal' : 'min')}>{mode === 'min' ? '❐' : '–'}</button>
      <button className="iconbtn sm winbtn" title={mode === 'max' ? 'Restore the size' : 'Maximise to the full screen'} onClick={() => setMode(mode === 'max' ? 'normal' : 'max')}>{mode === 'max' ? '❐' : '☐'}</button>
      <button className="iconbtn sm" title="Close (Esc)" onClick={onClose}>×</button>
    </>
  )
}
