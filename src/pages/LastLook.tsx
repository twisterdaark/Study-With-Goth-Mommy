// /c/:courseId/last-look: one page to go through the night before (or outside the exam hall). What you still get wrong
// comes first, then the traps, then every unit's essentials to tick off; the last button ticks it off the plan.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Markdown } from '../components/Markdown'
import { Bar, examName } from '../components/PlanTasks'
import type { Question } from '../lib/db'
import { countdown, dayKey } from '../lib/examPlan'
import { displayMath } from '../lib/exportDoc'
import { lastLook, type LookUnit, rightAnswer } from '../lib/lastLook'
import { planLine } from '../lib/planLines'
import { tickTask } from '../lib/planStore'
import { unitHref } from '../lib/summary'
import { say } from '../lib/voice'
import { useCourse } from './CourseLayout'
import './lastlook.css'

const KEY = 'swgm.lastlook'
/** The units you've been over today (a new day starts fresh: the point is to see it all again). */
function load(courseId: string): string[] {
  try {
    const s = JSON.parse(localStorage.getItem(`${KEY}.${courseId}`) ?? 'null') as { day: string; ids: string[] } | null
    return s?.day === dayKey(Date.now()) ? s.ids : []
  } catch {
    return []
  }
}
function save(courseId: string, ids: string[]) {
  try {
    localStorage.setItem(`${KEY}.${courseId}`, JSON.stringify({ day: dayKey(Date.now()), ids }))
  } catch {
    /* no storage: kept until you leave the page */
  }
}

export function LastLookPage() {
  const data = useCourse()
  const { course } = data
  const look = useMemo(() => lastLook(data), [data])
  const [seen, setSeen] = useState<string[]>(() => load(course.id))
  const exam = course.exam
  const eveId = `${course.id}:eve`
  const done = !!exam?.done?.[eveId]
  const n = look.units.filter((u) => seen.includes(u.unit.id)).length

  const tick = (id: string) => {
    const next = seen.includes(id) ? seen.filter((x) => x !== id) : [...seen, id]
    setSeen(next)
    save(course.id, next)
  }
  const finish = () => {
    if (exam) void tickTask(course.id, eveId, true)
    say(planLine('dayDone'), { mood: 'gentle' })
  }

  if (!look.units.length)
    return (
      <div className="empty card stack">
        <p>There’s nothing to look over yet. Build this course’s units first.</p>
        <Link className="btn self-start" to={`/c/${course.id}`} data-sfx="page">
          Units &amp; lessons
        </Link>
      </div>
    )
  return (
    <div className="stack ll">
      <header className="ll-head">
        <p className="eyebrow">Last look</p>
        <h2>Everything worth seeing once more</h2>
        <p className="muted small">
          {exam && exam.at > Date.now() ? `${examName(course.name)} ${countdown(exam.at, Date.now())}. ` : ''}Read it, cover it, say it back. Nothing new tonight.
        </p>
        <div className="ll-prog">
          <Bar frac={n / look.units.length} label="Units looked over" />
          <span className="small muted">
            {n} of {look.units.length} units
          </span>
        </div>
      </header>

      {look.missed.length > 0 && (
        <section className="card stack ll-sec">
          <h3 className="ll-k">You still get these wrong</h3>
          <ul className="ll-qs">
            {look.missed.map((q) => (
              <Missed key={q.id} q={q} />
            ))}
          </ul>
        </section>
      )}

      {look.traps.length > 0 && (
        <section className="card stack ll-sec">
          <h3 className="ll-k">Traps to remember</h3>
          <ul className="ll-list">
            {look.traps.map((t) => (
              <li key={t}>
                <Markdown inline>{t}</Markdown>
              </li>
            ))}
          </ul>
        </section>
      )}

      {look.units.map((u) => (
        <UnitLook key={u.unit.id} u={u} courseId={course.id} seen={seen.includes(u.unit.id)} onTick={() => tick(u.unit.id)} />
      ))}

      <section className="card stack ll-end">
        {done ? <p className="ll-ok">✓ Last look done. Go to sleep, you’re ready.</p> : <p>That’s all of it. Pack your things, set two alarms, and sleep.</p>}
        <div className="row wrap">
          {!done && (
            <button type="button" onClick={finish} data-sfx="success">
              I’m done, goodnight
            </button>
          )}
          <Link className="btn secondary" to={`/c/${course.id}/export`} data-sfx="page">
            Take it with me (PDF)
          </Link>
        </div>
      </section>
    </div>
  )
}

/** A question you got wrong: try to answer it, then look. */
function Missed({ q }: { q: Question }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="ll-q">
      <Markdown>{q.prompt}</Markdown>
      {q.choices.length > 0 && (
        <ul className="ll-choices">
          {q.choices.map((c, i) => (
            <li key={i} className={open && q.correct.includes(i) ? 'right' : ''}>
              <Markdown inline>{c}</Markdown>
            </li>
          ))}
        </ul>
      )}
      {open ? (
        <div className="ll-a">
          <Markdown>{rightAnswer(q) || 'No answer saved for this one.'}</Markdown>
          {q.explanation.trim() && (
            <div className="small muted">
              <Markdown>{q.explanation}</Markdown>
            </div>
          )}
        </div>
      ) : (
        <button type="button" className="secondary small self-start" onClick={() => setOpen(true)} data-sfx="page">
          Show the answer
        </button>
      )}
    </li>
  )
}

function UnitLook({ u, courseId, seen, onTick }: { u: LookUnit; courseId: string; seen: boolean; onTick: () => void }) {
  return (
    <section className={`card stack ll-sec ll-unit ${seen ? 'seen' : ''}`}>
      <div className="ll-uhead">
        <h3>
          <span className="muted">{u.n}.</span> {u.unit.title}
        </h3>
        <button type="button" className={seen ? 'ghost small' : 'secondary small'} aria-pressed={seen} onClick={onTick} data-sfx={seen ? 'soft' : 'success'}>
          {seen ? '✓ Got it' : 'Got it'}
        </button>
      </div>
      {!seen && (
        <>
          <ul className="ll-list">
            {u.points.map((p) => (
              <li key={p}>
                <Markdown inline>{p}</Markdown>
              </li>
            ))}
          </ul>
          {u.formulas.length > 0 && (
            <div className="ll-fs">
              {u.formulas.map((f, i) => (
                <div key={i} className="ll-f">
                  {f.name && <span className="small muted">{f.name}</span>}
                  <Markdown>{displayMath(f.latex)}</Markdown>
                </div>
              ))}
            </div>
          )}
          {u.terms.length > 0 && (
            <details className="ll-terms">
              <summary>Key terms ({u.terms.length})</summary>
              <dl>
                {u.terms.map((t) => (
                  <div key={t.term}>
                    <dt>{t.term}</dt>
                    <dd>
                      <Markdown inline>{t.definition}</Markdown>
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          <Link className="btn ghost small self-start" to={unitHref(courseId, u.unit.id)} data-sfx="page">
            Shaky? {u.unit.recap ? 'Hear' : 'Get'} the unit summary <span aria-hidden>›</span>
          </Link>
        </>
      )}
    </section>
  )
}
