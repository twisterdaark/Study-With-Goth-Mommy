import { beforeEach, describe, expect, it } from 'vitest'
import { AIError } from '../ai'
import type { Lesson, Question, Unit } from '../db'
import type { Plan, PlanTask, TaskKind } from '../examPlan'
import { AT_ONCE, clearPrep, getPrep, isMade, type PrepItem, prepItems, startPrep, stopPrep } from '../prep'

const unit = (id: string, over: Partial<Unit> = {}): Unit => ({ id, courseId: 'c', order: 0, title: id, summary: '', objectives: [], ...over })
const lesson = (id: string, unitId: string, over: Partial<Lesson> = {}): Lesson =>
  ({ id, courseId: 'c', unitId, order: 0, title: id, summary: '', content: '', keyTerms: [], generatedAt: null, completedAt: null, ...over }) as Lesson
const question = (i: number, unitId: string): Question =>
  ({ id: `q${i}`, courseId: 'c', unitId, lessonId: null, type: 'mcq', difficulty: 'easy', prompt: `Q${i}`, choices: ['a', 'b'], correct: [0], explanation: '', modelAnswer: '', rubric: [], source: 'bank', starred: false, createdAt: i }) as Question
const board = { parts: [] }
const task = (kind: TaskKind, ref: string, over: Partial<PlanTask> = {}): PlanTask =>
  ({ id: `c:${kind}:${ref}`, courseId: 'c', kind, title: `${kind} ${ref}`, sub: '', minutes: 5, link: '', done: false, doneAt: null, ticked: false, weight: 1, ...over }) as PlanTask
const plan = (...days: PlanTask[][]) => ({ days: days.map((tasks, i) => ({ key: `2026-12-2${i + 2}`, tasks })) }) as unknown as Plan
const item = (i: number): PrepItem => ({ id: `c:unit:u${i}`, courseId: 'c', kind: 'unit', ref: `u${i}`, title: `Unit ${i}`, day: '2026-12-22' })

beforeEach(() => {
  stopPrep()
  clearPrep()
})

describe('what still has to be made', () => {
  const d = {
    courses: [{ id: 'c' }],
    units: [unit('u1', { recap: board }), unit('u2')],
    lessons: [lesson('l1', 'u1', { quick: board }), lesson('l2', 'u2')],
    questions: [question(1, 'u1'), question(2, 'u1'), question(3, 'u1'), question(4, 'u2')],
  }
  it('lists it in the plan’s order, without what is made, done, or not something she writes', () => {
    const p = plan(
      [task('reviews', 'x'), task('unit', 'u1'), task('quiz', 'u1'), task('unit', 'u2', { done: true }), task('quiz', 'u2')],
      [task('formulas', ''), task('quick', 'l1'), task('quick', 'l2'), task('full', 'l1'), task('mock', '')],
    )
    expect(prepItems(p, d).map((x) => `${x.day.slice(-2)} ${x.kind} ${x.ref}`)).toEqual(['22 quiz u2', '23 formulas ', '23 quick l2', '23 full l1'])
    expect(prepItems(p, d, 'other')).toEqual([])
  })
  it('counts an empty formula sheet, and anything deleted, as made', () => {
    expect(isMade({ kind: 'formulas', ref: '', courseId: 'c' }, d)).toBe(false)
    expect(isMade({ kind: 'formulas', ref: '', courseId: 'c' }, { ...d, courses: [{ id: 'c', formulaSheet: { groups: [], madeAt: 1 } }] })).toBe(true)
    expect(isMade({ kind: 'unit', ref: 'gone', courseId: 'c' }, d)).toBe(true)
  })
})

describe('making it all', () => {
  const items = [1, 2, 3, 4, 5].map(item)
  it('makes everything in order, a couple at a time', async () => {
    const made: string[] = []
    let live = 0
    let peak = 0
    await startPrep(items, async (x) => {
      peak = Math.max(peak, ++live)
      made.push(x.ref)
      await new Promise((r) => setTimeout(r, 2))
      live--
    })
    expect(made).toEqual(['u1', 'u2', 'u3', 'u4', 'u5'])
    expect(peak).toBe(AT_ONCE)
    expect(getPrep()).toMatchObject({ running: false, finished: true, done: 5, failed: 0, now: [], error: '' })
  })
  it('stops at the usage limit and says so', async () => {
    let n = 0
    await startPrep(items, async () => {
      if (++n === 3) throw new AIError('Limit reached.', 'stop')
    })
    expect(getPrep()).toMatchObject({ running: false, finished: false, error: 'Limit reached.' })
    expect(getPrep().done).toBeLessThan(5)
    expect(n).toBeLessThan(5)
  })
  it('waits and tries again when there were too many requests', async () => {
    let n = 0
    await startPrep([item(1)], async () => {
      if (++n < 3) throw new AIError('Too many', 'wait')
    }, 1)
    expect(getPrep()).toMatchObject({ done: 1, failed: 0, finished: true })
  })
  it('goes past one thing that fails, but gives up after three in a row', async () => {
    await startPrep(items, async (x) => {
      if (x.ref === 'u2') throw new Error('odd')
    })
    expect(getPrep()).toMatchObject({ done: 4, failed: 1, finished: true, error: '' })
    let n = 0
    await startPrep(Array.from({ length: 12 }, (_, i) => item(i)), async () => {
      n++
      throw new Error('broken')
    })
    expect(getPrep()).toMatchObject({ done: 0, finished: false, error: 'broken' })
    expect(n).toBeLessThanOrEqual(4)
  })
  it('stops when you ask', async () => {
    const run = startPrep(items, (_x, o) => new Promise((_ok, no) => o.signal!.addEventListener('abort', () => no(new Error('aborted')))))
    expect(getPrep().now).toHaveLength(2)
    stopPrep()
    await run
    expect(getPrep()).toMatchObject({ running: false, finished: false, done: 0, failed: 0, error: '' })
  })
})
