// Where you are in each lesson: done, in progress (and how far) or not started, and the lesson to go back to.
import { useLiveQuery } from 'dexie-react-hooks'
import { parts } from './board'
import { db, type Lesson } from './db'
import type { LessonMode } from './settings'

export type LessonState = 'done' | 'wip' | 'new'

export interface LessonProgress {
  state: LessonState
  /** 1-based part she is on, when the lesson is in progress on the board. */
  part: number
  /** Parts in the lesson's board (0 until the board is made). */
  parts: number
  /** 0..1, how far through the lesson. */
  frac: number
  /** "Done", "Part 2 of 4", "Started" or "Not started". */
  label: string
}

/** A lesson counts as started once you open it (or go through its summary); it is done once she finishes the full
 *  lesson or you mark it studied. Finishing only the summary leaves it in progress, shown as "Summary done". */
export function lessonState(l: Lesson): LessonState {
  if (l.completedAt) return 'done'
  if (l.boardAt || l.openedAt || l.quickAt || l.quickDoneAt) return 'wip'
  return 'new'
}

/** You've been through its quick summary (and not the full lesson). */
export const summarised = (l: Lesson) => !l.completedAt && !!l.quickDoneAt

const partCount = new WeakMap<object, number>()
function countParts(l: Lesson): number {
  if (!l.board) return 0
  let n = partCount.get(l.board)
  if (n === undefined) {
    n = parts(l.board).length
    partCount.set(l.board, n)
  }
  return n
}

export function lessonProgress(l: Lesson): LessonProgress {
  const state = lessonState(l)
  const total = countParts(l)
  if (state === 'done') return { state, part: total, parts: total, frac: 1, label: 'Done' }
  if (state === 'new') return { state, part: 0, parts: total, frac: 0, label: 'Not started' }
  const at = l.boardAt
  if (at && total) {
    const part = Math.min(at.part + 1, total)
    // A part counts as half done once you're into it, so a started lesson never shows an empty bar.
    const frac = Math.min(0.97, (at.part + (at.step > 0 ? 0.5 : 0.15)) / total)
    return { state, part, parts: total, frac, label: `Part ${part} of ${total}` }
  }
  // A summary is a fifth of the lesson or so: it moves the bar a little, never to done.
  if (l.quickAt && l.quick) {
    const n = l.quick.parts.length || 1
    const part = Math.min(l.quickAt.part + 1, n)
    return { state, part, parts: n, frac: Math.max(0.06, Math.min(0.25, (0.3 * (l.quickAt.part + 0.5)) / n)), label: `Summary: part ${part} of ${n}` }
  }
  if (l.quickDoneAt) return { state, part: 0, parts: total, frac: 0.3, label: 'Summary done' }
  return { state, part: 0, parts: total, frac: 0.05, label: 'Started' }
}

/** Where Continue takes you in a lesson: the one you were partway through (full or summary), else your default. */
export function resumeMode(l: Lesson, def: LessonMode): LessonMode {
  const inFull = !!l.boardAt
  const inQuick = !!l.quickAt
  if (inFull && inQuick) return def
  if (inFull) return 'full'
  if (inQuick) return 'summary'
  return def
}

/** The next lesson to study in order: one not done (and, studying by summaries, whose summary you haven't been
 *  through). */
export function nextToStudy(ordered: Lesson[], mode: LessonMode): Lesson | null {
  return ordered.find((l) => !l.completedAt && (mode === 'full' || !l.quickDoneAt)) ?? null
}

/** Counts for a list of lessons. */
export function tally(lessons: Lesson[]) {
  const out = { done: 0, wip: 0, new: 0, total: lessons.length, summarised: 0 }
  for (const l of lessons) {
    out[lessonState(l)]++
    if (summarised(l)) out.summarised++
  }
  return out
}

/** The lesson you were last in and haven't finished, newest first; null when there is none. A lesson whose summary
 *  you finished (without going into the full lesson) isn't left unfinished: you're done with it for now. */
export function lastOpen(lessons: Lesson[], courseId?: string): Lesson | null {
  let best: Lesson | null = null
  for (const l of lessons) {
    if (courseId && l.courseId !== courseId) continue
    if (l.completedAt || !l.openedAt) continue
    if (l.quickDoneAt && !l.boardAt) continue
    if (!best || l.openedAt > (best.openedAt ?? 0)) best = l
  }
  return best
}

/** Marks a lesson as opened now (it then shows as in progress until it is done). */
export function markOpened(l: Lesson) {
  void db.lessons.update(l.id, { openedAt: Date.now() })
}

/** The unfinished lesson you were last in, in any course, with its course name, kept live. */
export function useLastLesson() {
  return useLiveQuery(async () => {
    const recent = await db.lessons.filter((l) => !!l.openedAt && !l.completedAt).toArray()
    const l = lastOpen(recent)
    if (!l) return null
    const course = await db.courses.get(l.courseId)
    if (!course) return null
    return { lesson: l, course, progress: lessonProgress(l) }
  }, [])
}
