import { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import guide from '../../docs/CHART_GUIDE.md?raw'

// Screenshots dropped into docs/images show up here by themselves (the guide names the files it expects).
const shots = import.meta.glob('../../docs/images/*.{png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const shotUrl = (name: string) => Object.entries(shots).find(([p]) => p.endsWith('/' + name))?.[1]

/** GitHub-style anchor: "6.1 Trend channel" -> "61-trend-channel" */
export const slug = (t: string) => t.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-')
const textOf = (n: unknown): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : n && typeof n === 'object' && 'props' in n ? textOf((n as { props: { children?: unknown } }).props.children) : '')

// the guide is also read on GitHub: drop what only makes sense there (contents list, notes about adding screenshots), and turn each 📷 line into an image slot
const prepared = guide
  .replace(/\r\n/g, '\n')
  .replace(/\*\*Contents\*\*[\s\S]*?\n---\n/, '')
  .replace(/> \*\*Screenshots\.\*\*[\s\S]*?\n\n/, '')
  .replace(/^📷 `([^`]+)`: (.*)$/gm, '\n![$2](shot:$1)\n')

/** One topic per "##" heading; the "###" headings inside it are its sub-topics. */
const sections = prepared.split(/\n(?=## )/).map((md, i) => {
  const title = i === 0 ? 'Introduction' : (md.match(/^## (.+)$/m)?.[1] ?? '').trim()
  const subs = [...md.matchAll(/^### (.+)$/gm)].map((m) => ({ title: m[1].trim(), id: slug(m[1]) }))
  return { md, title, subs, id: i === 0 ? 'top' : slug(title) }
})

const find = (id: string) => {
  const s = sections.find((x) => x.id === id)
  if (s) return { sel: s.id, target: '' }
  const p = sections.find((x) => x.subs.some((u) => u.id === id))
  return p ? { sel: p.id, target: id } : null
}

/** The user guide, read from docs/CHART_GUIDE.md so the page and the repository share one text. Pick a topic on the left to read it. */
export default function HelpPage({ topic }: { topic: string }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(() => ({ ...(find(topic) ?? { sel: 'top', target: '' }), n: 0 })) // n makes choosing the same topic again scroll back up
  const body = useRef<HTMLDivElement>(null)
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => (needle ? sections.filter((s) => s.md.toLowerCase().includes(needle)) : sections), [needle])
  const go = (id: string) => { const f = find(id); if (f) setAt((a) => ({ ...f, n: a.n + 1 })) }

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
  const prev = idx > 0 ? shown[idx - 1] : null
  const next = idx >= 0 && idx < shown.length - 1 ? shown[idx + 1] : null

  return (
    <div className="helppage">
      <aside className="helptoc">
        <div className="searchbox">
          <input value={q} placeholder="Search the guide" aria-label="Search the guide" onChange={(e) => setQ(e.target.value)} />
          {q && <button className="iconbtn sm" title="Clear" onClick={() => setQ('')}>×</button>}
        </div>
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
