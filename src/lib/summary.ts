// Quick summaries: the fast way through a course. A lesson's summary is a short board (a couple of minutes, only the
// key ideas) and a unit's summary covers all its lessons in one short board. Both play in the same lesson player as
// full lessons, are made the first time you ask for them, and are saved so they open straight away after that.
import { generateLessonSummary, generateUnitSummary, type RunOptions } from './ai'
import { parts, stepMs } from './board'
import { db, type KeyTerm, type Lesson, type MyNote, touchCourse, type Unit } from './db'
import type { Board, BoardItem } from './schemas'
import type { LessonMode } from './settings'
import type { CourseData } from '../pages/CourseLayout'
import { updateSolved } from './solve'

export interface SummaryLimits {
  /** Parts at most. */
  parts: number
  /** Steps in one part at most. */
  steps: number
  /** Steps in all at most (her closing step may go one over). */
  total: number
  /** Check questions in the whole summary at most. */
  questions: number
  /** How long it should take, for the prompt and the estimates. */
  minutes: number
}

/** One lesson's summary: about two minutes, one check question at most. */
export const QUICK: SummaryLimits = { parts: 3, steps: 4, total: 9, questions: 1, minutes: 2 }
/** A whole unit in one short lesson: a few minutes, a couple of check questions. */
export const UNIT: SummaryLimits = { parts: 5, steps: 4, total: 16, questions: 2, minutes: 4 }
/** What a full lesson takes when its board isn't made yet. */
export const FULL_MINUTES = 10

/**
 * Keeps a summary short whatever came back: at most `parts` parts, `steps` steps a part and `total` steps in all, and
 * at most `questions` check questions (a step that would ask one more is left out; a step never asks two). The last
 * step of the last part (her closing words) is kept even when it's one over. Parts left empty are dropped.
 */
export function shortBoard(board: Board, lim: SummaryLimits): Board {
  let asked = 0
  let total = 0
  const ps = board.parts.slice(0, lim.parts)
  const out: Board['parts'] = []
  ps.forEach((pt, pi) => {
    const steps: Board['parts'][number]['steps'] = []
    pt.steps.forEach((st, si) => {
      const closing = pi === ps.length - 1 && si === pt.steps.length - 1
      const firstQ = st.board.findIndex((x) => x.kind === 'question')
      if (firstQ >= 0 && asked >= lim.questions) return
      const room = steps.length < lim.steps && total < lim.total
      const roomToClose = closing && steps.length <= lim.steps && total <= lim.total
      if (!room && !roomToClose) return
      const items: BoardItem[] = st.board.filter((x, i) => x.kind !== 'question' || i === firstQ)
      if (firstQ >= 0) asked++
      steps.push({ say: st.say, board: items })
      total++
    })
    if (steps.length) out.push({ title: pt.title, steps })
  })
  return { parts: out }
}

/** How long a board takes to teach at her current pace, in whole minutes (at least one). */
export function boardMinutes(board: Board): number {
  const ms = parts(board)
    .flatMap((p) => p.steps)
    .reduce((n, s) => n + stepMs(s), 0)
  return Math.max(1, Math.round(ms / 60000))
}

/** About how long a lesson takes in each mode: measured from its board when it's made, else the usual length. */
export function lessonMinutes(l: Lesson, mode: LessonMode): number {
  if (mode === 'summary') return l.quick ? boardMinutes(l.quick) : QUICK.minutes
  return l.board ? Math.max(boardMinutes(l.board), 3) : FULL_MINUTES
}
export function unitMinutes(u: Unit): number {
  return u.recap ? boardMinutes(u.recap) : UNIT.minutes
}

// ---------- what she summarises from ----------

const flat = (t: string) => t.replace(/\s+/g, ' ').trim()

/** A board as plain text: each part's title, what she says and what she writes. For summarising it. */
export function boardDigest(board: Board, max = 12000): string {
  const out: string[] = []
  for (const pt of board.parts) {
    out.push(`## ${flat(pt.title)}`)
    for (const st of pt.steps) {
      if (st.say.trim()) out.push(flat(st.say))
      for (const x of st.board) {
        if (x.kind === 'question') continue
        const extra = x.items.length ? ` (${x.items.map(flat).join('; ')})` : ''
        out.push(`- [${x.kind}] ${flat(x.text)}${extra}`)
      }
    }
  }
  const text = out.join('\n')
  return text.length > max ? `${text.slice(0, max)}\n[...]` : text
}

/** What a lesson teaches, for its summary: its board if made, else its written notes, else nothing (the materials and
 *  the lesson's title and description are enough). */
export function lessonSource(l: Lesson, max = 12000): string {
  if (l.board) return boardDigest(l.board, max)
  const c = l.content.trim()
  return c.length > max ? `${c.slice(0, max)}\n[...]` : c
}

/** What every lesson of a unit teaches, shared out so the whole unit fits in about `max` characters. */
export function unitSource(lessons: Lesson[], max = 30000): string {
  const each = Math.max(1500, Math.floor(max / Math.max(1, lessons.length)))
  return lessons
    .map((l, i) => {
      const body = lessonSource(l, each)
      return `<lesson n="${i + 1}" title="${l.title.replace(/"/g, "'")}">\n${l.summary}${body ? `\n${body}` : ''}\n</lesson>`
    })
    .join('\n')
}

// ---------- making them ----------

const making = new Map<string, Promise<void>>()
function once(key: string, run: () => Promise<void>): Promise<void> {
  const busy = making.get(key)
  if (busy) return busy
  const p = run().finally(() => making.delete(key))
  making.set(key, p)
  return p
}

/** Makes a lesson's quick summary once and saves it on the lesson (waits for it if it's already being made). */
export function quickFor(data: CourseData, unit: Unit, lesson: Lesson, opts: RunOptions): Promise<void> {
  return once(`q:${lesson.id}`, async () => {
    const raw = await generateLessonSummary(data.course, unit, lesson, lessonSource(lesson), data.materials, QUICK, opts)
    const board = shortBoard(raw, QUICK)
    if (!parts(board).length) throw new Error('The summary came back empty. Try again.')
    await db.lessons.update(lesson.id, { quick: board, quickAt: null })
    await touchCourse(data.course.id)
  })
}

/** Makes a unit's summary once and saves it on the unit. */
export function recapFor(data: CourseData, unit: Unit, opts: RunOptions): Promise<void> {
  return once(`u:${unit.id}`, async () => {
    const inUnit = data.lessons.filter((l) => l.unitId === unit.id)
    const raw = await generateUnitSummary(data.course, unit, inUnit, unitSource(inUnit), data.materials, UNIT, opts)
    const board = shortBoard(raw, UNIT)
    if (!parts(board).length) throw new Error('The summary came back empty. Try again.')
    await db.units.update(unit.id, { recap: board, recapAt: null })
    await touchCourse(data.course.id)
  })
}

// ---------- what the player teaches ----------

/** Something the lesson player teaches: a full lesson, a lesson's summary, a unit's summary or a problem she solves. */
export interface Track {
  kind: 'full' | 'quick' | 'unit' | 'solve'
  /** The lesson's id (full and quick), the unit's, or the solved problem's. */
  id: string
  /** The course a solved problem is kept on (solve only). */
  course?: string
  title: string
  board: Board
  /** Where you got to. */
  at: { part: number; step: number } | null
  notes: MyNote[]
  doneAt: number | null
  keyTerms: KeyTerm[]
}

export function lessonTrack(l: Lesson, mode: LessonMode): Track | null {
  const full = mode === 'full'
  const board = full ? l.board : l.quick
  if (!board) return null
  return {
    kind: full ? 'full' : 'quick',
    id: l.id,
    title: l.title,
    board,
    at: (full ? l.boardAt : l.quickAt) ?? null,
    notes: (full ? l.myNotes : l.quickNotes) ?? [],
    doneAt: (full ? l.completedAt : l.quickDoneAt) ?? null,
    keyTerms: l.keyTerms,
  }
}

export function unitTrack(u: Unit, lessons: Lesson[]): Track | null {
  if (!u.recap) return null
  return {
    kind: 'unit',
    id: u.id,
    title: u.title,
    board: u.recap,
    at: u.recapAt ?? null,
    notes: u.recapNotes ?? [],
    doneAt: u.recapDoneAt ?? null,
    keyTerms: lessons.filter((l) => l.unitId === u.id).flatMap((l) => l.keyTerms),
  }
}

/** Saves where you are (null: back to the start). Moving on in a lesson or its summary counts as being in it. */
export function saveTrackAt(t: Track, p: { part: number; step: number } | null) {
  if (t.kind === 'solve') return updateSolved(t.course ?? '', t.id, { place: p })
  if (t.kind === 'unit') return db.units.update(t.id, { recapAt: p })
  const at = t.kind === 'full' ? { boardAt: p } : { quickAt: p }
  return db.lessons.update(t.id, p ? { ...at, openedAt: Date.now() } : at)
}

export function saveTrackNotes(t: Track, notes: MyNote[]) {
  const kept = notes.filter((x) => x.text.trim())
  if (t.kind === 'solve') return updateSolved(t.course ?? '', t.id, { notes: kept })
  if (t.kind === 'unit') return db.units.update(t.id, { recapNotes: kept })
  return db.lessons.update(t.id, t.kind === 'full' ? { myNotes: kept } : { quickNotes: kept })
}

/** Taught to the end: the full lesson is done; a summary is marked as summarised (the full lesson is not done). */
export function finishTrack(t: Track) {
  const when = t.doneAt ?? Date.now()
  if (t.kind === 'solve') return updateSolved(t.course ?? '', t.id, { doneAt: when, place: null })
  if (t.kind === 'unit') return db.units.update(t.id, { recapDoneAt: when, recapAt: null })
  if (t.kind === 'quick') return db.lessons.update(t.id, { quickDoneAt: when, quickAt: null })
  return db.lessons.update(t.id, { completedAt: when, boardAt: null })
}

/** Ticks it off (or not) by hand. */
export function setTrackDone(t: Track, done: boolean) {
  const when = done ? Date.now() : null
  if (t.kind === 'solve') return updateSolved(t.course ?? '', t.id, { doneAt: when })
  if (t.kind === 'unit') return db.units.update(t.id, { recapDoneAt: when })
  return db.lessons.update(t.id, t.kind === 'quick' ? { quickDoneAt: when } : { completedAt: when })
}

/** Where a lesson's link goes in each mode. */
export const lessonHref = (courseId: string, lessonId: string, mode?: LessonMode) =>
  `/c/${courseId}/lesson/${lessonId}${mode ? `?mode=${mode}` : ''}`
export const unitHref = (courseId: string, unitId: string) => `/c/${courseId}/unit/${unitId}`
