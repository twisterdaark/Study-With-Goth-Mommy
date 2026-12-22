// "What matters most" on the exam plan: one row per exam, with a button that asks Claude to rank the course's units by
// how much they'll count on the exam (lib/examFocus.ts). The plan then covers the barely-examined units last and goes
// deeper on the ones that count first. The plan works fully without it.
import { useState } from 'react'
import type { Course, Lesson, Unit } from '../lib/db'
import { type ExamFocus, FOCUS_LABEL, FOCUS_LEVELS, type FocusLevel, focusMaterials, fromRanking, rankUnits, saveFocus } from '../lib/examFocus'
import { getSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { say } from '../lib/voice'
import { JobStatus, useJob } from './Job'
import './examfocus.css'

export interface FocusCourse {
  course: Course
  units: Unit[]
  lessons: Lesson[]
}

const SHORT: Record<FocusLevel, string> = { high: 'High', medium: 'Some', low: 'Low' }

/** "High: Unit 3, Unit 1 · Low: Unit 4". */
function gist(focus: ExamFocus, units: Unit[]): string {
  const order = [...units].sort((a, b) => a.order - b.order)
  const of = (lv: FocusLevel) => order.map((u, i) => (focus.units[u.id]?.level === lv ? `Unit ${i + 1}` : '')).filter(Boolean)
  const hi = of('high')
  const lo = of('low')
  return [hi.length ? `High: ${hi.join(', ')}` : '', lo.length ? `Low: ${lo.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Every unit counts about the same'
}

function FocusRow({ c, label }: { c: FocusCourse; label?: string }) {
  const job = useJob()
  const [open, setOpen] = useState(false)
  const focus = c.course.examFocus ?? null
  const units = [...c.units].sort((a, b) => a.order - b.order)

  const ask = () =>
    void job.run(`Ranking the units of ${c.course.name} by exam weight`, async (opts) => {
      const materials = await focusMaterials(c.course.id)
      const r = await rankUnits(c.course, units, c.lessons, materials, opts)
      if (opts.signal.aborted) return
      const f = fromRanking(r, units, c.course.examFormat)
      if (!f) throw new Error('That ranking didn’t name any of your units. Try again in a moment.')
      await saveFocus(c.course.id, f)
      sfx.success()
      setOpen(true)
      const top = units.findIndex((u) => f.units[u.id]?.level === 'high')
      const plain = getSettings().persona === 'plain'
      void say(
        top >= 0
          ? plain
            ? `Unit ${top + 1} counts most. It goes first in your plan.`
            : `Unit ${top + 1} is where the marks are, so that’s where I’m putting you first. ${f.tip}`
          : plain
            ? 'Ranked. Your plan follows it now.'
            : `Ranked. ${f.tip || 'Your plan follows it now.'}`,
        { mood: 'smug', speak: false },
      )
    })

  return (
    <li className="ef-row">
      <JobStatus job={job} />
      <div className="ef-top">
        <div className="ef-text">
          {label && <strong className="ef-name clamp1">{label}</strong>}
          <span className="small muted ef-gist">
            {focus ? gist(focus, units) : 'Not ranked yet: the plan goes in course order.'}
          </span>
        </div>
        {focus ? (
          <button type="button" className="ghost small ef-toggle" aria-expanded={open} onClick={() => setOpen(!open)} data-sfx="soft">
            {open ? 'Hide' : 'Details'}
          </button>
        ) : (
          <button type="button" className="small ef-ask" onClick={ask} disabled={job.busy || !units.length} data-sfx="page">
            Ask her what matters most
          </button>
        )}
      </div>
      {focus && open && (
        <div className="ef-body">
          {focus.tip && <p className="ef-tip">“{focus.tip}”</p>}
          <ul className="ef-units">
            {units.map((u, i) => {
              const f = focus.units[u.id]
              const lv = f?.level ?? 'medium'
              return (
                <li key={u.id} className="ef-unit">
                  <span className={`ef-chip ${lv}`} title={FOCUS_LABEL[lv]}>
                    {SHORT[lv]}
                  </span>
                  <span className="ef-u">
                    <span className="clamp1">
                      Unit {i + 1} · {u.title}
                    </span>
                    {f?.why && <span className="small muted clamp1">{f.why}</span>}
                  </span>
                  <span className="ef-pick" role="group" aria-label={`How much Unit ${i + 1} counts`}>
                    {FOCUS_LEVELS.map((x) => (
                      <button
                        key={x}
                        type="button"
                        className={`ef-dot ${x} ${x === lv ? 'on' : ''}`}
                        aria-pressed={x === lv}
                        title={FOCUS_LABEL[x]}
                        aria-label={FOCUS_LABEL[x]}
                        onClick={() => void saveFocus(c.course.id, { ...focus, units: { ...focus.units, [u.id]: { level: x, why: x === lv ? (f?.why ?? '') : 'Set by you' } } })}
                        data-sfx="soft"
                      />
                    ))}
                  </span>
                </li>
              )
            })}
          </ul>
          <div className="row wrap ef-acts">
            <button type="button" className="secondary small" onClick={ask} disabled={job.busy} data-sfx="page">
              Ask again
            </button>
            <button type="button" className="ghost small" onClick={() => void saveFocus(c.course.id, null)} disabled={job.busy} data-sfx="soft">
              Forget the ranking
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

/** One row per exam (names shown when there are several). */
export function ExamFocusCard({ courses }: { courses: FocusCourse[] }) {
  if (!courses.length) return null
  const several = courses.length > 1
  return (
    <section className="card ef" aria-label="What matters most on the exam">
      <div className="ef-head">
        <span className="ef-k">What matters most</span>
        <span className="small muted">Units that count most go first in your plan</span>
      </div>
      <ul className="ef-list">
        {courses.map((c) => (
          <FocusRow key={c.course.id} c={c} label={several ? c.course.name : undefined} />
        ))}
      </ul>
    </section>
  )
}
