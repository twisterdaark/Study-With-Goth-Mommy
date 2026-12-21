import { describe, expect, it } from 'vitest'
import { parts, PART_QUESTIONS, withBankQuestions } from '../board'
import type { Question } from '../db'
import type { Board, BoardItem } from '../schemas'

const item = (kind: BoardItem['kind'], text: string, extra: Partial<BoardItem> = {}): BoardItem => ({
  kind,
  text,
  layout: 'none',
  items: [],
  answer: -1,
  explain: '',
  ...extra,
})
const ask = (text: string, answer = 1) => item('question', text, { items: ['A', 'B', 'C'], answer, explain: 'Because.' })

/** A board made with the old prompt: one question at the end of most parts, none in the recap. */
const OLD: Board = {
  parts: [
    {
      title: 'Cells',
      steps: [
        { say: 'Today we meet the organelles.', board: [item('heading', 'Organelles')] },
        { say: 'The nucleus holds the DNA.', board: [item('point', '**Nucleus**: DNA')] },
        { say: 'Which organelle gives the orders?', board: [ask('Which organelle controls the cell?')] },
      ],
    },
    {
      title: 'Energy',
      steps: [
        { say: 'Mitochondria make ATP.', board: [item('point', 'Mitochondria: ATP')] },
        { say: 'Where is most ATP made?', board: [ask('Where is most ATP made?')] },
        { say: 'And one more.', board: [ask('What is ATP?')] },
      ],
    },
    {
      title: 'Recap',
      steps: [
        { say: 'Let us stack up what to remember.', board: [item('point', 'Nucleus controls')] },
        { say: 'That is the lesson, darling.', board: [] },
      ],
    },
  ],
}

let n = 0
const q = (prompt: string, extra: Partial<Question> = {}): Question => ({
  id: `q${++n}`,
  courseId: 'c',
  unitId: 'u',
  lessonId: 'l',
  type: 'mcq',
  difficulty: 'easy',
  prompt,
  choices: ['One', 'Two', 'Three', 'Four'],
  correct: [2],
  explanation: 'It is three.',
  modelAnswer: '',
  rubric: [],
  source: 'lesson',
  starred: false,
  createdAt: n,
  ...extra,
})

const questionsIn = (pt: { steps: { question: BoardItem | null }[] }) => pt.steps.filter((s) => s.question).map((s) => s.question!.text)

describe('withBankQuestions', () => {
  it('tops every part up to two check questions, in order, and leaves full parts alone', () => {
    const ps = parts(OLD)
    const bank = [q('What does the Golgi do?'), q('What do ribosomes build?'), q('Which organelle makes ATP?')]
    const out = withBankQuestions(ps, bank)
    expect(out.map(questionsIn)).toEqual([
      ['Which organelle controls the cell?', 'What does the Golgi do?'],
      ['Where is most ATP made?', 'What is ATP?'],
      ['What do ribosomes build?', 'Which organelle makes ATP?'],
    ])
    for (const pt of out) expect(pt.steps.filter((s) => s.question).length).toBeGreaterThanOrEqual(PART_QUESTIONS)
  })

  it('adds each question as its own step, shaped like a board question, with sequential step numbers', () => {
    const out = withBankQuestions(parts(OLD), [q('What does the **Golgi** do?')])
    const part = out[0]
    expect(part.steps.map((s) => s.step)).toEqual([0, 1, 2, 3])
    const added = part.steps[3]
    expect(added.part).toBe(0)
    expect(added.question).toEqual({
      kind: 'question',
      text: 'What does the **Golgi** do?',
      layout: 'none',
      items: ['One', 'Two', 'Three', 'Four'],
      answer: 2,
      explain: 'It is three.',
    })
    expect(added.items).toEqual([added.question])
    expect(added.say).toBe('One more quick check: What does the **Golgi** do?')
    // what she reads aloud has no Markdown in it
    expect(added.lines).toEqual(['One more quick check: What does the Golgi do?'])
  })

  it('asks before her closing words, and says "Quick check" when the part had none yet', () => {
    const out = withBankQuestions(parts(OLD), [q('First?'), q('Second?'), q('Third?')])
    const recap = out[2]
    expect(recap.steps.map((s) => s.say)).toEqual([
      'Let us stack up what to remember.',
      'Quick check: Second?',
      'One more quick check: Third?',
      'That is the lesson, darling.',
    ])
    expect(recap.steps.map((s) => s.step)).toEqual([0, 1, 2, 3])
  })

  it('skips questions already on the board (loosely compared), duplicates and ones that are not single-answer choice questions', () => {
    const bank = [
      q('which ORGANELLE controls the cell'), // on the board already
      q('Explain osmosis.', { type: 'short', choices: [], correct: [] }),
      q('Pick all that apply.', { type: 'multi', correct: [0, 1] }),
      q('Two right answers?', { correct: [0, 1] }),
      q('One choice only?', { choices: ['Yes'], correct: [0] }),
      q('Six choices?', { choices: ['A', 'B', 'C', 'D', 'E', 'F'], correct: [0] }),
      q('Answer out of range?', { correct: [7] }),
      q('An empty choice?', { choices: ['A', ''], correct: [0] }),
      q('   '),
      q('Good one?'),
      q('good one'), // same question again
    ]
    const out = withBankQuestions(parts(OLD), bank)
    const added = out.flatMap((pt) => pt.steps).filter((s) => s.say.includes('quick check') || s.say.startsWith('Quick check'))
    expect(added.map((s) => s.question!.text)).toEqual(['Good one?'])
  })

  it('uses every bank question at most once, spreading a small bank across the parts first', () => {
    const board: Board = {
      parts: [0, 1, 2].map((i) => ({ title: `P${i}`, steps: [{ say: `Part ${i}.`, board: [item('point', `p${i}`)] }] })),
    }
    const out = withBankQuestions(parts(board), [q('A?'), q('B?'), q('C?'), q('D?')])
    expect(out.map(questionsIn)).toEqual([['A?', 'D?'], ['B?'], ['C?']])
    const all = out.flatMap(questionsIn)
    expect(new Set(all).size).toBe(all.length)
  })

  it('turns true/false statements into a spoken question and keeps their choices', () => {
    const out = withBankQuestions(parts(OLD), [q('Ribosomes make proteins.', { type: 'truefalse', choices: ['True', 'False'], correct: [0] })])
    const st = out[0].steps[3]
    expect(st.say).toBe('One more quick check: Ribosomes make proteins. True or false?')
    expect(st.question).toMatchObject({ items: ['True', 'False'], answer: 0 })
  })

  it('returns new objects and leaves what it was given untouched', () => {
    const ps = parts(OLD)
    const before = JSON.stringify(ps)
    const out = withBankQuestions(ps, [q('New?'), q('Newer?')])
    expect(JSON.stringify(ps)).toBe(before)
    expect(out).not.toBe(ps)
    out.forEach((pt, i) => {
      expect(pt).not.toBe(ps[i])
      expect(pt.steps).not.toBe(ps[i].steps)
    })
  })

  it('changes nothing with an empty bank, and parts() only tops up when given a bank', () => {
    const ps = parts(OLD)
    expect(withBankQuestions(ps, [])).toEqual(ps)
    const bank = [q('Golgi?')]
    expect(parts(OLD, bank)).toEqual(withBankQuestions(ps, bank))
    expect(parts(OLD).flatMap(questionsIn)).toHaveLength(3)
  })
})
