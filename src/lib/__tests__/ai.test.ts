import { describe, expect, it } from 'vitest'
import { toQuestion } from '../ai'
import type { Lesson } from '../db'

const lessons = [{ id: 'L1', unitId: 'U1', title: 'Mitosis' } as Lesson]
const gen = {
  type: 'mcq' as const, difficulty: 'easy' as const, prompt: 'What?', choices: ['a', 'b', ''], correct: [1],
  explanation: 'e', modelAnswer: '', rubric: [], lessonTitle: 'mitosis',
}

describe('toQuestion', () => {
  it('links lessons by title, case-insensitively, and drops empty choices', () => {
    const q = toQuestion(gen, 'c', lessons, null, 'bank')!
    expect(q.lessonId).toBe('L1')
    expect(q.unitId).toBe('U1')
    expect(q.choices).toEqual(['a', 'b'])
  })
  it('rejects choice questions without a valid answer', () => {
    expect(toQuestion({ ...gen, correct: [7] }, 'c', lessons, null, 'bank')).toBeNull()
  })
  it('normalises true/false', () => {
    const q = toQuestion({ ...gen, type: 'truefalse', choices: ['False', 'True'], correct: [1] }, 'c', [], 'U9', 'bank')!
    expect(q.choices).toEqual(['True', 'False'])
    expect(q.correct).toEqual([0])
    expect(q.unitId).toBe('U9')
  })
  it('strips choices from written questions', () => {
    const q = toQuestion({ ...gen, type: 'essay', choices: ['x'], correct: [0] }, 'c', [], null, 'exam')!
    expect(q.choices).toEqual([])
    expect(q.correct).toEqual([])
  })
})
