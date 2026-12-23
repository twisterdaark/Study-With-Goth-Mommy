import { gradeWritten, type RunOptions } from './ai'
import { type AnswerRecord, type Attempt, type Course, db, type Material, type Question, uid } from './db'
import { attemptScore, emptyAnswer, isWritten, scoreChoice } from './grading'
import { recordAnswers } from './review'

export async function createAttempt(
  courseId: string,
  mode: Attempt['mode'],
  title: string,
  questionIds: string[],
  timeLimit = 0,
  from?: Attempt['from'],
): Promise<string> {
  const id = uid()
  await db.attempts.add({
    ...(from ? { from } : {}),
    id,
    courseId,
    mode,
    title,
    questionIds,
    answers: questionIds.map(emptyAnswer),
    timeLimit,
    startedAt: Date.now(),
    touchedAt: Date.now(),
    at: 0,
    finishedAt: null,
    score: null,
    summary: '',
  })
  return id
}

/** Saves where you are in an unfinished attempt (answers, the question you're on, flags) and marks it touched, so
 *  leaving never loses anything. Grades already written (practice "Check") are never overwritten by an older copy,
 *  and a finished attempt is left alone. */
export async function saveProgress(id: string, patch: { answers?: AnswerRecord[]; at?: number; flags?: number[] }) {
  await db.attempts
    .where('id')
    .equals(id)
    .modify((row) => {
      if (row.finishedAt) return
      if (patch.answers)
        row.answers = patch.answers.map((x, k) => {
          const stored = row.answers[k]
          return stored && stored.questionId === x.questionId && stored.score != null && x.score == null ? stored : x
        })
      if (patch.at != null) row.at = patch.at
      if (patch.flags) row.flags = patch.flags
      row.touchedAt = Date.now()
    })
}

/** Grades choice answers locally and written ones with Claude, then closes the attempt. */
export async function finishAttempt(
  attempt: Attempt,
  questions: Map<string, Question>,
  course: Course,
  materials: Material[],
  opts?: RunOptions,
) {
  const answers = attempt.answers.map((a) => {
    const q = questions.get(a.questionId)
    if (!q || isWritten(q)) return a
    return { ...a, score: scoreChoice(q, a.selected) }
  })
  // Save choice grades first so a failed grading call doesn't lose them.
  await db.attempts.update(attempt.id, { answers, finishedAt: attempt.finishedAt ?? Date.now() })
  // Wrong answers join the review queue (only ones marked just now: a practice "Check" already added its own).
  const markedNow = (k: number) => attempt.answers[k]?.score == null && answers[k].score != null
  await recordAnswers(course, answers.filter((_, k) => markedNow(k)))

  const written = answers
    .filter((a) => a.score == null)
    .map((a) => ({ question: questions.get(a.questionId)!, answer: a.text }))
    .filter((w) => w.question)
  let summary = attempt.summary
  if (written.length) {
    const blanks = written.filter((w) => !w.answer.trim())
    const toGrade = written.filter((w) => w.answer.trim())
    const byId = new Map<string, { score: number; feedback: string }>()
    blanks.forEach((w) => byId.set(w.question.id, { score: 0, feedback: 'Left blank.' }))
    if (toGrade.length) {
      const res = await gradeWritten(course, materials, toGrade, opts)
      res.results.forEach((r) =>
        byId.set(r.questionId, { score: Math.min(100, Math.max(0, r.score)) / 100, feedback: r.feedback }),
      )
      summary = res.summary
    }
    for (const a of answers) {
      const g = byId.get(a.questionId)
      if (g && a.score == null) {
        a.score = g.score
        a.feedback = g.feedback
      }
    }
  }
  await db.attempts.update(attempt.id, { answers, score: attemptScore(answers), summary })
  if (written.length) await recordAnswers(course, answers.filter((a) => written.some((w) => w.question.id === a.questionId)))
}

/** Has her mark one written answer. Fails, rather than giving 0, if no mark comes back. */
export async function gradeText(q: Question, text: string, course: Course, materials: Material[], opts?: RunOptions) {
  const res = await gradeWritten(course, materials, [{ question: q, answer: text }], opts)
  const r = res.results[0]
  if (!r) throw new Error('No mark came back for that answer. Try again.')
  return { score: Math.min(100, Math.max(0, r.score)) / 100, feedback: r.feedback }
}

/** Grades a single answer during practice (instant feedback). */
export async function gradeOne(
  attempt: Attempt,
  index: number,
  q: Question,
  course: Course,
  materials: Material[],
  opts?: RunOptions,
) {
  const a = { ...attempt.answers[index] }
  if (!isWritten(q)) {
    a.score = scoreChoice(q, a.selected)
  } else if (!a.text.trim()) {
    a.score = 0
    a.feedback = 'Left blank.'
  } else {
    Object.assign(a, await gradeText(q, a.text, course, materials, opts))
  }
  const fresh = (await db.attempts.get(attempt.id))!
  const answers = fresh.answers.map((x, i) => (i === index ? a : x))
  await db.attempts.update(attempt.id, { answers })
  await recordAnswers(course, [a])
  return a
}
