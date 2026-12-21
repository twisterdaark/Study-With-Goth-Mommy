// Unfinished practice sets and exams, and the one thing to carry on with (a lesson or a quiz), whichever you
// touched last. The pure parts are tested in __tests__/resume.test.ts.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { type AnswerRecord, type Attempt, type Course, db, type Lesson } from './db'
import { lastOpen, lessonProgress, type LessonProgress } from './progress'

/** Something is picked or written. */
export const isAnswered = (r: AnswerRecord) => r.selected.length > 0 || r.text.trim().length > 0

export const answeredCount = (a: Attempt) => a.answers.filter(isAnswered).length

/** A question still to do when you come back: in an exam one with no answer yet, in practice one not checked yet. */
const isOpen = (a: Attempt, r: AnswerRecord) => (a.mode === 'exam' ? !isAnswered(r) : r.score == null)

/** When you last opened it or answered something in it. */
export const touchedAt = (a: Attempt) => a.touchedAt ?? a.startedAt

/** "quiz" or "exam", for "Back to your quiz". */
export const attemptNoun = (a: Pick<Attempt, 'mode'>) => (a.mode === 'exam' ? 'exam' : 'quiz')

/** Where to reopen an attempt: the question you were on if it's still open, else the next open one after it
 *  (wrapping round to the first), else the question you were on. */
export function resumeIndex(a: Attempt): number {
  const n = a.answers.length
  if (!n) return 0
  const at = Math.min(Math.max(0, Math.floor(a.at ?? 0)), n - 1)
  for (let k = 0; k < n; k++) {
    const j = (at + k) % n
    if (isOpen(a, a.answers[j])) return j
  }
  return at
}

/** Unfinished attempts, the one you touched last first. */
export function unfinishedAttempts(attempts: Attempt[], only: { courseId?: string; mode?: Attempt['mode'] } = {}): Attempt[] {
  return attempts
    .filter((a) => !a.finishedAt && (!only.courseId || a.courseId === only.courseId) && (!only.mode || a.mode === only.mode))
    .sort((x, y) => touchedAt(y) - touchedAt(x))
}

export type Resumable = { kind: 'lesson'; lesson: Lesson; at: number } | { kind: 'attempt'; attempt: Attempt; at: number }

/** The unfinished thing you were in last, a lesson or a quiz (in one course, or any); null when there is none. */
export function latestUnfinished(lessons: Lesson[], attempts: Attempt[], courseId?: string): Resumable | null {
  const l = lastOpen(lessons, courseId)
  const a = unfinishedAttempts(attempts, { courseId })[0]
  const lt = l?.openedAt ?? -Infinity
  if (a && touchedAt(a) >= lt) return { kind: 'attempt', attempt: a, at: touchedAt(a) }
  return l ? { kind: 'lesson', lesson: l, at: lt } : null
}

/** "just now", "12 min ago", "3 hours ago", "yesterday", "4 days ago", else the date. */
export function ago(t: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - t) / 1000))
  if (s < 45) return 'just now'
  const m = Math.max(1, Math.floor(s / 60))
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const d = Math.floor(h / 24)
  if (d === 1) return 'yesterday'
  if (d < 7) return `${d} days ago`
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Seconds left on a timed exam (the clock keeps running while you're away); null when untimed. */
export function timeLeft(a: Attempt, now = Date.now()): number | null {
  if (!a.timeLimit) return null
  return Math.max(0, Math.round((a.startedAt + a.timeLimit * 1000 - now) / 1000))
}

export interface AttemptStatus {
  answered: number
  total: number
  /** 0..1 answered. */
  frac: number
  /** A timed exam whose time ran out while you were away: opening it hands it in. */
  expired: boolean
  /** "Quiz · 4 of 10 answered · 12 min ago" */
  meta: string
  /** "12 min ago", "38 min left" or "Time's up" */
  when: string
}

export function attemptStatus(a: Attempt, now = Date.now()): AttemptStatus {
  const answered = answeredCount(a)
  const total = a.answers.length
  const left = timeLeft(a, now)
  const expired = left === 0
  const when = left == null ? ago(touchedAt(a), now) : expired ? 'Time’s up' : `${Math.max(1, Math.ceil(left / 60))} min left`
  const kind = a.mode === 'exam' ? 'Exam' : 'Quiz'
  return { answered, total, frac: total ? Math.min(1, answered / total) : 0, expired, when, meta: `${kind} · ${answered} of ${total} answered · ${when}` }
}

/** The time now, updated every half minute, so "12 min ago" and "38 min left" stay true on a page left open. */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), every)
    return () => window.clearInterval(t)
  }, [every])
  return now
}

export type LastThing =
  | { kind: 'lesson'; course: Course; lesson: Lesson; progress: LessonProgress }
  | { kind: 'attempt'; course: Course; attempt: Attempt }

/** The unfinished lesson or quiz you were in last, in any course, with its course, kept live. */
export function useLastUnfinished() {
  return useLiveQuery(async (): Promise<LastThing | null> => {
    const [lessons, attempts] = await Promise.all([
      db.lessons.filter((l) => !!l.openedAt && !l.completedAt).toArray(),
      db.attempts.filter((a) => !a.finishedAt).toArray(),
    ])
    const r = latestUnfinished(lessons, attempts)
    if (!r) return null
    const course = await db.courses.get(r.kind === 'lesson' ? r.lesson.courseId : r.attempt.courseId)
    if (!course) return null
    return r.kind === 'lesson' ? { kind: 'lesson', course, lesson: r.lesson, progress: lessonProgress(r.lesson) } : { kind: 'attempt', course, attempt: r.attempt }
  }, [])
}
