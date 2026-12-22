// The exam plan: your exams (date, time, where you start from), how long you can study a day, and every day until the
// last exam with its tasks, ticks and minutes. Reached from the home page (/plan) and from each course's "Exam plan"
// tab (that course only).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmButton } from '../components/Confirm'
import { ExamFocusCard } from '../components/ExamFocus'
import { Bar, dayProgress, examName, PLAN_PATH, TaskRow, usePlanVoice } from '../components/PlanTasks'
import { PrepCard } from '../components/PrepCard'
import type { Course } from '../lib/db'
import { countdown, hoursText, LEVELS, type Plan, type PlanDay } from '../lib/examPlan'
import { planLine } from '../lib/planLines'
import {
  dateInput,
  dayMinutes,
  defaultExamTime,
  fromInputs,
  HOURS_MAX,
  HOURS_MIN,
  removeExam,
  savePlanPrefs,
  setDayMinutes,
  setExam,
  timeInput,
  usePlan,
  usePlanData,
  usePlanPrefs,
} from '../lib/planStore'
import { say } from '../lib/voice'
import { useCourse } from './CourseLayout'
import './plan.css'

/** The whole plan, every exam (/plan). */
export function PlanPage() {
  return (
    <div className="page narrow plan-page">
      <p className="eyebrow">Exam plan</p>
      <h1 className="plan-h1">Your exam plan</h1>
      <PlanView />
    </div>
  )
}

/** One course's exam and its part of the plan (the course's "Exam plan" tab). */
export function CoursePlan() {
  const { course } = useCourse()
  return <PlanView only={course.id} />
}

const DAYS_SHOWN = 10

function PlanView({ only }: { only?: string }) {
  const data = usePlanData()
  const plan = usePlan(data)
  usePlanVoice(plan)
  const [allDays, setAllDays] = useState(false)
  const prefs = usePlanPrefs()
  if (!data || !plan) return <p className="muted">Loading…</p>
  const courses = only ? data.courses.filter((c) => c.id === only) : data.courses
  const names = new Map(data.courses.map((c) => [c.id, c.name]))
  const exams = plan.exams.filter((e) => !only || e.courseId === only)
  const days = plan.days
    .map((d) => (only ? { ...d, tasks: d.tasks.filter((t) => t.courseId === only), exams: d.exams.filter((x) => x === only), eveOf: d.eveOf.filter((x) => x === only) } : d))
    // a day you gave its own hours stays in view (a day off too), so you can change it back
    .filter((d, i) => i === 0 || d.tasks.length || d.exams.length || prefs.perDay[d.key] != null)
  const shownDays = allDays ? days : days.slice(0, DAYS_SHOWN)

  if (!data.courses.length)
    return (
      <div className="empty card stack">
        <p>Make a course for your subject first, then give it an exam date here.</p>
        <Link className="btn self-start" to="/" data-sfx="page">
          Make a course <span aria-hidden>›</span>
        </Link>
      </div>
    )
  return (
    <div className="stack plan">
      {exams.length > 0 && <Countdowns plan={plan} only={only} />}
      {plan.note && (!only || exams.length > 0) && (
        <p className="notice plan-note" role="status">
          {plan.note}
        </p>
      )}
      {exams.length > 0 && <PrepCard plan={plan} data={data} only={only} />}
      {exams.length > 0 && (
        <ExamFocusCard
          courses={exams.map((e) => ({
            course: data.courses.find((c) => c.id === e.courseId)!,
            units: data.units.filter((u) => u.courseId === e.courseId),
            lessons: data.lessons.filter((l) => l.courseId === e.courseId),
          })).filter((c) => c.course && c.units.length)}
        />
      )}
      <ExamSetup courses={courses} plan={plan} open={!exams.length} />
      {exams.length > 0 && (
        <>
          {shownDays.map((d, i) => (
            <DayCard key={d.key} d={d} first={i === 0} names={names} several={!only && plan.exams.length > 1} plan={plan} />
          ))}
          {days.length > DAYS_SHOWN && (
            <button type="button" className="secondary self-start" onClick={() => setAllDays(!allDays)} data-sfx="soft">
              {allDays ? 'Show fewer days' : `Show all ${days.length} days`}
            </button>
          )}
        </>
      )}
      {only && plan.exams.length > exams.length && (
        <Link className="btn secondary self-start" to={PLAN_PATH} data-sfx="page">
          See the plan for all your exams <span aria-hidden>›</span>
        </Link>
      )}
    </div>
  )
}

// ---------- countdowns ----------

function Countdowns({ plan, only }: { plan: Plan; only?: string }) {
  const now = Date.now()
  return (
    <div className="plan-cds">
      {plan.exams
        .filter((e) => !only || e.courseId === only)
        .map((e) => (
          <div key={e.courseId} className={`plan-cd ${e.daysLeft <= 1 ? 'soon' : ''}`}>
            <span className="plan-cd-n">{e.daysLeft === 0 ? 'Today' : e.daysLeft === 1 ? '1 day' : `${e.daysLeft} days`}</span>
            <span className="plan-cd-text">
              <strong className="clamp1">{examName(e.name)}</strong>
              <span className="muted small clamp1">
                {countdown(e.at, now)} · {fmtDay(e.at)} {fmtTime(e.at)}
              </span>
              <span className="plan-cd-prog">
                <Bar frac={e.total ? e.doneCount / e.total : 0} label={`${e.name} plan progress`} />
                <span className="small muted">
                  {e.doneCount}/{e.total} · {hoursText(e.leftMinutes)} left{e.crunch ? ' · crunch' : ''}
                </span>
              </span>
            </span>
          </div>
        ))}
    </div>
  )
}

const fmtDay = (t: number) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

// ---------- your exams ----------

function ExamSetup({ courses, plan, open: startOpen }: { courses: Course[]; plan: Plan; open: boolean }) {
  const [open, setOpen] = useState(startOpen)
  const prefs = usePlanPrefs()
  const set = courses.filter((c) => c.exam).length
  const hours = prefs.minutesPerDay / 60
  const step = (d: number) => savePlanPrefs({ minutesPerDay: Math.round(Math.max(HOURS_MIN, Math.min(HOURS_MAX, hours + d)) * 60) })
  return (
    <section className={`card plan-setup ${open ? 'open' : ''}`}>
      <button type="button" className="plan-setup-head" aria-expanded={open} onClick={() => setOpen(!open)} data-sfx="soft">
        <span className="plan-setup-title">My exams</span>
        <span className="muted small">
          {set ? `${set} set` : 'none set yet'} · {hoursText(prefs.minutesPerDay)} a day
        </span>
        <svg className="plan-chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden>
          <path d="M6.5 14.5 12 9l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="stack plan-setup-body">
          <div className="plan-hours">
            <span>Hours I can study a day</span>
            <div className="plan-step">
              <button type="button" className="secondary small" onClick={() => step(-0.5)} disabled={hours <= HOURS_MIN} aria-label="Less time a day">
                −
              </button>
              <strong>{hoursText(prefs.minutesPerDay)}</strong>
              <button type="button" className="secondary small" onClick={() => step(0.5)} disabled={hours >= HOURS_MAX} aria-label="More time a day">
                +
              </button>
            </div>
          </div>
          <p className="small muted plan-hours-hint">Busy day, or less on the exam day? Tap the hours on that day’s card to change just that day.</p>
          <ul className="plan-exams">
            {courses.map((c) => (
              <ExamRow key={c.id} c={c} past={plan.past.some((p) => p.courseId === c.id)} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function ExamRow({ c, past }: { c: Course; past: boolean }) {
  const e = c.exam
  const add = async () => {
    const at = defaultExamTime()
    await setExam(c, { at })
    say(planLine('setUp', { exam: examName(c.name), days: countdown(at, Date.now()) }), { mood: 'proud', speak: false })
  }
  if (!e)
    return (
      <li className="plan-exam none">
        <span className="plan-exam-name clamp1">{c.name}</span>
        <button type="button" className="secondary small" onClick={() => void add()} data-sfx="success">
          + Add exam date
        </button>
      </li>
    )
  return (
    <li className={`plan-exam ${past ? 'past' : ''}`}>
      <div className="plan-exam-top">
        <span className="plan-exam-name clamp1">{c.name}</span>
        <ConfirmButton className="ghost small" ask="Remove this exam?" yes="Remove" onConfirm={() => removeExam(c.id)}>
          Remove
        </ConfirmButton>
      </div>
      {past && <p className="small muted">This exam has passed. How did it go? Remove it, or set the next one.</p>}
      <div className="plan-when">
        <label className="field">
          <span>Exam day</span>
          <input
            type="date"
            value={dateInput(e.at)}
            onChange={(ev) => {
              const t = fromInputs(ev.target.value, timeInput(e.at))
              if (t) void setExam(c, { at: t })
            }}
          />
        </label>
        <label className="field">
          <span>Starts at</span>
          <input
            type="time"
            value={timeInput(e.at)}
            onChange={(ev) => {
              const t = fromInputs(dateInput(e.at), ev.target.value)
              if (t) void setExam(c, { at: t })
            }}
          />
        </label>
      </div>
      <div className="plan-level" role="radiogroup" aria-label="Where you start from">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={e.level === l.id}
            className={`plan-lv ${e.level === l.id ? 'on' : ''}`}
            onClick={() => void setExam(c, { level: l.id })}
            title={l.note}
            data-sfx="soft"
          >
            {l.label}
          </button>
        ))}
      </div>
    </li>
  )
}

// ---------- a day ----------

const TASKS_SHOWN = 8

function DayCard({ d, first, names, several, plan }: { d: PlanDay; first: boolean; names: Map<string, string>; several: boolean; plan: Plan }) {
  const [all, setAll] = useState(false)
  const [editHours, setEditHours] = useState(false)
  const prefs = usePlanPrefs()
  const p = dayProgress(d)
  const tomorrow = plan.days[1]?.key === d.key
  const label = first ? 'Today' : tomorrow ? 'Tomorrow' : new Date(d.start).toLocaleDateString([], { weekday: 'long' })
  const tasks = all ? d.tasks : d.tasks.slice(0, TASKS_SHOWN)
  const examsHere = plan.exams.filter((e) => d.exams.includes(e.courseId))
  const hrs = dayMinutes(prefs, d.key, d.exams.length > 0)
  const normal = dayMinutes({ ...prefs, perDay: {} }, d.key, d.exams.length > 0).minutes
  const shown = d.tasks.length
    ? `${hoursText(d.minutes)} of ${hoursText(d.budget)}`
    : hrs.own && !hrs.minutes
      ? 'Day off'
      : examsHere.length && !hrs.own
        ? 'Hours'
        : `${hoursText(d.budget)} free`
  const stepDay = (by: number) => setDayMinutes(d.key, Math.max(0, Math.min(HOURS_MAX * 60, hrs.minutes + by)))
  return (
    <section className={`card plan-day ${first ? 'today' : ''}`}>
      <header className="plan-day-head">
        <h2 className="plan-day-title">
          {label} <span className="muted">{new Date(d.start).toLocaleDateString([], { day: 'numeric', month: 'short' })}</span>
        </h2>
        <button
          type="button"
          className={`ghost small plan-day-hrs ${hrs.own ? 'own' : ''}`}
          aria-expanded={editHours}
          onClick={() => setEditHours(!editHours)}
          title={`Change the hours for ${first ? 'today' : label}`}
          data-sfx="soft"
        >
          {shown}
          <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden>
            <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
          </svg>
        </button>
      </header>
      {editHours && (
        <div className="plan-dayhrs">
          <span className="small">{first ? 'Hours to study today' : `Hours to study on ${new Date(d.start).toLocaleDateString([], { weekday: 'long' })}`}</span>
          <div className="plan-step">
            <button type="button" className="secondary small" onClick={() => stepDay(-30)} disabled={hrs.minutes <= 0} aria-label="Less time this day">
              −
            </button>
            <strong>{hrs.minutes ? hoursText(hrs.minutes) : 'Day off'}</strong>
            <button type="button" className="secondary small" onClick={() => stepDay(30)} disabled={hrs.minutes >= HOURS_MAX * 60} aria-label="More time this day">
              +
            </button>
          </div>
          {hrs.own && (
            <button type="button" className="ghost small" onClick={() => setDayMinutes(d.key, null)} data-sfx="soft">
              Back to normal ({hoursText(normal)})
            </button>
          )}
        </div>
      )}
      {examsHere.map((e) => (
        <p key={e.courseId} className="plan-flag exam">
          <span aria-hidden>⌛</span> {examName(e.name)} at {fmtTime(e.at)}. You’ve got this.
        </p>
      ))}
      {d.eveOf.map((id) => (
        <p key={id} className="plan-flag eve">
          <span aria-hidden>☾</span> The day before the {examName(names.get(id) ?? '')}: this day is for it alone.
        </p>
      ))}
      {first && d.tasks.length > 0 && (
        <div className="tp-prog">
          <Bar frac={p.frac} label="Today’s progress" />
          <span className="tp-prog-t">
            {p.done} of {p.total} done{p.leftMin > 0 ? ` · ${hoursText(p.leftMin)} left` : ' · all done ✓'}
          </span>
        </div>
      )}
      {d.tasks.length ? (
        <ul className="pt-list">
          {tasks.map((t, i) => (
            <TaskRow key={t.id} t={t} i={i} course={several ? names.get(t.courseId) : undefined} />
          ))}
        </ul>
      ) : (
        !examsHere.length && <p className="muted small">{first ? 'Nothing left for today. Rest, or get ahead from tomorrow’s list.' : 'Nothing planned. A rest day.'}</p>
      )}
      {d.tasks.length > TASKS_SHOWN && (
        <button type="button" className="ghost small self-start" onClick={() => setAll(!all)} data-sfx="soft">
          {all ? 'Show fewer' : `Show all ${d.tasks.length} tasks`}
        </button>
      )}
    </section>
  )
}
