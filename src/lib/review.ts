// The review queue: questions you got wrong (or starred) and key-term flashcards you've studied, each with its own
// spaced-review state (lib/srs.ts) kept on its row (Question.srs, Lesson.cardSrs), so it syncs and backs up as is.
import { type Attempt, type Course, db, type Lesson, type Question, type QuestionType } from './db'
import { isWritten } from './grading'
import { examAtOf, fromAnswer, isDue, newSrs, type Rating, ratingForScore, readSrs, schedule, type SrsState } from './srs'

export type ReviewItem =
  | { kind: 'question'; key: string; courseId: string; questionId: string; type: QuestionType; due: number }
  | { kind: 'card'; key: string; courseId: string; lessonId: string; term: string; definition: string; where: string; due: number }

/** A question's review state: its own, or (starred, never reviewed) new and due from when it was made. */
export function questionSrs(q: Pick<Question, 'srs' | 'starred' | 'createdAt'>): SrsState | null {
  return readSrs(q.srs) ?? (q.starred ? newSrs(q.createdAt) : null)
}
export function cardSrsOf(l: Pick<Lesson, 'cardSrs'>, term: string): SrsState | null {
  return readSrs(l.cardSrs?.[term])
}

/** Quickest first: a flashcard, then true/false, one-answer, select-all, short answer, essay. */
const EFFORT: Record<'card' | QuestionType, number> = { card: 0, truefalse: 1, mcq: 2, multi: 3, short: 4, essay: 5 }
export const effortOf = (it: ReviewItem) => (it.kind === 'card' ? EFFORT.card : EFFORT[it.type])

export interface ReviewSource {
  questions: Question[]
  lessons: Lesson[]
}

/**
 * What's due today, shortest first (then the longest overdue first). `courseId` keeps it to one course.
 * `questionIds` reviews exactly those questions now, due or not ("Review your mistakes" after an attempt).
 */
export function dueItems(data: ReviewSource, now: number, opts: { courseId?: string; questionIds?: string[] } = {}): ReviewItem[] {
  const out: ReviewItem[] = []
  const only = opts.questionIds ? new Set(opts.questionIds) : null
  for (const q of data.questions) {
    if (opts.courseId && q.courseId !== opts.courseId) continue
    const s = questionSrs(q)
    if (only ? !only.has(q.id) : !isDue(s, now)) continue
    out.push({ kind: 'question', key: `q:${q.id}`, courseId: q.courseId, questionId: q.id, type: q.type, due: s?.due ?? now })
  }
  if (!only)
    for (const l of data.lessons) {
      if (opts.courseId && l.courseId !== opts.courseId) continue
      const seen = new Set<string>()
      for (const t of l.keyTerms) {
        if (seen.has(t.term)) continue
        seen.add(t.term)
        const s = cardSrsOf(l, t.term)
        if (!isDue(s, now)) continue
        out.push({ kind: 'card', key: `c:${l.id}:${t.term}`, courseId: l.courseId, lessonId: l.id, term: t.term, definition: t.definition, where: l.title, due: s!.due })
      }
    }
  // Keep the order of `questionIds` when one was given; otherwise quickest first.
  if (only) {
    const order = new Map(opts.questionIds!.map((id, i) => [id, i]))
    return out.sort((a, b) => effortOf(a) - effortOf(b) || (order.get((a as { questionId: string }).questionId) ?? 0) - (order.get((b as { questionId: string }).questionId) ?? 0))
  }
  return out.sort((a, b) => effortOf(a) - effortOf(b) || a.due - b.due)
}

/** The questions an attempt got wrong or only partly right (what "Review your mistakes" goes over). */
export function mistakesOf(attempt: Pick<Attempt, 'answers'>, questions: Map<string, Pick<Question, 'type'>>): string[] {
  return attempt.answers
    .filter((a) => {
      const q = questions.get(a.questionId)
      return q && a.score != null && ratingForScore(a.score, isWritten(q)) !== 'good'
    })
    .map((a) => a.questionId)
}

/** Has anything joined the review queue yet (so "All caught up" means something)? */
export function hasReviews(data: ReviewSource, courseId?: string): boolean {
  return (
    data.questions.some((q) => (!courseId || q.courseId === courseId) && questionSrs(q)) ||
    data.lessons.some((l) => (!courseId || l.courseId === courseId) && !!l.cardSrs && Object.keys(l.cardSrs).length > 0)
  )
}

/** How many reviews are due today, overall and per course. */
export function dueCounts(data: ReviewSource, now: number): { total: number; byCourse: Map<string, number> } {
  const byCourse = new Map<string, number>()
  const items = dueItems(data, now)
  for (const it of items) byCourse.set(it.courseId, (byCourse.get(it.courseId) ?? 0) + 1)
  return { total: items.length, byCourse }
}

async function examAtFor(courseId: string): Promise<number | null> {
  return examAtOf(await db.courses.get(courseId))
}

/** Rates a question you reviewed. */
export async function rateQuestion(id: string, rating: Rating, now = Date.now()): Promise<SrsState | null> {
  const q = await db.questions.get(id)
  if (!q) return null
  const next = schedule(questionSrs(q), rating, now, await examAtFor(q.courseId))
  await db.questions.update(id, { srs: next })
  return next
}

/** Rates a flashcard (a lesson's key term) you reviewed. */
export async function rateCard(lessonId: string, term: string, rating: Rating, now = Date.now()): Promise<SrsState | null> {
  const l = await db.lessons.get(lessonId)
  if (!l) return null
  const next = schedule(cardSrsOf(l, term), rating, now, await examAtFor(l.courseId))
  await db.lessons
    .where('id')
    .equals(lessonId)
    .modify((row) => {
      row.cardSrs = { ...(row.cardSrs ?? {}), [term]: next }
    })
  return next
}

/**
 * Marked answers from practice or an exam: the ones you got wrong (or only partly right) join the review queue, and
 * ones already in it move on when you got them right while they were due. Never throws (it must not break marking).
 */
export async function recordAnswers(course: Pick<Course, 'id'> | null | undefined, marked: { questionId: string; score: number | null }[], now = Date.now()) {
  const list = marked.filter((m): m is { questionId: string; score: number } => m.score != null)
  if (!list.length) return
  try {
    const examAt = course ? examAtOf(course) : null
    await db.transaction('rw', db.questions, async () => {
      for (const m of list) {
        const q = await db.questions.get(m.questionId)
        if (!q) continue
        const next = fromAnswer(questionSrs(q), m.score, isWritten(q), now, examAt)
        if (next) await db.questions.update(q.id, { srs: next })
      }
    })
  } catch (e) {
    console.warn('Could not add answers to the review queue', e)
  }
}
