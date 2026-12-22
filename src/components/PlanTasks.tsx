// The exam plan's pieces: a task row with its tick, the "Today's plan" card on the home page, and her lines when
// today's plan is done, when you're behind and on the night before an exam.
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { countdown, dayName, hoursText, nextTask, type Plan, type PlanDay, type PlanTask, type TaskKind } from '../lib/examPlan'
import type { HomeData } from '../lib/home'
import { oncePerDay, planLine } from '../lib/planLines'
import { PrepLine } from './PrepCard'
import { tickTask, usePlan } from '../lib/planStore'
import { say } from '../lib/voice'
import '../pages/plan.css'

export const KIND_GLYPH: Record<TaskKind, string> = { reviews: '↻', unit: '❦', quick: '✦', full: '❧', quiz: '✎', formulas: '∑', mistakes: '↺', mock: '⌛', eve: '☾' }

export const PLAN_PATH = '/plan'

/** "Biology exam". */
export const examName = (name: string) => `${name} exam`

/** One task: a tick, what it is, and a tap opens it. */
export function TaskRow({ t, course, i = 0 }: { t: PlanTask; course?: string; i?: number }) {
  const auto = t.done && !t.ticked
  return (
    <li className={`pt-row k-${t.kind} ${t.done ? 'done' : ''}`} style={{ animationDelay: `${Math.min(i, 10) * 0.03}s` }}>
      <button
        type="button"
        className="pt-tick"
        aria-pressed={t.done}
        disabled={auto}
        onClick={() => void tickTask(t.courseId, t.id, !t.done)}
        title={auto ? 'Done in the app' : t.done ? 'Take the tick off' : 'Tick it off'}
        aria-label={`${t.done ? 'Done' : 'Not done'}: ${t.title}`}
        data-sfx={t.done ? 'soft' : 'success'}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
          <path d="M5.5 12.5l4 4 9-9.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <Link className="pt-main" to={t.link} data-sfx="page" title={t.title}>
        <span className="pt-glyph" aria-hidden>
          {KIND_GLYPH[t.kind]}
        </span>
        <span className="pt-text">
          <span className="pt-title clamp1">{t.title}</span>
          <span className="pt-sub clamp1">
            {course ? `${course} · ` : ''}
            {t.sub}
          </span>
        </span>
        <span className="pt-min">{t.minutes} min</span>
        <span className="pt-go" aria-hidden>
          ›
        </span>
      </Link>
    </li>
  )
}

/** Progress through a day: done minutes of planned minutes. */
export function dayProgress(d: PlanDay) {
  const done = d.tasks.filter((t) => t.done)
  const doneMin = done.reduce((n, t) => n + t.minutes, 0)
  return { done: done.length, total: d.tasks.length, doneMin, leftMin: d.minutes - doneMin, frac: d.minutes ? doneMin / d.minutes : 0 }
}

export function Bar({ frac, label }: { frac: number; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, frac)) * 100)
  return (
    <span className="pt-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </span>
  )
}

/** Her lines about the plan, once a day each: today done, behind, the night before an exam. */
export function usePlanVoice(plan: Plan | null) {
  const today = plan?.days[0]
  const p = today ? dayProgress(today) : null
  const allDone = !!p && p.total > 0 && p.done === p.total
  // only what landed on today's list (things moved to later days aren't today's worry)
  const behind = plan?.carried.today ?? 0
  const from = plan?.carried.from ?? ''
  const eve = today?.eveOf.length ? today.eveOf[0] : ''
  useEffect(() => {
    if (!today) return
    if (allDone) {
      if (oncePerDay('done', today.key)) say(planLine('dayDone'), { mood: 'proud' })
    } else if (behind > 0) {
      if (oncePerDay('behind', today.key)) say(planLine('behind', { n: behind, when: dayName(from, Date.now()) }), { mood: 'gentle', speak: false })
    } else if (eve && oncePerDay('eve', today.key)) say(planLine('eve'), { mood: 'gentle', speak: false })
  }, [today, allDone, behind, from, eve])
}

// ---------- today's plan, on the home page ----------

export function TodayPlan({ data }: { data: HomeData }) {
  const plan = usePlan(data)
  usePlanVoice(plan)
  if (!plan || !data.courses.length) return null
  if (!plan.exams.length)
    return (
      <Link to={PLAN_PATH} className="tp-setup" data-sfx="page">
        <span className="tp-setup-glyph" aria-hidden>
          ⌛
        </span>
        <span>Got an exam coming? Set it up</span>
        <span aria-hidden>›</span>
      </Link>
    )
  const today = plan.days[0]
  const p = dayProgress(today)
  const next = nextTask(plan)
  const first = plan.exams[0]
  const names = new Map(data.courses.map((c) => [c.id, c.name]))
  const several = plan.exams.length > 1
  const rest = today.tasks.filter((t) => t !== next?.task)
  const shown = rest.slice(0, 4)
  const allDone = p.total > 0 && p.done === p.total
  const later = next && next.day !== today
  return (
    <section className="tp" aria-label="Today’s plan">
      <div className="tp-head">
        <span className="tp-k">Today’s plan</span>
        <span className="tp-count">
          <strong>{examName(first.name)}</strong> {countdown(first.at, Date.now())}
          {several && <span className="tp-more"> · +{plan.exams.length - 1} more</span>}
        </span>
      </div>
      {today.tasks.length > 0 && (
        <div className="tp-prog">
          <Bar frac={p.frac} label="Today’s progress" />
          <span className="tp-prog-t">
            {p.done} of {p.total} done{p.leftMin > 0 ? ` · ${hoursText(p.leftMin)} left` : ''}
          </span>
        </div>
      )}
      {plan.note && <p className="tp-note">{plan.note}</p>}
      {allDone && <p className="tp-done">Today’s plan is done. ✓</p>}
      {next ? (
        <Link className="btn tp-next" to={next.task.link} data-sfx="page">
          <span className="tp-next-glyph" aria-hidden>
            {KIND_GLYPH[next.task.kind]}
          </span>
          <span className="tp-next-text">
            <small>{later ? `Get ahead: ${next.day.key === plan.days[1]?.key ? 'tomorrow’s' : 'next'} first task` : 'Next up'}</small>
            <span className="clamp1">{next.task.title}</span>
            <span className="tp-next-sub clamp1">
              {several ? `${names.get(next.task.courseId)} · ` : ''}
              {next.task.sub} · {next.task.minutes} min
            </span>
          </span>
          <span aria-hidden>→</span>
        </Link>
      ) : (
        !allDone && <p className="tp-done">Everything planned is done. Take the mock exam again, or rest.</p>
      )}
      <PrepLine plan={plan} data={data} />
      {!later && shown.length > 0 && (
        <ul className="pt-list tp-list">
          {shown.map((t, i) => (
            <TaskRow key={t.id} t={t} i={i} course={several ? names.get(t.courseId) : undefined} />
          ))}
        </ul>
      )}
      <div className="tp-foot">
        {!later && rest.length > shown.length && <span className="muted small">+{rest.length - shown.length} more today</span>}
        <Link className="btn secondary small tp-all" to={PLAN_PATH} data-sfx="page">
          See full plan <span aria-hidden>›</span>
        </Link>
      </div>
    </section>
  )
}
