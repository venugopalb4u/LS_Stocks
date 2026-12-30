import { useEffect, useState } from 'react'
import { PHRASES, TEMPLATES } from './i18nDict'

export type Lang = 'en' | 'te' | 'hi'
export const LANGS: { id: Lang; name: string; short: string }[] = [
  { id: 'en', name: 'English', short: 'EN' },
  { id: 'te', name: 'తెలుగు', short: 'తె' },
  { id: 'hi', name: 'हिन्दी', short: 'हि' },
]
const KEY = 'ls-lang'
const IDX: Record<Lang, number> = { en: 0, te: 1, hi: 2 }

let current: Lang = ((): Lang => { const v = localStorage.getItem(KEY); return v === 'te' || v === 'hi' ? v : 'en' })()

// lower-cased English phrase -> [te, hi]
const MAP = new Map<string, [string, string]>()
for (const [en, te, hi] of PHRASES) MAP.set(en.toLowerCase(), [te, hi])
const TPL = TEMPLATES.map(([re, te, hi]) => ({ re, out: [te, hi] as [string, string] }))

function lookup(core: string): string | undefined {
  const hit = MAP.get(core.toLowerCase())
  return hit ? hit[IDX[current] - 1] : undefined
}

/** English text -> the chosen language. Anything without a translation stays as it is. */
export function translate(text: string): string {
  if (current === 'en') return text
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!
  const [, lead, core, tail] = m
  if (!core) return text
  const wrap = (s: string) => lead + s + tail
  let out = lookup(core)
  if (out !== undefined) return wrap(out)
  const p = /^(.*?)([:：…\.]+)$/.exec(core) // "Signal:" / "Loading…" without their own entry
  if (p && p[1]) { out = lookup(p[1]); if (out !== undefined) return wrap(out + p[2]) }
  for (const t of TPL) { // sentences with a number inside: "View all 12 →"
    const x = t.re.exec(core)
    if (x) return wrap(t.out[IDX[current] - 1].replace(/\$(\d)/g, (_, i) => x[Number(i)] ?? ''))
  }
  if (core.includes(' · ')) { // "NSE closed · real-time": each part on its own
    const parts = core.split(' · '), done = parts.map((s) => translate(s))
    if (done.some((s, i) => s !== parts[i])) return wrap(done.join(' · '))
  }
  return text
}

type Rec = { en: string; out: string }
const texts = new WeakMap<Text, Rec>()
const ATTRS = ['title', 'placeholder', 'aria-label'] as const
const attrs = new WeakMap<Element, Record<string, Rec>>()
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'NOSCRIPT', 'CANVAS'])
const skipped = (el: Element | null) => { for (let e = el; e; e = e.parentElement) { if (SKIP.has(e.tagName) || e.getAttribute('translate') === 'no') return true } return false }
let busy = false

function doText(n: Text) {
  const rec = texts.get(n)
  const cur = n.data
  if (rec && cur === rec.out) { const out = translate(rec.en); if (out !== cur) { n.data = out; rec.out = out } return } // unchanged since we set it: only the language may have changed
  if (skipped(n.parentElement)) return
  const par = n.parentElement
  // one word beside other markup ("No <b>FII</b> buying") is a piece of a sentence, and on its own it would come out wrong
  if (par && par.childNodes.length > 1 && /^\s|\s$/.test(cur) && !/\s/.test(cur.trim())) { texts.set(n, { en: cur, out: cur }); return }
  const out = translate(cur)
  texts.set(n, { en: cur, out })
  if (out !== cur) n.data = out
}
function doAttrs(el: Element) {
  for (let e: Element | null = el; e; e = e.parentElement) if (e.getAttribute('translate') === 'no') return // (an input's placeholder is fine to translate; only its typed value is never touched)
  let rec = attrs.get(el)
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (v === null) continue
    const r = rec?.[a]
    if (r && v === r.out) { const out = translate(r.en); if (out !== v) { el.setAttribute(a, out); r.out = out } continue }
    const out = translate(v)
    if (!rec) { rec = {}; attrs.set(el, rec) }
    rec[a] = { en: v, out }
    if (out !== v) el.setAttribute(a, out)
  }
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { doText(root as Text); return }
  if (root.nodeType !== Node.ELEMENT_NODE) return
  const el = root as Element
  doAttrs(el)
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (n.nodeType === Node.TEXT_NODE) doText(n as Text); else doAttrs(n as Element) }
}

let observer: MutationObserver | null = null
function run(fn: () => void) { busy = true; try { fn() } finally { busy = false } }

/** Starts translating everything on screen, and whatever React adds later. Safe to call once at start-up. */
export function startTranslator() {
  if (observer) return
  document.documentElement.lang = current
  observer = new MutationObserver((muts) => {
    if (busy) return
    run(() => {
      for (const m of muts) {
        if (m.type === 'characterData') doText(m.target as Text)
        else if (m.type === 'attributes') doAttrs(m.target as Element)
        else m.addedNodes.forEach((n) => walk(n))
      }
    })
    observer?.takeRecords()
  })
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] })
  run(() => walk(document.body))
}

export function getLang(): Lang { return current }
export function setLang(l: Lang) {
  current = l
  localStorage.setItem(KEY, l)
  document.documentElement.lang = l
  run(() => walk(document.body))
  observer?.takeRecords()
  window.dispatchEvent(new Event('ls-lang'))
}
/** For code that builds a string (an alert, a title): translate it directly. */
export const t = translate
export function useLang(): Lang {
  const [l, setL] = useState(current)
  useEffect(() => { const f = () => setL(current); window.addEventListener('ls-lang', f); return () => window.removeEventListener('ls-lang', f) }, [])
  return l
}
