import { describe, expect, it } from 'vitest'
import type { AnswerRecord, Attempt, Lesson, Question, QuestionType, Unit } from '../db'
import { advice, band, breakdown, courseWeakSpots, rankScore, weakest } from '../weakspots'
import { markTone } from '../grading'

const units = [
  { id: 'u2', order: 1 },
  { id: 'u1', order: 0 },
  { id: 'u3', order: 2 },
] as Unit[]
const lessons = [
  { id: 'l1', unitId: 'u1' },
  { id: 'l3', unitId: 'u3' },
] as Lesson[]

let n = 0
const q = (unitId: string | null, type: QuestionType = 'mcq', lessonId: string | null = null): Question =>
  ({ id: `q${++n}`, unitId, lessonId, type }) as Question
const ans = (qq: Question, score: number | null): AnswerRecord => ({ questionId: qq.id, selected: [], text: '', score, feedback: '' })
const attempt = (answers: AnswerRecord[], finishedAt: number | null = 1): Attempt =>
  ({ id: `a${++n}`, answers, finishedAt, mode: 'exam', title: 'x' }) as Attempt

describe('breakdown', () => {
  const qs = [q('u1'), q('u1', 'short'), q('u2', 'truefalse'), q(null, 'essay', 'l3'), q(null), q('gone')]
  const qmap = new Map(qs.map((x) => [x.id, x]))
  const a = attempt([ans(qs[0], 1), ans(qs[1], 0.5), ans(qs[2], 0), ans(qs[3], 0.6), ans(qs[4], 1), ans(qs[5], 1), ans(q('u1'), 0), { ...ans(qs[0], null), questionId: 'x' }])

  it('groups graded answers by unit in course order, with lessons standing in for a missing unit', () => {
    const b = breakdown(a, qmap, units, lessons)
    // q('u1') at index 6 is not in qmap; "gone" is an unknown unit, so it joins the unitless ones
    expect(b.n).toBe(6)
    expect(b.units.map((u) => u.unitId)).toEqual(['u1', 'u2', 'u3', null])
    const u1 = b.units[0]
    expect(u1.n).toBe(2)
    expect(u1.score).toBeCloseTo(0.75)
    expect(u1.missed).toBe(1)
    expect(u1.choice).toEqual({ n: 1, sum: 1, missed: 0 })
    expect(u1.written).toEqual({ n: 1, sum: 0.5, missed: 1 })
    expect(b.units[2]).toMatchObject({ unitId: 'u3', n: 1, score: 0.6 })
    expect(b.units[3]).toMatchObject({ unitId: null, n: 2, score: 1 })
  })

  it('groups by question type in a fixed order', () => {
    const b = breakdown(a, qmap, units, lessons)
    expect(b.types.map((t) => t.type)).toEqual(['mcq', 'truefalse', 'short', 'essay'])
    expect(b.types[0]).toMatchObject({ n: 3, score: 1 })
  })

  it('skips ungraded answers and clamps scores', () => {
    const x = q('u1')
    const b = breakdown(attempt([ans(x, null), ans(x, 1.4)]), new Map([[x.id, x]]), units, lessons)
    expect(b.n).toBe(1)
    expect(b.units[0].score).toBe(1)
  })
})

describe('weakest', () => {
  it('ranks by a smoothed score so one miss does not beat many, and drops strong and unitless units', () => {
    const us = [
      { unitId: 'a', n: 1, sum: 0, score: 0 },
      { unitId: 'b', n: 6, sum: 1.2, score: 0.2 },
      { unitId: 'c', n: 4, sum: 3.6, score: 0.9 },
      { unitId: null, n: 5, sum: 0, score: 0 },
      { unitId: 'd', n: 5, sum: 3, score: 0.6 },
      { unitId: 'e', n: 3, sum: 2.1, score: 0.7 },
    ]
    expect(weakest(us).map((u) => u.unitId)).toEqual(['b', 'a', 'd'])
    expect(weakest(us, 10).map((u) => u.unitId)).toEqual(['b', 'a', 'd', 'e'])
    expect(rankScore({ n: 0, sum: 0 })).toBeCloseTo(0.7)
  })
})

describe('advice', () => {
  const t = (n: number, sum: number) => ({ n, sum, missed: 0 })
  it('scales with how badly it went', () => {
    expect(advice({ score: 0.2, n: 5, missed: 4, choice: t(5, 1), written: t(0, 0) })).toMatch(/needs learning/)
    expect(advice({ score: 0.5, n: 4, missed: 2, choice: t(4, 2), written: t(0, 0) })).toMatch(/bits of it/)
    expect(advice({ score: 0.7, n: 4, missed: 1, choice: t(4, 2.8), written: t(0, 0) })).toMatch(/Nearly there/)
  })
  it('says where the marks went when choice and written answers differ', () => {
    expect(advice({ score: 0.5, n: 4, missed: 2, choice: t(2, 1.8), written: t(2, 0.2) })).toMatch(/written answers lose the most here \(10%\)/)
    expect(advice({ score: 0.5, n: 4, missed: 2, choice: t(2, 0.2), written: t(2, 1.8) })).toMatch(/multiple-choice traps.*\(10%\)/)
    expect(advice({ score: 0.5, n: 4, missed: 2, choice: t(2, 1), written: t(2, 1) })).not.toMatch(/written|traps/)
  })
})

describe('courseWeakSpots', () => {
  const a1 = q('u1')
  const a2 = q('u1')
  const b1 = q('u2')
  const qmap = new Map([a1, a2, b1].map((x) => [x.id, x]))
  const at = (finishedAt: number, answers: AnswerRecord[]) => attempt(answers, finishedAt)

  it('sums every finished attempt, trends each unit by its latest try and lists untested units', () => {
    const w = courseWeakSpots(
      [
        at(3, [ans(a1, 1), ans(a2, 1), ans(b1, 0)]),
        at(1, [ans(a1, 0), ans(a2, 0)]),
        at(2, [ans(a1, 0), ans(a2, 1), ans(b1, 1)]),
        { ...at(0, [ans(a1, 0)]), finishedAt: null },
        at(4, [ans(a1, null)]),
      ],
      qmap,
      units,
      lessons,
    )
    expect(w.attempts).toBe(3)
    expect(w.untested).toEqual(['u3'])
    const u1 = w.spots.find((s) => s.unitId === 'u1')!
    expect(u1).toMatchObject({ n: 6, attempts: 3, last: 1, trend: 'up' })
    expect(u1.before).toBeCloseTo(0.25)
    expect(u1.score).toBeCloseTo(0.5)
    const u2 = w.spots.find((s) => s.unitId === 'u2')!
    expect(u2).toMatchObject({ n: 2, last: 0, before: 1, trend: 'down', score: 0.5 })
    // same score, but u1 rests on more answers so it ranks as the surer weak spot
    expect(w.spots.map((s) => s.unitId)).toEqual(['u1', 'u2'])
  })

  it('marks a unit tested once as new, and a small change as steady', () => {
    const w = courseWeakSpots([at(1, [ans(a1, 0.5), ans(b1, 0.6)]), at(2, [ans(b1, 0.65)])], qmap, units, lessons)
    expect(w.spots.find((s) => s.unitId === 'u1')!.trend).toBe('new')
    expect(w.spots.find((s) => s.unitId === 'u2')!.trend).toBe('steady')
  })

  it('is empty with no finished attempts', () => {
    expect(courseWeakSpots([], qmap, units, lessons)).toEqual({ spots: [], untested: ['u1', 'u2', 'u3'], attempts: 0 })
  })
})

it('bands scores', () => {
  expect([band(0.9), band(0.8), band(0.7), band(0.5), band(0.49)]).toEqual(['good', 'good', 'mid', 'mid', 'bad'])
  expect([markTone(1), markTone(0.75), markTone(0.5), markTone(0.49), markTone(0)]).toEqual(['good', 'mid', 'mid', 'bad', 'bad'])
})
