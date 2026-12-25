const MUTE_KEY = 'ls-sound-muted'
const DONE_KEY = 'ls-welcome-played'

export const soundMuted = () => localStorage.getItem(MUTE_KEY) === '1'
export const setSoundMuted = (m: boolean) => { try { localStorage.setItem(MUTE_KEY, m ? '1' : '0') } catch { /* private mode */ } }
const playedThisVisit = () => sessionStorage.getItem(DONE_KEY) === '1'

/** A short, soft two-note chime made in the browser (no sound file). */
function chime() {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return
  const ctx = new Ctx()
  const t0 = ctx.currentTime + 0.02
  ;[[659.25, 0], [880, 0.16]].forEach(([f, at]) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sine'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t0 + at)
    g.gain.exponentialRampToValueAtTime(0.18, t0 + at + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.7)
    o.connect(g).connect(ctx.destination)
    o.start(t0 + at); o.stop(t0 + at + 0.75)
  })
  window.setTimeout(() => { void ctx.close() }, 1500)
}

/** Says the greeting with the browser's own voice. */
export function playWelcome() {
  if (soundMuted()) return
  try { sessionStorage.setItem(DONE_KEY, '1') } catch { /* ignore */ }
  chime()
  const synth = window.speechSynthesis
  if (!synth) return
  window.setTimeout(() => {
    synth.cancel()
    const u = new SpeechSynthesisUtterance('Hello, welcome to L S Stocks. Understand the market before you trade it.')
    u.lang = 'en-IN'; u.rate = 0.95; u.pitch = 1.05; u.volume = 0.9
    const v = synth.getVoices().find((x) => /en[-_]IN/i.test(x.lang)) ?? synth.getVoices().find((x) => /^en/i.test(x.lang))
    if (v) u.voice = v
    synth.speak(u)
  }, 450)
}

/**
 * Greets the visitor once per visit. Browsers only allow sound after the person has touched the page, so if that has not happened yet
 * the greeting plays on the first click, tap or key press. Returns a function that removes the waiting listeners.
 */
export function greetOnce(): () => void {
  if (soundMuted() || playedThisVisit()) return () => {}
  if (navigator.userActivation?.hasBeenActive) { playWelcome(); return () => {} }
  const go = () => { off(); if (!playedThisVisit()) playWelcome() }
  const evs = ['pointerdown', 'keydown', 'touchstart'] as const
  const off = () => evs.forEach((e) => window.removeEventListener(e, go))
  evs.forEach((e) => window.addEventListener(e, go, { once: true, passive: true }))
  return off
}
