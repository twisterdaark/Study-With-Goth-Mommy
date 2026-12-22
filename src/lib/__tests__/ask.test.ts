import { describe, expect, it } from 'vitest'
import { cardSubject, questionContext, questionSubject, withContext } from '../ask'
import type { AnswerRecord, Question } from '../db'

const q = (o: Partial<Question> = {}): Question => ({
  id: 'q1', courseId: 'c1', unitId: null, lessonId: null, type: 'mcq', difficulty: 'medium', prompt: 'Where is ATP made?',
  choices: ['Nucleus', 'Mitochondria', 'Ribosome'], correct: [1], explanation: 'The inner membrane does it.', modelAnswer: '', rubric: [],
  source: 'bank', starred: false, createdAt: 0, ...o,
})
const a = (o: Partial<AnswerRecord> = {}): AnswerRecord => ({ questionId: 'q1', selected: [], text: '', score: null, feedback: '', ...o })

describe('asking about a question', () => {
  it('leaves the answer key out until it is answered', () => {
    for (const stage of ['answering', 'exam'] as const) {
      const c = questionContext(q(), a({ selected: [0] }), stage)
      expect(c).toContain('B. Mitochondria')
      expect(c).toContain('not checked: A. Nucleus')
      expect(c).not.toMatch(/Correct answer|inner membrane/)
      const w = questionContext(q({ type: 'short', choices: [], correct: [], modelAnswer: 'SECRET', rubric: ['POINT'] }), a({ text: 'my try' }), stage)
      expect(w).toContain('my try')
      expect(w).not.toMatch(/SECRET|POINT/)
    }
  })
  it('gives her everything once it is', () => {
    const c = questionContext(q(), a({ selected: [0], score: 0 }), 'checked')
    expect(c).toMatch(/Correct answer: B\. Mitochondria/)
    expect(c).toMatch(/My answer: A\. Nucleus/)
    expect(c).toContain('inner membrane')
  })
  it('offers hints before, and explanations after', () => {
    const labels = (s: ReturnType<typeof questionSubject>) => s.chips.map((c) => c.label)
    expect(labels(questionSubject(q(), a(), 'answering'))).toContain('Give me a hint')
    expect(labels(questionSubject(q(), a(), 'exam'))).toEqual(['What is it asking?'])
    expect(labels(questionSubject(q(), a({ selected: [0], score: 0 }), 'checked'))).toContain('Why is mine wrong?')
    expect(labels(questionSubject(q(), a({ selected: [1], score: 1 }), 'checked'))).not.toContain('Why is mine wrong?')
    expect(labels(questionSubject(q({ prompt: 'أين يُصنع ATP؟' }), a(), 'answering'))[0]).toBe('أعطيني تلميحًا')
  })
  it('keeps what is on screen on the first message she sees', () => {
    const turns = Array.from({ length: 31 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), text: `t${i}` }))
    const out = withContext(turns, 'CTX')
    expect(out[0].role).toBe('user')
    expect(out[0].text).toMatch(/^CTX/)
    expect(out.at(-1)!.text).toBe('t30')
    expect(out.length).toBeLessThanOrEqual(11)
  })
  it('knows whether a card has been flipped', () => {
    expect(cardSubject('c1', { term: 'ATP', definition: 'energy' }, false).open).toBe(false)
    expect(cardSubject('c1', { term: 'ATP', definition: 'energy' }, true).context).toContain('seen the meaning')
  })
})
