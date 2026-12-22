// Weak spots: where the marks were lost, by unit and by question type, for one finished attempt and across every
// finished attempt in a course (with a trend). Pure functions over the stored rows, so they can be tested.
import type { Attempt, Lesson, Question, QuestionType, Unit } from './db'
import { PASS } from './grading'

/** An answer at or above this counts as right (the same line the results page uses for "missed"). */
export const RIGHT = 0.7
/** A unit scoring under this is a weak spot. */
export const WEAK = 0.8

export interface Tally {
  /** Graded answers. */
  n: number
  /** Sum of their scores (0..1 each). */
  sum: number
  /** Answers under RIGHT. */
  missed: number
}

export interface UnitScore extends Tally {
  /** null: questions not tied to any unit. */
  unitId: string | null
  /** 0..1 */
  score: number
  /** Choice questions (mcq, multi, true/false) and written ones (short, essay) in this unit. */
  choice: Tally
  written: Tally
}

export interface TypeScore extends Tally {
  type: QuestionType
  score: number
}

export interface Breakdown {
  units: UnitScore[]
  types: TypeScore[]
  /** Graded answers in all. */
  n: number
}

const empty = (): Tally => ({ n: 0, sum: 0, missed: 0 })
const add = (t: Tally, score: number) => {
  t.n++
  t.sum += score
  if (score < RIGHT) t.missed++
}
export const isChoice = (t: QuestionType) => t === 'mcq' || t === 'multi' || t === 'truefalse'

/** The unit a question belongs to (its own, else its lesson's). */
function unitOf(q: Question, lessons: Pick<Lesson, 'id' | 'unitId'>[]): string | null {
  return q.unitId ?? lessons.find((l) => l.id === q.lessonId)?.unitId ?? null
}

const TYPE_ORDER: QuestionType[] = ['mcq', 'multi', 'truefalse', 'short', 'essay']

/**
 * One attempt's graded answers by unit (in course order, unitless last) and by question type. Answers not graded
 * yet, and questions deleted from the bank, are left out.
 */
export function breakdown(
  attempt: Pick<Attempt, 'answers'>,
  qmap: Map<string, Question>,
  units: Pick<Unit, 'id' | 'order'>[],
  lessons: Pick<Lesson, 'id' | 'unitId'>[],
): Breakdown {
  const byUnit = new Map<string | null, UnitScore>()
  const byType = new Map<QuestionType, TypeScore>()
  let n = 0
  for (const a of attempt.answers) {
    const q = qmap.get(a.questionId)
    if (!q || a.score == null) continue
    const s = Math.max(0, Math.min(1, a.score))
    n++
    const uid = unitOf(q, lessons)
    const known = uid != null && units.some((u) => u.id === uid) ? uid : null
    const u = byUnit.get(known) ?? { unitId: known, score: 0, choice: empty(), written: empty(), ...empty() }
    add(u, s)
    add(isChoice(q.type) ? u.choice : u.written, s)
    byUnit.set(known, u)
    const t = byType.get(q.type) ?? { type: q.type, score: 0, ...empty() }
    add(t, s)
    byType.set(q.type, t)
  }
  const order = new Map([...units].sort((a, b) => a.order - b.order).map((u, i) => [u.id, i]))
  const rank = (id: string | null) => (id == null ? Infinity : (order.get(id) ?? Infinity))
  const unitsOut = [...byUnit.values()].map((u) => ({ ...u, score: u.sum / u.n })).sort((a, b) => rank(a.unitId) - rank(b.unitId))
  const types = [...byType.values()].map((t) => ({ ...t, score: t.sum / t.n })).sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))
  return { units: unitsOut, types, n }
}

/**
 * How weak a unit really is, for ranking: its score pulled a little toward a middling 70% when it rests on only a
 * question or two, so one unlucky miss doesn't outrank a unit you got wrong five times.
 */
export function rankScore(t: Pick<Tally, 'n' | 'sum'>, prior = RIGHT, weight = 1): number {
  return (t.sum + prior * weight) / (t.n + weight)
}

/** The weakest units (under WEAK), worst first: at most `max`. Questions with no unit never count as a weak spot. */
export function weakest<T extends Pick<UnitScore, 'unitId' | 'n' | 'sum' | 'score'>>(units: T[], max = 3): T[] {
  return units
    .filter((u) => u.unitId != null && u.n > 0 && u.score < WEAK)
    .sort((a, b) => rankScore(a) - rankScore(b) || b.n - a.n)
    .slice(0, max)
}

const pc = (x: number) => `${Math.round(x * 100)}%`

/** Plain advice for a weak unit: how badly it went, and where the marks went (choice traps or written answers). */
export function advice(u: Pick<UnitScore, 'score' | 'n' | 'missed' | 'choice' | 'written'>): string {
  const how =
    u.score < 0.4
      ? 'This one needs learning, not more guessing: watch the unit summary first, then drill it.'
      : u.score < 0.6
        ? 'You know bits of it. Run through the summary, then drill until you get most of them right.'
        : 'Nearly there. One drill round should lock it in.'
  const c = u.choice.n ? u.choice.sum / u.choice.n : null
  const w = u.written.n ? u.written.sum / u.written.n : null
  let where = ''
  if (c != null && w != null && w + 0.2 < c) where = ` Your written answers lose the most here (${pc(w)}): practise writing out the key points.`
  else if (c != null && w != null && c + 0.2 < w) where = ` The multiple-choice traps get you here (${pc(c)}): read every option before you pick.`
  return how + where
}

// ---------- across the whole course ----------

export type Trend = 'up' | 'down' | 'steady' | 'new'

export interface CourseSpot extends Tally {
  unitId: string
  /** 0..1 over every graded answer. */
  score: number
  /** The unit's score in the latest attempt that tested it, and the average of the attempts before that. */
  last: number
  before: number | null
  trend: Trend
  /** Finished attempts that tested it. */
  attempts: number
  choice: Tally
  written: Tally
}

export interface CourseWeakSpots {
  /** Every unit that has been tested, weakest first (ranked like `weakest`). */
  spots: CourseSpot[]
  /** Units no finished attempt has tested yet, in course order. */
  untested: string[]
  /** Finished attempts counted. */
  attempts: number
}

/** A change smaller than this between the latest attempt and the ones before is "steady". */
export const TREND_STEP = 0.08

/**
 * Weak spots across every finished attempt (exams and practice): each unit's overall score, how its latest attempt
 * compares to the ones before, and the units never tested yet.
 */
export function courseWeakSpots(
  attempts: Attempt[],
  qmap: Map<string, Question>,
  units: Pick<Unit, 'id' | 'order'>[],
  lessons: Pick<Lesson, 'id' | 'unitId'>[],
): CourseWeakSpots {
  const done = attempts.filter((a) => a.finishedAt).sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0))
  const per = new Map<string, { total: Tally; choice: Tally; written: Tally; runs: number[] }>()
  let counted = 0
  for (const a of done) {
    const b = breakdown(a, qmap, units, lessons)
    if (!b.n) continue
    counted++
    for (const u of b.units) {
      if (u.unitId == null) continue
      const p = per.get(u.unitId) ?? { total: empty(), choice: empty(), written: empty(), runs: [] }
      for (const [to, from] of [
        [p.total, u],
        [p.choice, u.choice],
        [p.written, u.written],
      ] as const) {
        to.n += from.n
        to.sum += from.sum
        to.missed += from.missed
      }
      p.runs.push(u.score)
      per.set(u.unitId, p)
    }
  }
  const spots: CourseSpot[] = [...per].map(([unitId, p]) => {
    const last = p.runs[p.runs.length - 1]
    const prev = p.runs.slice(0, -1)
    const before = prev.length ? prev.reduce((x, y) => x + y, 0) / prev.length : null
    const trend: Trend = before == null ? 'new' : last - before > TREND_STEP ? 'up' : before - last > TREND_STEP ? 'down' : 'steady'
    return { unitId, ...p.total, score: p.total.sum / p.total.n, last, before, trend, attempts: p.runs.length, choice: p.choice, written: p.written }
  })
  spots.sort((a, b) => rankScore(a) - rankScore(b) || b.n - a.n)
  const untested = [...units]
    .sort((a, b) => a.order - b.order)
    .filter((u) => !per.has(u.id))
    .map((u) => u.id)
  return { spots, untested, attempts: counted }
}

/** Colour band of a score bar: red only below a pass. */
export const band = (x: number) => (x >= WEAK ? 'good' : x >= PASS ? 'mid' : 'bad')
