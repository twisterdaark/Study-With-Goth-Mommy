// The exam plan in the app: your study hours (this device), your exams (on each course row), ticks, and the plan
// itself, rebuilt from the database whenever anything changes.
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useSyncExternalStore } from 'react'
import { type Course, db } from './db'
import { buildPlan, type CourseExam, dayKey, type ExamLevel, type Plan, type PlanCourseData } from './examPlan'
import type { HomeData } from './home'
import { useNow } from './resume'

// ---------- how long you can study a day ----------

export interface PlanPrefs {
  /** A normal day. */
  minutesPerDay: number
  /** Other amounts for some days (YYYY-MM-DD). */
  perDay: Record<string, number>
}
const KEY = 'swgm.plan'
/** Crunch-week default: six hours a day. */
const DEFAULTS: PlanPrefs = { minutesPerDay: 360, perDay: {} }
export const HOURS_MIN = 1
export const HOURS_MAX = 14

function load(): PlanPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PlanPrefs>
    const m = Number(raw.minutesPerDay)
    return { minutesPerDay: Number.isFinite(m) && m > 0 ? m : DEFAULTS.minutesPerDay, perDay: { ...(raw.perDay ?? {}) } }
  } catch {
    return { ...DEFAULTS }
  }
}
let prefs = load()
const subs = new Set<() => void>()
export function savePlanPrefs(patch: Partial<PlanPrefs>) {
  prefs = { ...prefs, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    /* storage can be off inside some frames: it lasts until reload */
  }
  subs.forEach((f) => f())
}
export function usePlanPrefs(): PlanPrefs {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => prefs,
  )
}

// ---------- your exams ----------

/** Sets (or moves) a course's exam. The plan keeps its start, its ticks and your level unless you change them. */
export async function setExam(course: Course, patch: Partial<Pick<CourseExam, 'at' | 'level'>>) {
  const old = course.exam
  const exam: CourseExam = {
    at: patch.at ?? old?.at ?? defaultExamTime(),
    level: patch.level ?? old?.level ?? 'scratch',
    setAt: old?.setAt ?? Date.now(),
    done: old?.done ?? {},
  }
  await db.courses.update(course.id, { exam })
}
export async function removeExam(courseId: string) {
  await db.courses.update(courseId, { exam: null })
}
/** Ticks a task off by hand (or takes the tick off). */
export async function tickTask(courseId: string, taskId: string, on: boolean) {
  const c = await db.courses.get(courseId)
  if (!c?.exam) return
  const done = { ...(c.exam.done ?? {}) }
  if (on) done[taskId] = Date.now()
  else delete done[taskId]
  await db.courses.update(courseId, { exam: { ...c.exam, done } })
}

/** Three days from now at 9:00: a starting point you then change. */
export function defaultExamTime(now = Date.now()): number {
  const d = new Date(now)
  d.setDate(d.getDate() + 3)
  d.setHours(9, 0, 0, 0)
  return d.getTime()
}
export const LEVEL_OF: Record<ExamLevel, string> = { scratch: 'From scratch', some: 'I know some', revise: 'Just revising' }

/** "2026-12-24" and "09:00" for the date and time inputs, and back. */
export const dateInput = (t: number) => dayKey(t)
export const timeInput = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export function fromInputs(date: string, time: string): number | null {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = (time || '09:00').split(':').map(Number)
  if (!y || !m || !d) return null
  const t = new Date(y, m - 1, d, h || 0, min || 0).getTime()
  return Number.isFinite(t) ? t : null
}

// ---------- the plan ----------

/** Splits everything stored into one bundle per course. */
export function byCourse(d: HomeData): PlanCourseData[] {
  return d.courses.map((course) => ({
    course,
    units: d.units.filter((u) => u.courseId === course.id),
    lessons: d.lessons.filter((l) => l.courseId === course.id),
    questions: d.questions.filter((q) => q.courseId === course.id),
    attempts: d.attempts.filter((a) => a.courseId === course.id),
  }))
}

/** Everything the plan needs, live from the database. */
export function usePlanData(): HomeData | undefined {
  return useLiveQuery(async (): Promise<HomeData> => {
    const [courses, units, lessons, questions, attempts] = await Promise.all([
      db.courses.orderBy('updatedAt').reverse().toArray(),
      db.units.toArray(),
      db.lessons.toArray(),
      db.questions.toArray(),
      db.attempts.toArray(),
    ])
    return { courses, units, lessons, questions, attempts }
  }, [])
}

/** The plan as of now (rebuilt every minute and on every change). */
export function usePlan(data: HomeData | null | undefined): Plan | null {
  const now = useNow(60_000)
  const p = usePlanPrefs()
  return useMemo(() => {
    if (!data) return null
    const courses = byCourse(data).filter((c) => c.course.exam)
    return buildPlan({ now: Date.now(), courses, minutesPerDay: p.minutesPerDay, perDay: p.perDay })
    // `now` ticks the rebuild over each minute
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, p, now])
}
