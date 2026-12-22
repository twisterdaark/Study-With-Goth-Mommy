import katex from 'katex'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ConfirmButton } from '../components/Confirm'
import { JobStatus, useJob } from '../components/Job'
import { Markdown } from '../components/Markdown'
import { QuickPdf } from '../components/ExportQuick'
import { formulasDoc } from '../lib/exportDoc'
import { courseTopic, isTopicOnly } from '../lib/ai'
import { download } from '../lib/backup'
import { inClaude } from '../lib/claude'
import type { Formula, FormulaGroup } from '../lib/db'
import { filterSheet, formulaCount, makeFormulaSheet, sheetToText, useMakingSheet } from '../lib/formulas'
import { nameOf, useSettings } from '../lib/settings'
import { useCourse } from './CourseLayout'
import './formulas.css'

/** LaTeX straight through KaTeX (cheaper than a Markdown pipeline per symbol, and never throws). */
function Tex({ tex, block }: { tex: string; block?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { displayMode: !!block, throwOnError: false, output: 'html' }), [tex, block])
  return <span className={block ? 'tex tex-block' : 'tex'} dangerouslySetInnerHTML={{ __html: html }} />
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // the clipboard API can be blocked inside a frame; the old way often still works there
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function Formulas() {
  const data = useCourse()
  const { course, units, materials } = data
  const settings = useSettings()
  const her = nameOf(settings)
  const job = useJob()
  const elsewhere = useMakingSheet(course.id) && !job.busy
  const [params, setParams] = useSearchParams()
  const unitId = params.get('unit') ?? ''
  const [query, setQuery] = useState('')
  const [note, setNote] = useState('')
  const sheet = course.formulaSheet ?? null
  const total = formulaCount(sheet)

  const make = () =>
    job.run(sheet ? `${her} is remaking your formula sheet` : `${her} is making your formula sheet`, async (opts) => {
      await makeFormulaSheet(data, opts)
      setQuery('')
    })

  // "Make a formula sheet" in a lesson's notes lands here with ?make=1: start straight away.
  const started = useRef(false)
  useEffect(() => {
    if (!params.has('make') || started.current) return
    started.current = true
    const next = new URLSearchParams(params)
    next.delete('make')
    setParams(next, { replace: true })
    if (!sheet && !elsewhere) void make()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const unitsWithFormulas = useMemo(() => units.filter((u) => sheet?.groups.some((g) => g.unitId === u.id)), [units, sheet])
  const shown = useMemo(() => (sheet ? filterSheet(sheet.groups, query, unitId || null) : []), [sheet, query, unitId])
  const shownCount = shown.reduce((n, g) => n + g.formulas.length, 0)
  const setUnit = (id: string) => setParams(id ? { unit: id } : {}, { replace: true })
  const title = `${course.name}: formula sheet`
  const busy = job.busy || elsewhere

  const flash = (t: string) => {
    setNote(t)
    window.setTimeout(() => setNote((n) => (n === t ? '' : n)), 4000)
  }

  if (!sheet)
    return (
      <div className="stack fs-page">
        <JobStatus job={job} />
        {elsewhere && <p className="notice">{her} is still writing your formula sheet. It shows up here the moment it's done.</p>}
        <section className="card fs-intro">
          <div className="fs-sigil" aria-hidden>
            Σ
          </div>
          <div className="stack tight">
            <h2 className="fs-intro-title">Your formula sheet</h2>
            <p className="muted fs-intro-lead">
              Every formula in {isTopicOnly(materials) ? `“${courseTopic(course)}”` : 'your materials'} on one page, grouped by topic, so
              you always know which one to reach for.
            </p>
            <ul className="fs-features">
              <li>
                <b>Σ</b> each formula, written out properly
              </li>
              <li>
                <b>x</b> what every symbol means, with its units
              </li>
              <li>
                <b>→</b> when to use it, and the words in a question that give it away
              </li>
              <li>
                <b>!</b> the classic mistake, and a one-line example
              </li>
            </ul>
            <div className="row wrap fs-intro-go">
              <button onClick={make} disabled={busy}>
                Make my formula sheet <span aria-hidden>›</span>
              </button>
              {isTopicOnly(materials) && <span className="muted small">No materials yet, so {her} uses the standard formulas for this topic.</span>}
            </div>
          </div>
        </section>
      </div>
    )

  const regen = (
    <ConfirmButton className="ghost small" ask="Make it again from your materials? This sheet gets replaced." yes="Remake it" onConfirm={() => void make()} disabled={busy}>
      ↻ Regenerate
    </ConfirmButton>
  )

  if (!total)
    return (
      <div className="stack fs-page">
        <JobStatus job={job} />
        <section className="card empty stack">
          <p>
            {her} read through everything and found no formulas in this course. It's ideas and words, not equations, so there's
            nothing to put on a sheet. Lucky you.
          </p>
          <p className="muted small">
            If you add slides or notes with formulas in them later, she can look again.
          </p>
          <div className="row">{regen}</div>
        </section>
      </div>
    )

  return (
    <div className="stack fs-page">
      <JobStatus job={job} />
      {elsewhere && <p className="notice">{her} is remaking this sheet. The new one replaces it when it's done.</p>}

      <div className="fs-tools card">
        <div className="fs-search">
          <span aria-hidden>⌕</span>
          <input
            type="search"
            placeholder="Search a formula, a symbol, or words like “at rest”"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search formulas"
          />
        </div>
        {unitsWithFormulas.length > 1 && (
          <select value={unitId} onChange={(e) => setUnit(e.target.value)} aria-label="Unit">
            <option value="">All units</option>
            {units.map(
              (u, i) =>
                unitsWithFormulas.includes(u) && (
                  <option key={u.id} value={u.id}>
                    {i + 1}. {u.title}
                  </option>
                ),
            )}
          </select>
        )}
        <div className="fs-actions">
          <span className="muted small fs-count">
            {query || unitId ? `${shownCount} of ${plural(total, 'formula')}` : `${plural(total, 'formula')} · ${plural(sheet.groups.length, 'topic')}`}
          </span>
          <button
            className="secondary small"
            onClick={async () => flash((await copyText(sheetToText(title, shown))) ? `Copied ${plural(shownCount, 'formula')}.` : "Couldn't copy here. Try Save instead.")}
            disabled={!shownCount}
          >
            Copy as text
          </button>
          <button
            className="secondary small"
            onClick={async () => {
              try {
                const r = await download(new Blob([sheetToText(title, shown)], { type: 'text/markdown' }), `${course.name} formula sheet.md`)
                if (r === 'downloaded') flash('Saved.')
              } catch (e) {
                flash(e instanceof Error ? e.message : String(e))
              }
            }}
            disabled={!shownCount}
          >
            Save
          </button>
          {!!shownCount && <QuickPdf doc={() => formulasDoc({ course: { ...course, formulaSheet: { ...sheet, groups: shown } }, units })} />}
          {!inClaude && (
            <button className="secondary small" onClick={() => window.print()}>
              Print
            </button>
          )}
          {regen}
        </div>
        {note && (
          <p className="small fs-note" role="status">
            {note}
          </p>
        )}
      </div>

      {unitId && (
        <p className="small muted fs-scope">
          Showing {units.find((u) => u.id === unitId)?.title ?? 'one unit'} only.{' '}
          <button className="link" onClick={() => setUnit('')}>
            Show the whole sheet
          </button>
        </p>
      )}

      {shown.length > 2 && !query && (
        <nav className="fs-jump" aria-label="Topics">
          {shown.map((g, i) => (
            <button key={i} className="fs-jump-btn" onClick={() => document.getElementById(`fs-g-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              {g.topic}
            </button>
          ))}
        </nav>
      )}

      {shown.length === 0 && (
        <section className="card empty stack">
          <p>{query ? `Nothing on the sheet matches “${query}”.` : 'No formulas from this unit.'}</p>
          <button className="secondary self-start" onClick={() => (query ? setQuery('') : setUnit(''))}>
            {query ? 'Clear the search' : 'Show the whole sheet'}
          </button>
        </section>
      )}

      {shown.map((g, i) => (
        <Group key={`${g.topic}-${i}`} group={g} index={i} unit={units.findIndex((u) => u.id === g.unitId)} unitTitle={units.find((u) => u.id === g.unitId)?.title} />
      ))}

      <p className="muted small fs-made">
        Made {new Date(sheet.madeAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} from{' '}
        {isTopicOnly(materials) ? 'the course topic' : 'your ticked materials'}. Regenerate it after you add new materials.
      </p>
    </div>
  )
}

function Group({ group, index, unit, unitTitle }: { group: FormulaGroup; index: number; unit: number; unitTitle?: string }) {
  return (
    <section className="card fs-group" id={`fs-g-${index}`}>
      <header className="fs-ghead">
        <h2 className="fs-topic">{group.topic}</h2>
        <span className="tag">{plural(group.formulas.length, 'formula')}</span>
        {unitTitle && (
          <span className="muted small fs-unit-name">
            Unit {unit + 1} · {unitTitle}
          </span>
        )}
      </header>
      {group.whichOne && (
        <div className="fs-which">
          <span className="fs-which-k">Which one do I use?</span>
          <Markdown inline>{group.whichOne}</Markdown>
        </div>
      )}
      <div className="fs-list">
        {group.formulas.map((f, i) => (
          <FormulaCard key={i} f={f} />
        ))}
      </div>
    </section>
  )
}

function FormulaCard({ f }: { f: Formula }) {
  return (
    <article className="fs-f">
      <h3 className="fs-name">{f.name}</h3>
      <div className="fs-math">
        <Tex tex={f.latex} block />
      </div>
      {(f.whenToUse || f.cues.length > 0) && (
        <div className="fs-when">
          <span className="fs-k">Use it when…</span>
          {f.whenToUse && <Markdown inline>{f.whenToUse}</Markdown>}
          {f.cues.length > 0 && (
            <div className="fs-cues" aria-label="Words that give it away">
              <span className="fs-cues-k">Look for</span>
              {f.cues.map((c, i) => (
                <span key={i} className="fs-cue">
                  {c}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {f.symbols.length > 0 && (
        <dl className="fs-syms">
          {f.symbols.map((s, i) => (
            <div key={i}>
              <dt>
                <Tex tex={s.symbol} />
              </dt>
              <dd>
                {s.meaning}
                {s.units && (
                  <span className="fs-units">
                    <Markdown inline>{s.units}</Markdown>
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {f.gotcha && (
        <div className="fs-gotcha">
          <span className="fs-k">Watch out</span>
          <Markdown inline>{f.gotcha}</Markdown>
        </div>
      )}
      {f.example && (
        <div className="fs-ex">
          <span className="fs-k">Example</span>
          <Markdown inline>{f.example}</Markdown>
        </div>
      )}
    </article>
  )
}
