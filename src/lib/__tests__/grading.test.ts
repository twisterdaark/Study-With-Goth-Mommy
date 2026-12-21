import { describe, expect, it } from 'vitest'
import type { Question } from '../db'
import { attemptScore, letter, questionStats, scoreChoice } from '../grading'

const q = (type: Question['type'], correct: number[]): Question => ({
  id: 'q', courseId: 'c', unitId: null, lessonId: null, type, difficulty: 'easy', prompt: 'p',
  choices: ['a', 'b', 'c', 'd'], correct, explanation: '', modelAnswer: '', rubric: [], source: 'bank', starred: false, createdAt: 0,
})

describe('scoreChoice', () => {
  it('scores single answer questions all or nothing', () => {
    expect(scoreChoice(q('mcq', [2]), [2])).toBe(1)
    expect(scoreChoice(q('mcq', [2]), [1])).toBe(0)
    expect(scoreChoice(q('mcq', [2]), [])).toBe(0)
  })
  it('gives partial credit on select-all, penalising wrong picks', () => {
    const m = q('multi', [0, 2])
    expect(scoreChoice(m, [0, 2])).toBe(1)
    expect(scoreChoice(m, [0])).toBe(0.5)
    expect(scoreChoice(m, [0, 1])).toBe(0)
    expect(scoreChoice(m, [1, 3])).toBe(0)
  })
})

describe('attempt helpers', () => {
  it('averages graded answers only', () => {
    expect(attemptScore([
      { questionId: 'a', selected: [], text: '', score: 1, feedback: '' },
      { questionId: 'b', selected: [], text: '', score: 0.5, feedback: '' },
      { questionId: 'c', selected: [], text: '', score: null, feedback: '' },
    ])).toBe(0.75)
    expect(attemptScore([])).toBeNull()
  })
  it('maps letters', () => {
    expect(letter(0.95)).toBe('A')
    expect(letter(0.85)).toBe('B')
    expect(letter(0.5)).toBe('F')
  })
  it('tracks the latest score per question', () => {
    const base = { courseId: 'c', mode: 'practice' as const, title: '', questionIds: [], timeLimit: 0, finishedAt: 1, score: null, summary: '' }
    const s = questionStats([
      { ...base, id: '1', startedAt: 1, answers: [{ questionId: 'x', selected: [], text: '', score: 0, feedback: '' }] },
      { ...base, id: '2', startedAt: 2, answers: [{ questionId: 'x', selected: [], text: '', score: 1, feedback: '' }] },
    ])
    expect(s.get('x')).toEqual({ seen: 2, avg: 0.5, last: 1 })
  })
})
