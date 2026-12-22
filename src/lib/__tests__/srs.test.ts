import { describe, expect, it } from 'vitest'
import {
  addDays,
  DAY,
  endOfDay,
  examAtOf,
  examCap,
  fromAnswer,
  gapLabel,
  isDue,
  MIN_EASE,
  newSrs,
  preview,
  ratingForScore,
  readSrs,
  schedule,
  startOfDay,
  STEP_MS,
} from '../srs'

// Tuesday 22 Dec 2026, 14:00 local time.
const NOW = new Date(2026, 11, 22, 14, 0, 0).getTime()
const daysFrom = (t: number, due: number) => Math.round((startOfDay(due) - startOfDay(t)) / DAY)

describe('schedule (crunch steps)', () => {
  it('a new item rated again comes back in 10 minutes, then the next day', () => {
    const a = schedule(undefined, 'again', NOW)
    expect(a.due).toBe(NOW + STEP_MS)
    expect(a.ivl).toBe(0)
    const b = schedule(a, 'good', NOW + STEP_MS)
    expect(b.ivl).toBe(1)
    expect(b.due).toBe(addDays(NOW, 1))
    expect(b.reps).toBe(1)
  })

  it('easy graduates further, hard the next day with a lower ease', () => {
    expect(schedule(undefined, 'easy', NOW).ivl).toBe(3)
    const h = schedule(undefined, 'hard', NOW)
    expect(h.ivl).toBe(1)
    expect(h.ease).toBeLessThan(2.5)
  })

  it('gaps grow from there: hard < good < easy', () => {
    const s = { ...newSrs(NOW), ivl: 4, due: addDays(NOW, 0), last: NOW - 4 * DAY, reps: 2 }
    const hard = schedule(s, 'hard', NOW)
    const good = schedule(s, 'good', NOW)
    const easy = schedule(s, 'easy', NOW)
    expect(hard.ivl).toBe(5)
    expect(good.ivl).toBe(10)
    expect(easy.ivl).toBeGreaterThan(good.ivl)
    expect(good.due).toBe(addDays(NOW, 10))
  })

  it('forgetting a graduated item counts a lapse, drops the ease and goes back to the 10-minute step', () => {
    const s = { ...newSrs(NOW), ivl: 6, ease: 2.5, reps: 3, due: startOfDay(NOW), last: NOW - 6 * DAY }
    const a = schedule(s, 'again', NOW)
    expect(a).toMatchObject({ ivl: 0, reps: 0, lapses: 1, due: NOW + STEP_MS })
    expect(a.ease).toBeCloseTo(2.3)
    // then the next day again
    expect(schedule(a, 'good', NOW + STEP_MS).ivl).toBe(1)
  })

  it('the ease never drops below its floor', () => {
    let s = schedule(undefined, 'again', NOW)
    for (let i = 0; i < 20; i++) s = schedule(s, 'again', NOW)
    expect(s.ease).toBe(MIN_EASE)
  })

  it('a review before it is due never shrinks a good gap', () => {
    const s = { ...newSrs(NOW), ivl: 10, due: addDays(NOW, 8), last: NOW - 2 * DAY, reps: 3 }
    const g = schedule(s, 'good', NOW)
    expect(g.ivl).toBeGreaterThanOrEqual(10)
    expect(g.ivl).toBeLessThan(25)
  })
})

describe('exam cap', () => {
  const friday = new Date(2026, 11, 25, 9, 0).getTime()
  it('reads the exam date defensively', () => {
    expect(examAtOf({ exam: { at: friday } })).toBe(friday)
    expect(examAtOf({ exam: null })).toBeNull()
    expect(examAtOf({})).toBeNull()
    expect(examAtOf(undefined)).toBeNull()
    expect(examAtOf({ exam: { at: 'soon' } })).toBeNull()
  })

  it('nothing is pushed past the day before the exam', () => {
    const s = { ...newSrs(NOW), ivl: 5, due: startOfDay(NOW), last: NOW - 5 * DAY }
    const g = schedule(s, 'good', NOW, friday)
    expect(g.due).toBe(addDays(friday, -1)) // Thursday
    expect(daysFrom(NOW, g.due)).toBe(2)
    expect(g.ivl).toBe(2)
    expect(schedule(undefined, 'easy', NOW, friday).due).toBe(addDays(friday, -1))
    // a short gap that already lands before the cap is left alone
    expect(schedule(undefined, 'good', NOW, friday).due).toBe(addDays(NOW, 1))
  })

  it('no cap once the day before the exam has come, or after the exam', () => {
    const thursday = new Date(2026, 11, 24, 10, 0).getTime()
    expect(examCap(friday, thursday)).toBeNull()
    expect(examCap(friday, friday + DAY)).toBeNull()
    expect(examCap(friday, NOW)).toBe(addDays(friday, -1))
    expect(examCap(null, NOW)).toBeNull()
  })
})

describe('what is due', () => {
  it('due today means before the day ends', () => {
    expect(isDue({ ...newSrs(NOW), due: endOfDay(NOW) }, NOW)).toBe(true)
    expect(isDue({ ...newSrs(NOW), due: endOfDay(NOW) + 1 }, NOW)).toBe(false)
    expect(isDue(null, NOW)).toBe(false)
  })

  it('stored states are checked', () => {
    expect(readSrs(null)).toBeNull()
    expect(readSrs({ due: 'x' })).toBeNull()
    expect(readSrs({ due: 5 })).toMatchObject({ due: 5, ivl: 0, ease: 2.5, reps: 0, lapses: 0 })
    expect(readSrs({ due: 5, ease: 0.2 })!.ease).toBe(MIN_EASE)
  })
})

describe('marked answers', () => {
  it('rates by score', () => {
    expect(ratingForScore(1, false)).toBe('good')
    expect(ratingForScore(0.5, false)).toBe('again')
    expect(ratingForScore(0, false)).toBe('again')
    expect(ratingForScore(0.95, true)).toBe('good')
    expect(ratingForScore(0.75, true)).toBe('hard')
    expect(ratingForScore(0.6, true)).toBe('again')
  })

  it('a wrong or partly right answer enters the queue; a right one to a new question does not', () => {
    expect(fromAnswer(undefined, 1, false, NOW)).toBeNull()
    expect(fromAnswer(undefined, 0, false, NOW)!.due).toBe(NOW + STEP_MS)
    expect(fromAnswer(undefined, 0.5, false, NOW)!.due).toBe(NOW + STEP_MS)
    expect(fromAnswer(undefined, 0.75, true, NOW)!.ivl).toBe(1)
  })

  it('a queued question moves on only when it is due; a miss always sends it back', () => {
    const due = schedule(undefined, 'again', NOW - DAY)
    expect(fromAnswer(due, 1, false, NOW)!.ivl).toBe(1)
    const later = { ...newSrs(NOW), ivl: 4, due: addDays(NOW, 3), last: NOW - DAY }
    expect(fromAnswer(later, 1, false, NOW)).toBeNull()
    expect(fromAnswer(later, 0, false, NOW)).toMatchObject({ ivl: 0, lapses: 1 })
  })
})

describe('labels', () => {
  it('says how long until it comes back', () => {
    expect(gapLabel(NOW + STEP_MS, NOW)).toBe('10 min')
    expect(gapLabel(addDays(NOW, 1), NOW)).toBe('1 day')
    expect(gapLabel(addDays(NOW, 4), NOW)).toBe('4 days')
    expect(gapLabel(addDays(NOW, 90), NOW)).toBe('3 mo')
    // late at night, tomorrow is still "1 day"
    const late = new Date(2026, 11, 22, 23, 30).getTime()
    expect(gapLabel(addDays(late, 1), late)).toBe('1 day')
    expect(gapLabel(late + STEP_MS, late)).toBe('10 min')
  })

  it('previews each rating', () => {
    expect(preview(undefined, NOW)).toEqual({ again: '10 min', hard: '1 day', good: '1 day', easy: '3 days' })
  })
})
