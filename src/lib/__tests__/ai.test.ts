import { describe, expect, it } from 'vitest'
import { courseTopic, isTopicOnly, materialBlocks, materialsText, topicSource, toQuestion } from '../ai'
import type { Lesson, Material } from '../db'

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

describe('courses without materials', () => {
  const course = { name: 'Control Systems', description: 'Bode plots for my controls exam on Friday' }
  const notes = { id: 'm', courseId: 'c', name: 'Notes', kind: 'text', mediaType: 'text/plain', data: 'The nucleus stores DNA.', bytes: 23, included: true, addedAt: 0 } as Material

  it('sends the topic in place of the materials, and says there are none', () => {
    const blocks = materialBlocks([], course)
    expect(blocks).toHaveLength(1)
    const text = (blocks[0] as { text: string }).text
    expect(text).toContain('Bode plots for my controls exam on Friday')
    expect(text).toContain('Course: Control Systems')
    expect(text).toContain('no uploaded materials')
    expect(isTopicOnly([{ ...notes, included: false }])).toBe(true)
  })
  it('falls back to the course name when no topic was stored', () => {
    expect(courseTopic({ name: 'Organic Chemistry', description: '  ' })).toBe('Organic Chemistry')
    expect(topicSource({ name: 'Organic Chemistry', description: '' })).not.toContain('Course:')
  })
  it('still asks for materials when no course is given', () => {
    expect(() => materialBlocks([])).toThrow(/Upload at least one material/)
  })
  it('keeps materials, with the cache breakpoint on the last block, when there are some', () => {
    const blocks = materialBlocks([notes, { ...notes, id: 'm2', name: 'More' }], course)
    expect(blocks).toHaveLength(2)
    expect((blocks[1] as { cache_control?: unknown }).cache_control).toEqual({ type: 'ephemeral' })
    expect(JSON.stringify(blocks)).not.toContain('no uploaded materials')
    expect(materialsText([]).text).toBe('')
  })
})
