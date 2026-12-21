// Lessons and quizzes in one tap, both ways. "Quiz me on this" on a lesson or a unit starts a short practice quiz
// on just that (from the bank, with a few new questions written when the bank is thin); "Learn this" on a question
// opens the lesson that teaches it, and that lesson then offers the way back to the quiz. The mapping lives in
// lib/crosslink.ts.
import { type ReactNode, useSyncExternalStore } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createAttempt } from '../lib/attempts'
import { lessonForQuestion, planQuiz, quizOrigin, type QuizScope, quizTitle } from '../lib/crosslink'
import type { Attempt, Lesson, Question } from '../lib/db'
import { generateAndSave } from '../lib/generate'
import { questionStats } from '../lib/grading'
import { attemptNoun } from '../lib/resume'
import type { CourseData } from '../pages/CourseLayout'
import { useJob } from './Job'
import './quizlinks.css'

// ---------- little pictures ----------

const QuizIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden className="ql-ico">
    <path d="M7 3.5h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M8.5 9l1.5 1.5 3-3M8.5 15l1.5 1.5 3-3M15 9.2h1.5M15 15.2h1.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
const BookIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden className="ql-ico">
    <path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5zM12 6v13.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
)

// ---------- "Quiz me on this" ----------

/** Starts a quick quiz on a lesson or unit: bank questions first, new ones written when there are too few. */
export function useQuizMe(data: CourseData) {
  const job = useJob()
  const nav = useNavigate()
  const start = (scope: QuizScope) =>
    job.run('Writing your quiz', async (opts) => {
      const { course, materials, units, lessons, questions, attempts } = data
      const plan = planQuiz(scope, units, lessons, questions, questionStats(attempts))
      let ids = plan.picked.map((q) => q.id)
      if (plan.write > 0) {
        const unit = scope.kind === 'unit' ? scope.unit : units.find((u) => u.id === scope.lesson.unitId)
        const fresh = await generateAndSave(
          course,
          materials,
          lessons,
          questions,
          {
            units: unit ? [unit] : units,
            count: plan.write,
            types: ['mcq', 'truefalse', 'multi'],
            difficulty: 'mixed',
            purpose: 'bank',
            onlyLessons: scope.kind === 'lesson' ? [scope.lesson] : undefined,
          },
          opts,
        )
        if (opts.signal.aborted) return
        ids = [...ids, ...fresh.map((q) => q.id)].slice(0, plan.size)
      }
      if (!ids.length) throw new Error('No questions came back for this one. Try again in a moment.')
      const from = scope.kind === 'lesson' ? { kind: 'lesson' as const, id: scope.lesson.id } : { kind: 'unit' as const, id: scope.unit.id }
      const id = await createAttempt(course.id, 'practice', quizTitle(scope, units), ids, 0, from)
      nav(`/c/${course.id}/attempt/${id}`)
    })
  return { start, job }
}

/** "Quiz me on this": one tap from a lesson or unit to a short quiz on just that. */
export function QuizMeButton({
  data,
  scope,
  className = 'secondary',
  label,
  compact,
}: {
  data: CourseData
  scope: QuizScope
  className?: string
  label?: string
  /** A small pill (in a list row). */
  compact?: boolean
}) {
  const { start, job } = useQuizMe(data)
  const text = label ?? (compact ? 'Quiz me' : scope.kind === 'unit' ? 'Quiz me on this unit' : 'Quiz me on this')
  const what = scope.kind === 'lesson' ? scope.lesson.title : scope.unit.title
  return (
    <span className={`ql-quizme ${compact ? 'compact' : ''}`}>
      <button
        type="button"
        className={`${className} ql-btn ${compact ? 'small ql-pill' : ''}`}
        onClick={() => (job.busy ? job.stop() : void start(scope))}
        title={job.busy ? 'Stop' : `A short quiz on “${what}”`}
        aria-label={job.busy ? `Writing your quiz on ${what}. Stop` : `Quiz me on ${what}`}
        aria-busy={job.busy}
        data-sfx="page"
      >
        {job.busy ? <span className="ql-spin" aria-hidden /> : <QuizIcon />}
        <span>{job.busy ? (compact ? 'Writing…' : 'Writing your quiz… (stop)') : text}</span>
      </button>
      {job.error && (
        <span className="ql-err small" role="alert">
          {job.error}{' '}
          <button type="button" className="link small" onClick={job.clearError}>
            OK
          </button>
        </span>
      )}
    </span>
  )
}

// ---------- the way back from a lesson to the quiz you came from ----------

const TRIP_KEY = 'swgm.quizTrip'
interface Trip {
  lessonId: string
  attemptId: string
  at: number
}
let trip: Trip | null = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(TRIP_KEY) ?? 'null') as Trip | null
  } catch {
    return null
  }
})()
const tripSubs = new Set<() => void>()
function setTrip(t: Trip | null) {
  trip = t
  try {
    if (t) sessionStorage.setItem(TRIP_KEY, JSON.stringify(t))
    else sessionStorage.removeItem(TRIP_KEY)
  } catch {
    /* private mode: it lasts until the page reloads */
  }
  tripSubs.forEach((f) => f())
}
const useTripState = () =>
  useSyncExternalStore(
    (cb) => {
      tripSubs.add(cb)
      return () => tripSubs.delete(cb)
    },
    () => trip,
  )

/** The quiz you came to this lesson from ("Learn this"), while it still exists. */
export function useQuizTrip(data: CourseData, lessonId: string | undefined): Attempt | null {
  const t = useTripState()
  if (!t || !lessonId || t.lessonId !== lessonId) return null
  return data.attempts.find((a) => a.id === t.attemptId) ?? null
}

/** Where a lesson's back button goes: the quiz you came from, else the course's units. */
export function useLessonBack(data: CourseData, lessonId: string | undefined): { name: string; to: string } {
  const a = useQuizTrip(data, lessonId)
  if (a) return { name: a.finishedAt ? 'Your results' : `Your ${attemptNoun(a)}`, to: `/c/${data.course.id}/attempt/${a.id}` }
  return { name: data.course.name, to: `/c/${data.course.id}` }
}

/** "‹ Back to your quiz" on a lesson you opened from a quiz question. */
export function BackToQuiz({ data, lessonId, className = 'secondary small' }: { data: CourseData; lessonId: string; className?: string }) {
  const a = useQuizTrip(data, lessonId)
  if (!a) return null
  return (
    <Link className={`btn ${className} ql-back`} to={`/c/${data.course.id}/attempt/${a.id}`} data-sfx="page" title={a.title}>
      <span aria-hidden>‹</span> Back to your {a.finishedAt ? 'results' : attemptNoun(a)}
    </Link>
  )
}

// ---------- "Learn this" ----------

/** "Learn this": the lesson that teaches a question, one tap away (and remembered, for the way back). */
export function LearnThis({ data, question, attempt, compact, strong }: { data: CourseData; question: Question; attempt?: Attempt; compact?: boolean; strong?: boolean }) {
  const link = lessonForQuestion(question, data.units, data.lessons)
  const c = data.course.id
  if (!link)
    return (
      <Link className="btn secondary small ql-learn" to={`/c/${c}`} data-sfx="page">
        <BookIcon /> <span>Find it in your lessons</span>
      </Link>
    )
  return (
    <LessonLink
      data={data}
      lesson={link.lesson}
      attempt={attempt}
      className={`${strong ? '' : 'secondary '}small ql-learn`}
      label={
        <>
          <span className="ql-k">{link.how === 'lesson' ? 'Learn this' : 'Learn this in'}</span>
          {!compact && <span className="ql-t">{link.lesson.title}</span>}
        </>
      }
      title={`Open the lesson “${link.lesson.title}”`}
    />
  )
}

/** A button to a lesson that remembers which quiz you left from. */
export function LessonLink({
  data,
  lesson,
  attempt,
  className = 'secondary',
  label,
  title,
}: {
  data: CourseData
  lesson: Lesson
  attempt?: Attempt
  className?: string
  label: ReactNode
  title?: string
}) {
  return (
    <Link
      className={`btn ${className} ql-lesson`}
      to={`/c/${data.course.id}/lesson/${lesson.id}`}
      onClick={() => setTrip(attempt ? { lessonId: lesson.id, attemptId: attempt.id, at: Date.now() } : null)}
      title={title}
      data-sfx="page"
    >
      <BookIcon />
      <span className="ql-label">{label}</span>
      <span aria-hidden>›</span>
    </Link>
  )
}

/** "Back to <lesson>" on a quiz started from a lesson (or "Back to Unit N" from a unit). */
export function BackToLesson({ data, attempt, className = 'secondary small' }: { data: CourseData; attempt: Attempt; className?: string }) {
  const o = quizOrigin(attempt, data.units, data.lessons)
  if (!o) return null
  if ('lesson' in o)
    return (
      <Link className={`btn ${className} ql-back`} to={`/c/${data.course.id}/lesson/${o.lesson.id}`} data-sfx="page" title={o.lesson.title}>
        <span aria-hidden>‹</span>
        <span className="ql-back-t">Back to {o.lesson.title}</span>
      </Link>
    )
  return (
    <Link className={`btn ${className} ql-back`} to={`/c/${data.course.id}`} data-sfx="page" title={o.unit.title}>
      <span aria-hidden>‹</span>
      <span className="ql-back-t">Back to {o.unit.title}</span>
    </Link>
  )
}
