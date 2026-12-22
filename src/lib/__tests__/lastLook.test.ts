import { describe, expect, it } from 'vitest'
import type { Attempt, Course, Lesson, Question, Unit } from '../db'
import { lastLook, rightAnswer } from '../lastLook'
import type { Board } from '../schemas'

const item = (kind: string, text: string) => ({ kind, text, layout: 'none', items: [], answer: -1, explain: '' })
const board = (...items: ReturnType<typeof item>[]) => ({ parts: [{ title: 'p', steps: [{ say: 's', board: items }] }] }) as unknown as Board
const q = (id: string, over: Partial<Question> = {}): Question =>
  ({ id, courseId: 'c', unitId: 'u1', lessonId: null, type: 'mcq', difficulty: 'easy', prompt: id, choices: ['a', 'b', 'c'], correct: [1], explanation: '', modelAnswer: '', rubric: [], source: 'bank', starred: false, createdAt: 0, ...over }) as Question
const attempt = (startedAt: number, scores: Record<string, number>): Attempt =>
  ({ id: `a${startedAt}`, courseId: 'c', mode: 'practice', title: '', questionIds: [], timeLimit: 0, startedAt, finishedAt: startedAt, score: 1, summary: '',
    answers: Object.entries(scores).map(([questionId, score]) => ({ questionId, score, selected: [], text: '', feedback: '' })) }) as Attempt
const formula = (name: string, gotcha: string) => ({ name, latex: 'F = ma', symbols: [], whenToUse: '', cues: [], gotcha, example: '' })

const d = {
  course: { id: 'c', name: 'C', description: '', overview: '', createdAt: 0, updatedAt: 0, formulaSheet: { madeAt: 0, groups: [{ topic: 'T', unitId: 'u2', whichOne: '', formulas: [formula('Newton', 'Net force, not one force.')] }] },
    examFocus: { units: { u1: { level: 'low', why: '' } }, tip: '', at: 0 } } as unknown as Course,
  units: [
    { id: 'u1', courseId: 'c', order: 0, title: 'One', summary: '', objectives: [], recap: board(item('point', 'P1'), item('tip', 'Read the units'), item('formula', 'x^2')) },
    { id: 'u2', courseId: 'c', order: 1, title: 'Two', summary: '', objectives: [] },
  ] as Unit[],
  lessons: [{ id: 'l1', courseId: 'c', unitId: 'u2', order: 0, title: 'L', summary: 'About L', content: '', keyTerms: [{ term: 'T', definition: 'D' }], quick: board(item('point', 'Q1'), item('tip', 'read the  units')) }] as unknown as Lesson[],
  questions: [q('fixed'), q('half'), q('wrong'), q('never')],
  attempts: [attempt(1, { fixed: 0, half: 1, wrong: 0 }), attempt(2, { fixed: 1, half: 0.5 })],
}

describe('the last look', () => {
  const look = lastLook(d)
  it('lists what you last got wrong, worst first, not what you have fixed or never tried', () => {
    expect(look.missed.map((x) => x.id)).toEqual(['wrong', 'half'])
  })
  it('gathers each trap once, from her boards and the formula sheet', () => {
    expect(look.traps).toHaveLength(2)
    expect(look.traps).toContain('**Newton:** Net force, not one force.')
    expect(look.traps.filter((t) => /read the units/i.test(t))).toHaveLength(1)
  })
  it('puts units that barely count last, keeping their course numbers, with points but no tips', () => {
    expect(look.units.map((u) => u.n)).toEqual([2, 1])
    expect(look.units[1].points).toEqual(['P1'])
    expect(look.units[1].formulas).toEqual([{ name: '', latex: 'x^2' }])
    expect(look.units[0]).toMatchObject({ points: ['Q1'], formulas: [{ name: 'Newton', latex: 'F = ma' }], terms: [{ term: 'T', definition: 'D' }] })
  })
  it('gives the right answer for choices and for written questions', () => {
    expect(rightAnswer(q('x', { correct: [0, 2] }))).toBe('a · c')
    expect(rightAnswer(q('x', { type: 'essay', choices: [], correct: [], modelAnswer: 'Because.' }))).toBe('Because.')
    expect(rightAnswer(q('x', { type: 'short', choices: [], correct: [], rubric: ['one', 'two'] }))).toBe('- one\n- two')
  })
})
