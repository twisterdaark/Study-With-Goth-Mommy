// "Get everything ready": makes what the exam plan will ask for (unit summaries, quick summaries, full lessons, quiz
// questions, formula sheets) ahead of time, in the plan's order, so studying is never spent waiting for her to write.
// It runs in the background while the app is open, keeps going from page to page, and saves each thing as it's done;
// what's missing is worked out from the database, so stopping (or reloading) and starting again just carries on.
import { useSyncExternalStore } from 'react'
import { AIError, type RunOptions } from './ai'
import { boardFor } from './board'
import { planQuiz } from './crosslink'
import { db, type Lesson, type Question, type Unit } from './db'
import type { Plan, PlanTask, TaskKind } from './examPlan'
import { makeFormulaSheet } from './formulas'
import { generateAndSave } from './generate'
import { quickFor, recapFor } from './summary'
import type { CourseData } from '../pages/CourseLayout'

export type PrepKind = Extract<TaskKind, 'unit' | 'quick' | 'full' | 'quiz' | 'formulas'>

export interface PrepItem {
  /** The plan task it's for. */
  id: string
  courseId: string
  kind: PrepKind
  /** The unit or lesson (empty for a formula sheet). */
  ref: string
  title: string
  /** The plan day it's for (YYYY-MM-DD). */
  day: string
}

/** What it takes to tell what's already made. */
export interface PrepSource {
  courses: { id: string; formulaSheet?: unknown }[]
  units: Unit[]
  lessons: Lesson[]
  questions: Question[]
}

const PREP: PrepKind[] = ['unit', 'quick', 'full', 'quiz', 'formulas']
const isPrep = (k: TaskKind): k is PrepKind => (PREP as TaskKind[]).includes(k)

/** A task's id is `<course>:<kind>:<unit or lesson>`. */
const refOf = (t: PlanTask) => t.id.slice(`${t.courseId}:${t.kind}:`.length)

/** Is this already made? (Something that's gone counts as made: there's nothing to make.) */
export function isMade(x: Pick<PrepItem, 'kind' | 'ref' | 'courseId'>, d: PrepSource): boolean {
  if (x.kind === 'formulas') {
    const c = d.courses.find((y) => y.id === x.courseId)
    return !c || !!c.formulaSheet
  }
  if (x.kind === 'unit' || x.kind === 'quiz') {
    const u = d.units.find((y) => y.id === x.ref)
    if (!u) return true
    if (x.kind === 'unit') return !!u.recap
    const units = d.units.filter((y) => y.courseId === x.courseId)
    const lessons = d.lessons.filter((y) => y.courseId === x.courseId)
    const questions = d.questions.filter((y) => y.courseId === x.courseId)
    return planQuiz({ kind: 'unit', unit: u }, units, lessons, questions, new Map()).write === 0
  }
  const l = d.lessons.find((y) => y.id === x.ref)
  return !l || !!(x.kind === 'full' ? l.board : l.quick)
}

/** Everything the plan needs that isn't made yet, in the plan's order. `courseId`: only that course's part. */
export function prepItems(plan: Plan, d: PrepSource, courseId?: string): PrepItem[] {
  const out: PrepItem[] = []
  for (const day of plan.days)
    for (const t of day.tasks) {
      if (t.done || !isPrep(t.kind) || (courseId && t.courseId !== courseId)) continue
      const x: PrepItem = { id: t.id, courseId: t.courseId, kind: t.kind, ref: refOf(t), title: t.title, day: day.key }
      if (!isMade(x, d)) out.push(x)
    }
  return out
}

// ---------- making them ----------

/** How many she works on at once: two is quicker than one and stays clear of "too many requests". */
export const AT_ONCE = 2
/** Waits this long after "too many requests", and this many times, before giving up on a thing. */
const WAIT_MS = 20_000
const WAITS = 3
/** Stops after this many things in a row went wrong. */
const STRIKES = 3

export interface PrepState {
  running: boolean
  total: number
  done: number
  failed: number
  /** What she's on right now. */
  now: PrepItem[]
  /** Why it stopped early ('' when it didn't). */
  error: string
  /** It got to the end. */
  finished: boolean
}
const IDLE: PrepState = { running: false, total: 0, done: 0, failed: 0, now: [], error: '', finished: false }
let state = IDLE
const subs = new Set<() => void>()
const set = (p: Partial<PrepState>) => {
  state = { ...state, ...p }
  subs.forEach((f) => f())
}
export const getPrep = () => state
export function usePrep(): PrepState {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => state,
  )
}

/** A course fresh from the database (things change while the queue runs). */
async function courseData(courseId: string): Promise<CourseData | null> {
  const course = await db.courses.get(courseId)
  if (!course) return null
  const [materials, units, lessons, questions, attempts] = await Promise.all([
    db.materials.where({ courseId }).sortBy('addedAt'),
    db.units.where({ courseId }).sortBy('order'),
    db.lessons.where({ courseId }).sortBy('order'),
    db.questions.where({ courseId }).sortBy('createdAt'),
    db.attempts.where({ courseId }).sortBy('startedAt'),
  ])
  return { course, materials, units, lessons, questions, attempts }
}

/** Makes one thing and saves it (nothing to do when it's been made meanwhile). */
export async function makeItem(x: PrepItem, opts: RunOptions): Promise<void> {
  const data = await courseData(x.courseId)
  if (!data || isMade(x, { ...data, courses: [data.course] })) return
  const lesson = data.lessons.find((l) => l.id === x.ref)
  const unit = data.units.find((u) => u.id === (lesson ? lesson.unitId : x.ref))
  if (x.kind === 'formulas') await makeFormulaSheet(data, opts)
  else if (!unit) return
  else if (x.kind === 'unit') await recapFor(data, unit, opts)
  else if (x.kind === 'quiz') {
    const { write } = planQuiz({ kind: 'unit', unit }, data.units, data.lessons, data.questions, new Map())
    // the same mix "Quiz me" writes when a unit has too few questions
    await generateAndSave(data.course, data.materials, data.lessons, data.questions, { units: [unit], count: write, types: ['mcq', 'truefalse', 'multi'], difficulty: 'mixed', purpose: 'bank' }, opts)
  } else if (lesson) await (x.kind === 'full' ? boardFor(data, unit, lesson, opts) : quickFor(data, unit, lesson, opts))
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((ok) => {
    if (signal.aborted) return ok()
    const t = setTimeout(ok, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), ok()), { once: true })
  })

let ctrl: AbortController | null = null

/** Makes the items, in order, a couple at a time. Resolves when it's done, stopped or given up. */
export async function startPrep(items: PrepItem[], make: typeof makeItem = makeItem, waitMs = WAIT_MS): Promise<void> {
  if (state.running || !items.length) return
  const c = new AbortController()
  ctrl = c
  const queue = [...items]
  let strikes = 0
  set({ ...IDLE, running: true, total: items.length })
  const halt = (why: string) => {
    if (c.signal.aborted) return
    set({ error: why })
    c.abort()
  }
  const one = async (x: PrepItem) => {
    for (let tries = 0; !c.signal.aborted; tries++) {
      try {
        await make(x, { signal: c.signal, onProgress: () => {} })
        // an aborted request can still come back without an error, having saved nothing
        if (c.signal.aborted) return
        strikes = 0
        set({ done: state.done + 1 })
        return
      } catch (e) {
        if (c.signal.aborted) return
        const kind = e instanceof AIError ? e.kind : undefined
        const why = e instanceof Error ? e.message : String(e)
        if (kind === 'stop') return halt(why)
        if (kind === 'wait' && tries < WAITS) {
          await pause(waitMs * (tries + 1), c.signal)
          continue
        }
        set({ failed: state.failed + 1 })
        if (++strikes >= STRIKES) halt(why)
        return
      }
    }
  }
  const worker = async () => {
    for (let x = queue.shift(); x && !c.signal.aborted; x = queue.shift()) {
      const item = x
      set({ now: [...state.now, item] })
      await one(item)
      set({ now: state.now.filter((y) => y !== item) })
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, worker))
  if (ctrl === c) ctrl = null
  set({ running: false, now: [], finished: !c.signal.aborted })
}

/** Stops after nothing more: what's made is kept, what was being written is dropped. */
export function stopPrep() {
  ctrl?.abort()
}
/** Clears the last run's result. */
export function clearPrep() {
  if (!state.running) set(IDLE)
}
