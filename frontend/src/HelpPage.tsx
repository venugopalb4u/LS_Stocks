import { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import guide from '../../docs/CHART_GUIDE.md?raw'
import guideTe from '../../docs/GUIDE.te.md?raw'
import guideHi from '../../docs/GUIDE.hi.md?raw'
import { useLang } from './i18n'

// Screenshots dropped into docs/images show up here by themselves (the guide names the files it expects).
const shots = import.meta.glob('../../docs/images/*.{png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const shotUrl = (name: string) => Object.entries(shots).find(([p]) => p.endsWith('/' + name))?.[1]

/** GitHub-style anchor: "6.1 Trend channel" -> "61-trend-channel" */
export const slug = (t: string) => t.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-')
const textOf = (n: unknown): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : n && typeof n === 'object' && 'props' in n ? textOf((n as { props: { children?: unknown } }).props.children) : '')

// the guide is also read on GitHub: drop what only makes sense there (contents list, notes about adding screenshots), and turn each 📷 line into an image slot
const prepare = (md: string) => md
  .replace(/\r\n/g, '\n')
  .replace(/\*\*Contents\*\*[\s\S]*?\n---\n/, '')
  .replace(/> \*\*Screenshots\.\*\*[\s\S]*?\n\n/, '')
  .replace(/^📷 `([^`]+)`: (.*)$/gm, '\n![$2](shot:$1)\n')

type Section = { md: string; title: string; subs: { title: string; id: string }[]; id: string }
/** One topic per "##" heading; the "###" headings inside it are its sub-topics. */
const split = (md: string, intro: string): Section[] => prepare(md).split(/\n(?=## )/).map((part, i) => {
  const title = i === 0 ? intro : (part.match(/^## (.+)$/m)?.[1] ?? '').trim()
  const subs = [...part.matchAll(/^### (.+)$/gm)].map((m) => ({ title: m[1].trim(), id: slug(m[1]) }))
  return { md: part, title, subs, id: i === 0 ? 'top' : slug(title) }
})
const ALL: Record<'en' | 'te' | 'hi', Section[]> = { en: split(guide, 'Introduction'), te: split(guideTe, 'పరిచయం'), hi: split(guideHi, 'परिचय') }

const findIn = (sections: Section[], id: string) => {
  const s = sections.find((x) => x.id === id)
  if (s) return { sel: s.id, target: '' }
  const p = sections.find((x) => x.subs.some((u) => u.id === id))
  return p ? { sel: p.id, target: id } : null
}
/** Topic and link ids are the English slugs; a translated guide has the same sections in the same order, so map by position. */
const find = (sections: Section[], id: string) => {
  const direct = findIn(sections, id)
  if (direct || sections === ALL.en) return direct
  const en = ALL.en
  const i = en.findIndex((x) => x.id === id || x.subs.some((u) => u.id === id))
  if (i < 0 || !sections[i]) return null
  const j = en[i].subs.findIndex((u) => u.id === id)
  return { sel: sections[i].id, target: j >= 0 ? (sections[i].subs[j]?.id ?? '') : '' }
}

/** The user guide, read from docs/CHART_GUIDE.md so the page and the repository share one text. Pick a topic on the left to read it. */
export default function HelpPage({ topic }: { topic: string }) {
  const lang = useLang()
  const [full, setFull] = useState(false) // in Telugu or Hindi: the short guide in that language, or the full English one
  useEffect(() => { setFull(false) }, [lang]) // a new language shows its own short guide first
  const sections = lang === 'en' || full ? ALL.en : ALL[lang]
  const [q, setQ] = useState('')
  const [at, setAt] = useState(() => ({ ...(find(sections, topic) ?? { sel: 'top', target: '' }), n: 0 })) // n makes choosing the same topic again scroll back up
  const body = useRef<HTMLDivElement>(null)
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => (needle ? sections.filter((s) => s.md.toLowerCase().includes(needle)) : sections), [needle, sections])
  const go = (id: string) => { const f = find(sections, id); if (f) setAt((a) => ({ ...f, n: a.n + 1 })) }
  useEffect(() => { setQ(''); setAt((a) => ({ sel: 'top', target: '', n: a.n + 1 })) }, [lang, full]) // another language is another text: start at its top

  // open at the topic that was asked for (the "?" buttons next to the features)
  useEffect(() => { if (topic) { setQ(''); go(topic) } }, [topic])

  // show the chosen topic from its top, or scroll to the sub-topic
  useEffect(() => {
    const t = window.setTimeout(() => {
      const el = at.target ? document.getElementById(at.target) : null
      if (el) el.scrollIntoView({ block: 'start' })
      else body.current?.scrollTo({ top: 0 })
    }, 20)
    return () => window.clearTimeout(t)
  }, [at])

  const idx = shown.findIndex((s) => s.id === at.sel)
  const section = sections.find((s) => s.id === at.sel) ?? sections[0]
  const localised = lang !== 'en'
  const prev = idx > 0 ? shown[idx - 1] : null
  const next = idx >= 0 && idx < shown.length - 1 ? shown[idx + 1] : null

  return (
    <div className="helppage">
      <aside className="helptoc">
        <div className="searchbox">
          <input value={q} placeholder="Search the guide" aria-label="Search the guide" onChange={(e) => setQ(e.target.value)} />
          {q && <button className="iconbtn sm" title="Clear" onClick={() => setQ('')}>×</button>}
        </div>
        {localised && <button className="helpfull" onClick={() => setFull((v) => !v)}>{full ? (lang === 'te' ? '← తెలుగు సంక్షిప్త మార్గదర్శి' : '← हिन्दी संक्षिप्त गाइड') : (lang === 'te' ? 'పూర్తి ఆంగ్ల మార్గదర్శి (English) →' : 'पूरी अंग्रेज़ी गाइड (English) →')}</button>}
        <nav>
          {shown.map((s) => {
            const open = s.id === at.sel
            return (
              <div key={s.id} className="helpgrp">
                <button className={`helptop ${open ? 'on' : ''}`} aria-expanded={s.subs.length ? open : undefined} onClick={() => go(s.id)}>
                  {s.subs.length > 0 && <span className="chev" aria-hidden="true">{open ? '▾' : '▸'}</span>}{s.title}
                </button>
                {open && s.subs.map((u) => (
                  <button key={u.id} className={`helpsub ${at.target === u.id ? 'on' : ''}`} onClick={() => go(u.id)}>{u.title}</button>
                ))}
              </div>
            )
          })}
          {!shown.length && <div className="muted pad8">Nothing matches “{q}”.</div>}
        </nav>
      </aside>
      <div className="helpbody" ref={body}>
        <Markdown
          remarkPlugins={[remarkGfm]}
          urlTransform={(u) => u}
          components={{
            h3: ({ children }) => <h3 id={slug(textOf(children))}>{children}</h3>,
            a: ({ href = '', children }) =>
              href.startsWith('#') ? <a href={href} onClick={(e) => { e.preventDefault(); setQ(''); go(slug(decodeURIComponent(href.slice(1)))) }}>{children}</a>
                : /^https?:/.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
                  : <span>{children}</span>,
            img: ({ src = '', alt = '' }) => {
              if (!src.startsWith('shot:')) return <img src={src} alt={alt} />
              const url = shotUrl(src.slice(5))
              return url
                ? <figure className="helpshot"><img src={url} alt={alt} /><figcaption>{alt}</figcaption></figure>
                : <div className="helpshot missing">Screenshot to come: {alt}</div>
            },
          }}
        >{section.md.replace(/\n---\s*$/, '')}</Markdown>
        <div className="helpnav">
          {prev ? <button onClick={() => go(prev.id)}>← {prev.title}</button> : <span />}
          {next && <button onClick={() => go(next.id)}>{next.title} →</button>}
        </div>
      </div>
    </div>
  )
}
