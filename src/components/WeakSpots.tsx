// Weak spots: on every finished exam or practice (where the marks went, by unit and by question type, with the 2-3
// weakest units on top and one tap to learn or drill each), and across the whole course on the Progress page.
// The scoring lives in lib/weakspots.ts.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { isMock, marksOf } from '../lib/examFormat'
import { type Attempt, type Question, QUESTION_TYPE_LABELS, type Unit } from '../lib/db'
import { unitHref, unitMinutes } from '../lib/summary'
import { advice, band, breakdown, courseWeakSpots, type Trend, weakest } from '../lib/weakspots'
import type { CourseData } from '../pages/CourseLayout'
import { QuizMeButton } from './QuizLinks'
import './weakspots.css'

const pc = (x: number) => `${Math.round(x * 100)}%`

function Bar({ value }: { value: number }) {
  return (
    <span className="ws-bar" aria-hidden>
      <span className={band(value)} style={{ width: `${Math.max(3, Math.min(1, value) * 100)}%` }} />
    </span>
  )
}

const unitLabel = (units: Unit[], id: string | null) => {
  const i = id == null ? -1 : units.findIndex((u) => u.id === id)
  return i >= 0 ? { n: `Unit ${i + 1}`, title: units[i].title } : { n: 'General', title: 'Not tied to a unit' }
}

/** "Learn this" (the unit's short summary) and "Drill this" (a quick quiz on the unit). */
function UnitActions({ data, unit }: { data: CourseData; unit: Unit }) {
  return (
    <div className="ws-acts">
      <Link className="btn small ws-learn" to={unitHref(data.course.id, unit.id)} data-sfx="page" title={`A short summary of “${unit.title}”`}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
          <path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5zM12 6v13.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
        <span className="ws-k">Learn this</span>
        <span className="ws-sub">summary · ~{unitMinutes(unit)} min</span>
      </Link>
      <QuizMeButton data={data} scope={{ kind: 'unit', unit }} label="Drill this" className="secondary small" />
    </div>
  )
}

function TrendMark({ trend, last, before }: { trend: Trend; last: number; before: number | null }) {
  if (trend === 'new') return <span className="ws-trend new">new</span>
  const d = before == null ? 0 : Math.round((last - before) * 100)
  if (trend === 'up')
    return (
      <span className="ws-trend up" title={`Up ${d} points on your latest try`}>
        ▲ {d}
      </span>
    )
  if (trend === 'down')
    return (
      <span className="ws-trend down" title={`Down ${-d} points on your latest try`}>
        ▼ {-d}
      </span>
    )
  return (
    <span className="ws-trend steady" title="About the same as before">
      ▬
    </span>
  )
}

/** The weak-spots report on one finished attempt. */
export function AttemptWeakSpots({ data, attempt, qmap }: { data: CourseData; attempt: Attempt; qmap: Map<string, Question> }) {
  const b = useMemo(() => breakdown(attempt, qmap, data.units, data.lessons), [attempt, qmap, data.units, data.lessons])
  if (!b.n) return null
  const weak = weakest(b.units, 3)
  const marks = isMock(attempt.title) ? marksOf(attempt.score, data.course.examFormat, /half length/.test(attempt.title)) : null
  const unitOf = (id: string | null) => data.units.find((u) => u.id === id)
  return (
    <section className="card ws">
      <div className="ws-head">
        <h3>Weak spots</h3>
        <span className="muted small">
          {marks ? `≈ ${marks.got} / ${marks.of} marks · ` : ''}
          {b.n} answer{b.n === 1 ? '' : 's'} marked
        </span>
      </div>
      {weak.length ? (
        <ol className="ws-weak">
          {weak.map((u, k) => {
            const l = unitLabel(data.units, u.unitId)
            const unit = unitOf(u.unitId)
            return (
              <li key={u.unitId} className="ws-row" style={{ animationDelay: `${k * 90}ms` }}>
                <div className="ws-top">
                  <span className="ws-rank" aria-hidden>
                    {k + 1}
                  </span>
                  <span className="ws-name">
                    <strong>{l.n}</strong> <span>{l.title}</span>
                  </span>
                  <span className={`ws-pct ${band(u.score)}`}>{pc(u.score)}</span>
                </div>
                <Bar value={u.score} />
                <p className="ws-advice">
                  <span className="ws-missed">
                    {u.missed} of {u.n} missed.
                  </span>{' '}
                  {advice(u)}
                </p>
                {unit && <UnitActions data={data} unit={unit} />}
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="ws-none">No weak spots this time: every unit came out at 80% or more.</p>
      )}
      <div className="ws-grid">
        <div>
          <h4>By unit</h4>
          <ul className="ws-list">
            {b.units.map((u) => {
              const l = unitLabel(data.units, u.unitId)
              return (
                <li key={u.unitId ?? 'none'} title={l.title}>
                  <span className="ws-l">
                    <strong>{l.n}</strong> <span className="muted">{l.title}</span>
                  </span>
                  <Bar value={u.score} />
                  <span className={`ws-v ${band(u.score)}`}>{pc(u.score)}</span>
                </li>
              )
            })}
          </ul>
        </div>
        <div>
          <h4>By question type</h4>
          <ul className="ws-list">
            {b.types.map((t) => (
              <li key={t.type}>
                <span className="ws-l">
                  <strong>{QUESTION_TYPE_LABELS[t.type]}</strong> <span className="muted">· {t.n}</span>
                </span>
                <Bar value={t.score} />
                <span className={`ws-v ${band(t.score)}`}>{pc(t.score)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/** Weak spots across every finished exam and practice in the course, with which way each unit is going. */
export function CourseWeakSpots({ data }: { data: CourseData }) {
  const qmap = useMemo(() => new Map(data.questions.map((q) => [q.id, q])), [data.questions])
  const w = useMemo(() => courseWeakSpots(data.attempts, qmap, data.units, data.lessons), [data.attempts, qmap, data.units, data.lessons])
  const unitOf = (id: string) => data.units.find((u) => u.id === id)
  if (!w.attempts)
    return (
      <section className="card ws">
        <div className="ws-head">
          <h2>Weak spots</h2>
        </div>
        <p className="muted small ws-empty">Finish a quiz, practice or exam and your weakest units show up here, with how each one is trending.</p>
      </section>
    )
  const weak = weakest(w.spots, 3)
  const untested = w.untested.map(unitOf).filter((u): u is Unit => !!u)
  return (
    <section className="card ws">
      <div className="ws-head">
        <h2>Weak spots</h2>
        <span className="muted small">
          across {w.attempts} finished {w.attempts === 1 ? 'attempt' : 'attempts'}
        </span>
      </div>
      {weak.length > 0 ? (
        <ol className="ws-weak">
          {weak.map((s, k) => {
            const unit = unitOf(s.unitId)
            const l = unitLabel(data.units, s.unitId)
            return (
              <li key={s.unitId} className="ws-row" style={{ animationDelay: `${k * 90}ms` }}>
                <div className="ws-top">
                  <span className="ws-rank" aria-hidden>
                    {k + 1}
                  </span>
                  <span className="ws-name">
                    <strong>{l.n}</strong> <span>{l.title}</span>
                  </span>
                  <TrendMark trend={s.trend} last={s.last} before={s.before} />
                  <span className={`ws-pct ${band(s.score)}`}>{pc(s.score)}</span>
                </div>
                <Bar value={s.score} />
                <p className="ws-advice">
                  <span className="ws-missed">
                    {s.missed} of {s.n} missed over {s.attempts} {s.attempts === 1 ? 'try' : 'tries'}.
                  </span>{' '}
                  {advice(s)}
                </p>
                {unit && <UnitActions data={data} unit={unit} />}
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="ws-none">No weak spots: every unit you’ve been tested on is at 80% or more.</p>
      )}
      <ul className="ws-list ws-all">
        {w.spots.map((s) => {
          const l = unitLabel(data.units, s.unitId)
          return (
            <li key={s.unitId} title={`${l.title}: ${s.n} answers`}>
              <span className="ws-l">
                <strong>{l.n}</strong> <span className="muted">{l.title}</span>
              </span>
              <Bar value={s.score} />
              <span className={`ws-v ${band(s.score)}`}>{pc(s.score)}</span>
              <TrendMark trend={s.trend} last={s.last} before={s.before} />
            </li>
          )
        })}
      </ul>
      {untested.length > 0 && (
        <div className="ws-untested">
          <p className="small">
            <strong>Not tested yet:</strong>{' '}
            {untested.map((u) => `Unit ${data.units.indexOf(u) + 1}`).join(', ')}. A quick quiz shows where you stand.
          </p>
          <QuizMeButton data={data} scope={{ kind: 'unit', unit: untested[0] }} label={`Quiz me on Unit ${data.units.indexOf(untested[0]) + 1}`} className="secondary small" />
        </div>
      )}
    </section>
  )
}
