// Spaced reviews, tuned for cramming: a small SM-2 style scheduler. Pure (time comes in as `now`), so it is tested.
//
// A new or failed item comes back in 10 minutes (the same sitting), then the next day, and the gaps grow from there
// (hard ×1.2, good ×ease, easy ×ease×1.3). With an exam date on the course, nothing is pushed past the day before the
// exam, so everything you have seen comes up once more before it.

export type Rating = 'again' | 'hard' | 'good' | 'easy'
export const RATINGS: Rating[] = ['again', 'hard', 'good', 'easy']

export interface SrsState {
  /** When it is next due (ms). Graduated items are due from the start of their day. */
  due: number
  /** The gap it was last given, in days; 0 while it is still in its 10-minute learning step. */
  ivl: number
  /** How fast its gaps grow (2.5 to start, 1.3 at least). */
  ease: number
  /** Good reviews in a row since it was last forgotten. */
  reps: number
  /** Times it was forgotten after it had graduated. */
  lapses: number
  /** When it was last reviewed (0 = never). */
  last: number
}

export const MINUTE = 60_000
export const DAY = 86_400_000
/** The learning step: a new or failed item comes back this soon. */
export const STEP_MS = 10 * MINUTE
export const START_EASE = 2.5
export const MIN_EASE = 1.3
export const MAX_EASE = 3.0
/** First gaps when an item graduates from its learning step (days). */
export const GRADUATE = { hard: 1, good: 1, easy: 3 } as const
const EASE_STEP = { again: -0.2, hard: -0.15, good: 0, easy: 0.15 } as const

const clampEase = (e: number) => Math.round(Math.min(MAX_EASE, Math.max(MIN_EASE, e)) * 100) / 100

export function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
/** The start of the day `n` days after the day of `t` (local time, safe across clock changes). */
export function addDays(t: number, n: number): number {
  const d = new Date(startOfDay(t))
  d.setDate(d.getDate() + n)
  return d.getTime()
}
export function endOfDay(t: number): number {
  return addDays(t, 1) - 1
}

export function newSrs(now: number): SrsState {
  return { due: now, ivl: 0, ease: START_EASE, reps: 0, lapses: 0, last: 0 }
}

/** A stored state, checked (rows come back from sync and backups): null when it isn't one. */
export function readSrs(x: unknown): SrsState | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : null)
  const due = num('due')
  if (due == null) return null
  return { due, ivl: Math.max(0, num('ivl') ?? 0), ease: clampEase(num('ease') ?? START_EASE), reps: Math.max(0, num('reps') ?? 0), lapses: Math.max(0, num('lapses') ?? 0), last: num('last') ?? 0 }
}

/** The course's exam time, when it has one. The exam date lives on the course (`Course.exam`), added by the study
 *  planner; read narrowly here so this works with or without it. */
export function examAtOf(course: unknown): number | null {
  const at = (course as { exam?: { at?: unknown } | null } | null | undefined)?.exam?.at
  return typeof at === 'number' && Number.isFinite(at) && at > 0 ? at : null
}

/** The latest an item may be due: the start of the day before the exam, while that day is still ahead. On the day
 *  before the exam (or the exam day) there is no earlier day left, so nothing is capped. */
export function examCap(examAt: number | null | undefined, now: number): number | null {
  if (!examAt || examAt <= now) return null
  const cap = addDays(examAt, -1)
  return cap > endOfDay(now) ? cap : null
}

/** Rates one review and gives the item's next state. `prev` undefined/null is a brand-new item. */
export function schedule(prev: SrsState | null | undefined, rating: Rating, now: number, examAt?: number | null): SrsState {
  const s = prev ?? newSrs(now)
  const ease = clampEase(s.ease + EASE_STEP[rating])
  if (rating === 'again') return { due: now + STEP_MS, ivl: 0, ease, reps: 0, lapses: s.lapses + (s.ivl > 0 ? 1 : 0), last: now }

  let ivl: number
  if (s.ivl <= 0) ivl = GRADUATE[rating]
  else {
    // Seen before it was due: grow from the time that has really passed, and never shrink a good one.
    const early = now < startOfDay(s.due)
    const elapsed = Math.max(1, (now - (s.last || now)) / DAY)
    const base = early ? Math.min(s.ivl, elapsed) : s.ivl
    const hard = Math.max(1, base * 1.2)
    const good = Math.max(base * ease, hard + 1)
    const easy = Math.max(base * ease * 1.3, good + 1)
    ivl = rating === 'hard' ? hard : rating === 'good' ? Math.max(good, early ? s.ivl : 0) : Math.max(easy, early ? s.ivl : 0)
  }
  ivl = Math.max(1, Math.round(ivl))
  let due = addDays(now, ivl)
  const cap = examCap(examAt, now)
  if (cap != null && due > cap) {
    due = cap
    ivl = Math.max(1, Math.round((cap - startOfDay(now)) / DAY))
  }
  return { due, ivl, ease, reps: s.reps + 1, lapses: s.lapses, last: now }
}

/** Due today: anything due before the day ends (a 10-minute step included). */
export function isDue(s: SrsState | null | undefined, now: number): boolean {
  return !!s && s.due <= endOfDay(now)
}

/** How a marked answer rates: fully right is good (a strong written answer too), a decent written answer is hard,
 *  anything wrong or only partly right is again. */
export function ratingForScore(score: number, written: boolean): Rating {
  if (written) return score >= 0.9 ? 'good' : score >= 0.7 ? 'hard' : 'again'
  return score >= 0.999 ? 'good' : 'again'
}

/**
 * A marked answer from practice or an exam, applied to the question's review state. A question you got wrong (or only
 * partly right) enters the queue; one already in the queue moves on when you get it right while it is due. Returns
 * null when nothing changes (a right answer to a question that isn't due, or isn't in the queue).
 */
export function fromAnswer(prev: SrsState | null | undefined, score: number, written: boolean, now: number, examAt?: number | null): SrsState | null {
  const rating = ratingForScore(score, written)
  if (rating === 'good' && (!prev || !isDue(prev, now))) return null
  if (rating === 'hard' && prev && !isDue(prev, now)) return null
  return schedule(prev, rating, now, examAt)
}

/** "10 min", "1 day", "3 days", "2 mo": the gap from `now` until `due`. */
export function gapLabel(due: number, now: number): string {
  const days = Math.round((startOfDay(due) - startOfDay(now)) / DAY)
  // Graduated items are due from the start of a day: count those in days, whatever the time is now.
  if (days >= 1 && (due === startOfDay(due) || due - now >= 20 * 3_600_000))
    return days < 45 ? `${days} day${days === 1 ? '' : 's'}` : `${Math.round(days / 30)} mo`
  const ms = Math.max(0, due - now)
  if (ms < 50 * MINUTE) return `${Math.max(1, Math.round(ms / MINUTE))} min`
  return `${Math.round(ms / 3_600_000)} h`
}

/** What each rating would do, for the labels under the buttons. */
export function preview(prev: SrsState | null | undefined, now: number, examAt?: number | null): Record<Rating, string> {
  const out = {} as Record<Rating, string>
  for (const r of RATINGS) out[r] = gapLabel(schedule(prev, r, now, examAt).due, now)
  return out
}
