// Where you are in each lesson: done, in progress (and how far) or not started, and the lesson to go back to.
import { useLiveQuery } from 'dexie-react-hooks'
import { parts } from './board'
import { db, type Lesson } from './db'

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

/** A lesson counts as started once you open it; it is done once she finishes it or you mark it studied. */
export function lessonState(l: Lesson): LessonState {
  if (l.completedAt) return 'done'
  if (l.boardAt || l.openedAt) return 'wip'
  return 'new'
}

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
  return { state, part: 0, parts: total, frac: 0.05, label: 'Started' }
}

/** Counts for a list of lessons. */
export function tally(lessons: Lesson[]) {
  const out = { done: 0, wip: 0, new: 0, total: lessons.length }
  for (const l of lessons) out[lessonState(l)]++
  return out
}

/** The lesson you were last in and haven't finished, newest first; null when there is none. */
export function lastOpen(lessons: Lesson[], courseId?: string): Lesson | null {
  let best: Lesson | null = null
  for (const l of lessons) {
    if (courseId && l.courseId !== courseId) continue
    if (l.completedAt || !l.openedAt) continue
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
