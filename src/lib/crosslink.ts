// Lessons and quizzes, both ways: which lesson teaches a question ("Learn this"), and which questions make a short
// quiz on a lesson or a unit ("Quiz me on this"). Pure functions over the stored rows, so they can be tested.
import type { Attempt, Lesson, Question, Unit } from './db'
import type { QuestionStats } from './grading'

/** How a question was tied to its lesson: its own lesson link, the best lesson of its unit, or a close match. */
export type LinkHow = 'lesson' | 'unit' | 'match'
export interface LessonLink {
  lesson: Lesson
  how: LinkHow
}

/** Questions in a quick quiz on one lesson, and on a whole unit. */
export const QUIZ_SIZE = { lesson: 5, unit: 8 } as const
/** Fewer bank questions than this and the quiz gets some new ones written for it. */
export const QUIZ_MIN = 3

const STOP = new Set(
  (
    'the and for are but not you your yours with this that these those from into onto than then them they their there ' +
    'what which when where who whom whose why how does did doing done have has had having was were been being its it ' +
    'can could should would will shall may might must also only just very more most much many some any each every ' +
    'other such same both either neither about above below over under after before between during while because ' +
    'true false correct incorrect following statement answer question explain describe give example name state ' +
    'select all apply none one two three use used using our out all per via etc'
  ).split(' '),
)

/** A word's rough stem, so "membranes" meets "membrane" and "transported" meets "transport". */
function stem(w: string): string {
  let x = w
  if (x.length > 5 && x.endsWith('ies')) x = `${x.slice(0, -3)}y`
  else if (x.length > 5 && x.endsWith('ing')) x = x.slice(0, -3)
  else if (x.length > 4 && x.endsWith('ed')) x = x.slice(0, -2)
  else if (x.length > 4 && x.endsWith('es') && !x.endsWith('sses')) x = x.slice(0, -2)
  else if (x.length > 3 && x.endsWith('s') && !x.endsWith('ss')) x = x.slice(0, -1)
  // "molecule" and "molecules" both end up "molecul"
  return x.length > 3 && x.endsWith('e') ? x.slice(0, -1) : x
}

/** The meaningful words in some text (lower case, stemmed, no stop words, nothing under 3 letters). */
export function words(text: string): Set<string> {
  const out = new Set<string>()
  for (const raw of text.toLowerCase().normalize('NFKD').split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 3 || STOP.has(raw) || /^\d+$/.test(raw)) continue
    out.add(stem(raw))
  }
  return out
}

/** What a lesson is about, word by word: its title counts most, then key terms, its summary, then its text. */
function lessonWeights(l: Lesson): Map<string, number> {
  const m = new Map<string, number>()
  const add = (text: string, w: number) => words(text).forEach((x) => m.set(x, Math.max(m.get(x) ?? 0, w)))
  add(l.content.slice(0, 6000), 1)
  add(l.summary, 1.5)
  add(l.keyTerms.map((t) => `${t.term} ${t.definition}`).join(' '), 2)
  add(l.keyTerms.map((t) => t.term).join(' '), 2.5)
  add(l.title, 3)
  return m
}

const questionWords = (q: Question) =>
  words([q.prompt, q.choices.filter((_, i) => q.correct.includes(i)).join(' '), q.explanation, q.modelAnswer].join(' '))

/** How well a lesson matches a question (0 when they share no meaningful words). */
export function matchScore(q: Question, l: Lesson): number {
  const w = lessonWeights(l)
  let n = 0
  questionWords(q).forEach((x) => (n += w.get(x) ?? 0))
  return n
}

/** The lesson that best matches the question (earlier lessons win ties), or null when none scores at least `min`. */
export function bestLesson(q: Question, lessons: Lesson[], min = 0.001): Lesson | null {
  let best: Lesson | null = null
  let top = -1
  for (const l of lessons) {
    const s = matchScore(q, l)
    if (s >= min && s > top) {
      best = l
      top = s
    }
  }
  return best
}

/** Lessons in course order: by their unit's order, then their own. */
export function inCourseOrder(units: Unit[], lessons: Lesson[]): Lesson[] {
  const u = [...units].sort((a, b) => a.order - b.order)
  const placed = u.flatMap((x) => lessons.filter((l) => l.unitId === x.id).sort((a, b) => a.order - b.order))
  return [...placed, ...lessons.filter((l) => !placed.includes(l))]
}

/** A course-wide guess (no unit to go on) must share at least this much with the lesson. */
const MATCH_MIN = 4

/**
 * The lesson that teaches a question: its own lesson link when it has one, else the best match among its unit's
 * lessons (the unit's first lesson when nothing matches), else a clear match anywhere in the course, else null.
 */
export function lessonForQuestion(q: Question, units: Unit[], lessons: Lesson[]): LessonLink | null {
  if (q.lessonId) {
    const own = lessons.find((l) => l.id === q.lessonId)
    if (own) return { lesson: own, how: 'lesson' }
  }
  const ordered = inCourseOrder(units, lessons)
  const inUnit = q.unitId ? ordered.filter((l) => l.unitId === q.unitId) : []
  if (inUnit.length) return { lesson: bestLesson(q, inUnit) ?? inUnit[0], how: 'unit' }
  const best = bestLesson(q, ordered, MATCH_MIN)
  return best ? { lesson: best, how: 'match' } : null
}

/** The unit a question belongs to (its own, else its lesson's). */
export function unitOfQuestion(q: Question, lessons: Lesson[]): string | null {
  return q.unitId ?? lessons.find((l) => l.id === q.lessonId)?.unitId ?? null
}

/** Quick quizzes leave essays out: they take too long for a check-in. */
const quick = (q: Question) => q.type !== 'essay'

/** Bank questions on one lesson: its own first, then the ones its unit's questions map to it. */
export function lessonPool(lesson: Lesson, units: Unit[], lessons: Lesson[], questions: Question[]): Question[] {
  const own = questions.filter((q) => quick(q) && q.lessonId === lesson.id)
  const mapped = questions.filter((q) => quick(q) && q.lessonId !== lesson.id && lessonForQuestion(q, units, lessons)?.lesson.id === lesson.id)
  return [...own, ...mapped]
}

/** Bank questions on one unit (by the question's unit, or its lesson's). */
export function unitPool(unit: Unit, lessons: Lesson[], questions: Question[]): Question[] {
  return questions.filter((q) => quick(q) && unitOfQuestion(q, lessons) === unit.id)
}

/** Picks up to `n` questions: never-seen ones first, then the ones you did worst on last time (random within each). */
export function pickQuiz(pool: Question[], stats: Map<string, QuestionStats>, n: number, rng: () => number = Math.random): Question[] {
  const keyed = pool.map((q) => {
    const s = stats.get(q.id)
    return { q, k: s ? 1 + (s.last ?? 0) : 0, r: rng() }
  })
  keyed.sort((a, b) => a.k - b.k || a.r - b.r)
  return keyed.slice(0, n).map((x) => x.q)
}

export type QuizScope = { kind: 'lesson'; lesson: Lesson } | { kind: 'unit'; unit: Unit }

export interface QuizPlan {
  /** Bank questions to use. */
  picked: Question[]
  /** New questions to write first (0 when the bank has enough). */
  write: number
  size: number
}

/** What a quick quiz on a lesson or unit needs: the bank questions it takes and how many new ones to write. */
export function planQuiz(scope: QuizScope, units: Unit[], lessons: Lesson[], questions: Question[], stats: Map<string, QuestionStats>, rng: () => number = Math.random): QuizPlan {
  const size = QUIZ_SIZE[scope.kind]
  const pool = scope.kind === 'lesson' ? lessonPool(scope.lesson, units, lessons, questions) : unitPool(scope.unit, lessons, questions)
  const picked = pickQuiz(pool, stats, size, rng)
  return { picked, write: picked.length >= QUIZ_MIN ? 0 : size - picked.length, size }
}

/** The title a quick quiz is saved under. */
export function quizTitle(scope: QuizScope, units: Unit[]): string {
  if (scope.kind === 'lesson') return `Quiz: ${scope.lesson.title}`
  const i = [...units].sort((a, b) => a.order - b.order).findIndex((u) => u.id === scope.unit.id)
  return `Quiz: ${i >= 0 ? `Unit ${i + 1} · ` : ''}${scope.unit.title}`
}

/** The lesson (or unit) a quiz was started from, when it still exists. */
export function quizOrigin(a: Pick<Attempt, 'from'>, units: Unit[], lessons: Lesson[]): { lesson: Lesson } | { unit: Unit } | null {
  if (!a.from) return null
  if (a.from.kind === 'lesson') {
    const lesson = lessons.find((l) => l.id === a.from!.id)
    return lesson ? { lesson } : null
  }
  const unit = units.find((u) => u.id === a.from!.id)
  return unit ? { unit } : null
}

/** The lessons behind the questions you missed, most-missed first (then in course order), with how many each. */
export function lessonsToRevisit(missed: Question[], units: Unit[], lessons: Lesson[]): { lesson: Lesson; n: number }[] {
  const order = inCourseOrder(units, lessons)
  const counts = new Map<string, number>()
  for (const q of missed) {
    const l = lessonForQuestion(q, units, lessons)?.lesson
    if (l) counts.set(l.id, (counts.get(l.id) ?? 0) + 1)
  }
  return order
    .filter((l) => counts.has(l.id))
    .map((lesson) => ({ lesson, n: counts.get(lesson.id)! }))
    .sort((a, b) => b.n - a.n)
}
