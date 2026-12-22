// On a course's front page: "When's the exam?" with one-tap answers, so the plan starts the moment a course is made.
// Once there's a date it becomes a one-line way into the plan.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Course } from '../lib/db'
import { addDays, countdown, dayStart } from '../lib/examPlan'
import { planLine } from '../lib/planLines'
import { setExam } from '../lib/planStore'
import { say } from '../lib/voice'
import { examName } from './PlanTasks'
import './examask.css'

const CHOICES: { label: string; days: number }[] = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 2 days', days: 2 },
  { label: 'In 3 days', days: 3 },
  { label: 'In 5 days', days: 5 },
  { label: 'In a week', days: 7 },
]
/** 9:00 that many days from now (changed on the plan page). */
export const examIn = (days: number, now = Date.now()) => {
  const d = new Date(addDays(dayStart(now), days))
  d.setHours(9, 0, 0, 0)
  return d.getTime()
}

const KEY = 'swgm.noexam'
const hidden = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

export function ExamAsk({ course }: { course: Course }) {
  const [off, setOff] = useState(() => hidden().includes(course.id))
  const plan = `/c/${course.id}/plan`
  const exam = course.exam
  if (exam) {
    if (exam.at <= Date.now()) return null
    return (
      <Link className="ea-line" to={plan} data-sfx="page">
        <span aria-hidden>⌛</span>
        <span className="ea-text">
          Exam <strong>{countdown(exam.at, Date.now())}</strong>
        </span>
        <span className="ea-go">
          Open the plan <span aria-hidden>›</span>
        </span>
      </Link>
    )
  }
  if (off) return null
  const pick = async (days: number) => {
    const at = examIn(days)
    await setExam(course, { at })
    say(planLine('setUp', { exam: examName(course.name), days: countdown(at, Date.now()) }), { mood: 'proud', speak: false })
  }
  const no = () => {
    setOff(true)
    try {
      localStorage.setItem(KEY, JSON.stringify([...hidden(), course.id]))
    } catch {
      /* no storage: hidden until you come back */
    }
  }
  return (
    <section className="card ea" aria-label="When’s the exam?">
      <div className="ea-head">
        <strong>When’s the exam?</strong>
        <button type="button" className="ghost small" onClick={no}>
          No exam
        </button>
      </div>
      <div className="ea-picks">
        {CHOICES.map((c) => (
          <button key={c.days} type="button" className="secondary small" onClick={() => void pick(c.days)} data-sfx="success">
            {c.label}
          </button>
        ))}
        <Link className="btn ghost small" to={plan} data-sfx="page">
          Pick a date
        </Link>
      </div>
      <p className="small muted">You get a day-by-day plan that fits the time you have.</p>
    </section>
  )
}
