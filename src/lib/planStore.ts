// The exam plan in the app: your study hours (this device), your exams (on each course row), ticks, and the plan
// itself, rebuilt from the database whenever anything changes.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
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
/** One day's own hours may go down to none (a day off). */
export const DAY_HOURS_MIN = 0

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
  // days that have passed don't need their own hours any more
  const today = dayKey(Date.now())
  prefs.perDay = Object.fromEntries(Object.entries(prefs.perDay).filter(([k]) => k >= today))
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

/** A day's own hours (or back to normal with null). */
export function setDayMinutes(key: string, minutes: number | null) {
  const perDay = { ...prefs.perDay }
  if (minutes == null) delete perDay[key]
  else perDay[key] = Math.max(0, Math.min(HOURS_MAX * 60, Math.round(minutes)))
  savePlanPrefs({ perDay })
}

/** What a day has to study in before today's done work and the late hour come off: its own hours, else a normal day
 *  (half on an exam day). */
export function dayMinutes(p: PlanPrefs, key: string, examDay: boolean): { minutes: number; own: boolean } {
  const own = p.perDay[key]
  if (own != null) return { minutes: own, own: true }
  return { minutes: examDay ? Math.round(p.minutesPerDay / 2) : p.minutesPerDay, own: false }
}

// ---------- what each day's plan had in it ----------

// The task ids each day's plan showed (this device), so the next day can tell what moved on from it. A week is kept.
const DAYS_KEY = 'swgm.plan.days'
let daysHere: Record<string, string[]> = {}
function loadDays(): Record<string, string[]> {
  try {
    return { ...daysHere, ...(JSON.parse(localStorage.getItem(DAYS_KEY) ?? '{}') as Record<string, string[]>) }
  } catch {
    return daysHere
  }
}
/** The last day before `today` whose plan was seen, with its task ids. */
export function lastSchedule(today: string): { day: string; ids: string[] } | null {
  const all = loadDays()
  const day = Object.keys(all)
    .filter((k) => k < today && Array.isArray(all[k]))
    .sort()
    .pop()
  return day ? { day, ids: all[day] } : null
}
/** Remembers what today's plan has in it (only when it changed). */
export function rememberSchedule(day: string, ids: string[]) {
  const all = loadDays()
  if (all[day] && all[day].length === ids.length && all[day].every((x, i) => x === ids[i])) return
  all[day] = ids
  const keep = Object.keys(all).sort().slice(-7)
  daysHere = Object.fromEntries(keep.map((k) => [k, all[k]]))
  try {
    localStorage.setItem(DAYS_KEY, JSON.stringify(daysHere))
  } catch {
    /* no storage: remembered until reload */
  }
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
  const plan = useMemo(() => {
    if (!data) return null
    const courses = byCourse(data).filter((c) => c.course.exam)
    const t = Date.now()
    return buildPlan({ now: t, courses, minutesPerDay: p.minutesPerDay, perDay: p.perDay, scheduled: lastSchedule(dayKey(t)) })
    // `now` ticks the rebuild over each minute
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, p, now])
  const today = plan?.days[0]
  useEffect(() => {
    if (today) rememberSchedule(today.key, today.tasks.filter((t) => t.kind !== 'reviews').map((t) => t.id))
  }, [today])
  return plan
}
