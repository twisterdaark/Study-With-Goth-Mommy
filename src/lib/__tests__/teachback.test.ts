import { describe, expect, it } from 'vitest'
import type { Lesson, Unit } from '../db'
import { applyEvent, EMPTY, HEARTS } from '../rewards'
import type { Board } from '../schemas'
import { STEP_MS } from '../srs'
import {
  addTry,
  bandLabel,
  bestOf,
  cleanGrade,
  coverPoints,
  gapQuestions,
  KEEP_TRIES,
  moodFor,
  nextToTeach,
  readTries,
  teachHref,
  teachSource,
  type TeachGrade,
} from '../teachback'

const lesson = (id: string, extra: Partial<Lesson> = {}): Lesson => ({
  id,
  courseId: 'c',
  unitId: 'u1',
  order: 0,
  title: `Lesson ${id}`,
  summary: `What ${id} is about`,
  content: '',
  keyTerms: [],
  generatedAt: null,
  completedAt: null,
  ...extra,
})
const unit = (extra: Partial<Unit> = {}): Unit => ({ id: 'u1', courseId: 'c', order: 0, title: 'Cells', summary: 'All about cells', objectives: [], ...extra })
const board = (...titles: string[]): Board => ({ parts: titles.map((title) => ({ title, steps: [{ say: `About ${title}.`, board: [] }] })) })

describe('cleanGrade', () => {
  it('clamps the score, trims lines and keeps at most 4 of each', () => {
    const raw: TeachGrade = {
      score: 134.6,
      right: ['  a  ', '', 'b', 'c', 'd', 'e'],
      gaps: [
        { point: 'p1', fix: 'f1', ask: 'q1' },
        { point: '', fix: '', ask: 'nothing' },
        { point: 'p2', fix: 'f2', ask: '' },
        { point: 'p3', fix: 'f3', ask: '' },
        { point: 'p4', fix: 'f4', ask: '' },
        { point: 'p5', fix: 'f5', ask: '' },
      ],
      followUp: ' why?  ',
      verdict: 'x'.repeat(400),
    }
    const g = cleanGrade(raw)
    expect(g.score).toBe(100)
    expect(g.right).toEqual(['a', 'b', 'c', 'd'])
    expect(g.gaps.map((x) => x.point)).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(g.followUp).toBe('why?')
    expect(g.verdict.length).toBeLessThanOrEqual(220)
    expect(cleanGrade({ ...raw, score: -5 }).score).toBe(0)
    expect(cleanGrade({ ...raw, score: Number.NaN }).score).toBe(0)
  })
})

describe('moods and labels', () => {
  it('fit the score', () => {
    expect(moodFor(95)).toBe('proud')
    expect(moodFor(70)).toBe('happy')
    expect(moodFor(50)).toBe('gentle')
    expect(moodFor(10)).toBe('pout')
    expect(bandLabel(90)).toBe('You could teach this')
    expect(bandLabel(5)).toBe('Not yet')
  })
})

describe('tries on the row', () => {
  it('keeps the last few, checked', () => {
    let tries: unknown = undefined
    for (let i = 0; i < KEEP_TRIES + 3; i++) tries = addTry(tries, { at: i, score: i * 10, gaps: [] })
    const r = readTries(tries)
    expect(r).toHaveLength(KEEP_TRIES)
    expect(r[0].at).toBe(3)
    expect(bestOf(r)).toBe(70)
    expect(bestOf([])).toBeNull()
    expect(readTries([{ at: 1, score: 150, gaps: ['x', 3] }, { nope: true }, null])).toEqual([{ at: 1, score: 100, gaps: ['x'] }])
    expect(readTries('junk')).toEqual([])
  })
})

describe('coverPoints', () => {
  it('uses the board parts, minus the recap', () => {
    const l = lesson('a', { board: board('What a cell is', 'Organelles', 'Recap') })
    expect(coverPoints({ kind: 'lesson', lesson: l })).toEqual(['What a cell is', 'Organelles'])
  })
  it('falls back to key terms, then headings, then general prompts', () => {
    const terms = lesson('b', { keyTerms: [{ term: 'ATP', definition: '' }, { term: 'Ribosome', definition: '' }] })
    expect(coverPoints({ kind: 'lesson', lesson: terms })).toEqual(['What “ATP” means', 'What “Ribosome” means'])
    const heads = lesson('c', { content: '# Title\n## First idea\ntext\n## Second **idea**\n## Recap' })
    expect(coverPoints({ kind: 'lesson', lesson: heads })).toEqual(['First idea', 'Second idea'])
    const bare = coverPoints({ kind: 'lesson', lesson: lesson('d') })
    expect(bare.length).toBeGreaterThanOrEqual(2)
    expect(bare.length).toBeLessThanOrEqual(4)
  })
  it('uses a unit’s objectives, else its lessons in order', () => {
    expect(coverPoints({ kind: 'unit', unit: unit({ objectives: ['Name organelles', 'Explain ATP', 'Compare cells', 'Draw one', 'Extra'] }) })).toHaveLength(4)
    const ls = [lesson('y', { order: 1, title: 'Second' }), lesson('x', { order: 0, title: 'First' }), lesson('z', { unitId: 'u2', title: 'Other' })]
    expect(coverPoints({ kind: 'unit', unit: unit() }, ls)).toEqual(['First', 'Second'])
  })
})

describe('teachSource', () => {
  it('grounds a lesson in its board and a unit in its lessons', () => {
    const l = lesson('a', { board: board('Organelles') })
    expect(teachSource({ kind: 'lesson', lesson: l }, [l])).toContain('## Organelles')
    const u = teachSource({ kind: 'unit', unit: unit({ objectives: ['Know it'] }) }, [l, lesson('o', { unitId: 'u2', title: 'Elsewhere' })])
    expect(u).toContain('All about cells')
    expect(u).toContain('- Know it')
    expect(u).toContain('Lesson a')
    expect(u).not.toContain('Elsewhere')
  })
})

describe('gapQuestions', () => {
  it('turns each gap into a short review question due in the next sitting', () => {
    const l = lesson('a')
    const qs = gapQuestions({ gaps: [{ point: 'No ATP synthase', fix: 'ATP synthase makes ATP.', ask: 'What makes ATP?' }, { point: 'p', fix: '', ask: '' }] }, { kind: 'lesson', lesson: l }, 'c', 1000)
    expect(qs).toHaveLength(1)
    expect(qs[0]).toMatchObject({ type: 'short', prompt: 'What makes ATP?', modelAnswer: 'ATP synthase makes ATP.', lessonId: 'a', unitId: 'u1', courseId: 'c' })
    expect(qs[0].srs?.due).toBe(1000 + STEP_MS)
    const uq = gapQuestions({ gaps: [{ point: 'Missing X', fix: 'X is Y.', ask: '' }] }, { kind: 'unit', unit: unit() }, 'c', 0)
    expect(uq[0]).toMatchObject({ prompt: 'Explain: Missing X', lessonId: null, unitId: 'u1' })
  })
})

describe('nextToTeach', () => {
  it('starts with what you studied but never taught back, then your weakest', () => {
    const a = lesson('a')
    const b = lesson('b', { openedAt: 5 })
    const c = lesson('c', { completedAt: 9 })
    expect(nextToTeach([a, b, c])?.id).toBe('c')
    const done = (id: string, score: number) => lesson(id, { openedAt: 1, teachBack: [{ at: 1, score, gaps: [] }] })
    expect(nextToTeach([done('x', 90), done('y', 40), done('z', 60), a])?.id).toBe('y')
    expect(nextToTeach([done('x', 90), a])?.id).toBe('a')
    expect(nextToTeach([done('x', 80), a])?.id).toBe('a')
    expect(nextToTeach([done('x', 80), done('w', 90)])?.id).toBe('x')
    expect(nextToTeach([done('x', 90)])).toBeNull()
  })
  it('links to the tab with the topic picked', () => {
    expect(teachHref('c1', { kind: 'unit', id: 'u9' })).toBe('/c/c1/teach?unit=u9')
  })
})

describe('the teach reward', () => {
  const ctx = { now: new Date(2026, 11, 22, 12).getTime(), rng: () => 0.5 }
  const base = { ...EMPTY, lastDay: '2026-12-22' }
  it('pays by band, a little for any try, once per try', () => {
    const hi = applyEvent(base, 'teach', { id: 't1', score: 0.92 }, ctx)
    expect(hi.outcome.gained).toBe(HEARTS.band['90'])
    expect(hi.outcome.label).toContain('Taught it back 92%')
    const lo = applyEvent(base, 'teach', { id: 't2', score: 0.1 }, ctx)
    expect(lo.outcome.gained).toBe(HEARTS.right)
    expect(lo.outcome.penanceStarted).toBeUndefined()
    expect(applyEvent(hi.state, 'teach', { id: 't1', score: 0.92 }, ctx).outcome.dup).toBe(true)
  })
})
