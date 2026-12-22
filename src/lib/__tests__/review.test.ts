import { beforeEach, describe, expect, it } from 'vitest'
import { db, type Lesson, type Question } from '../db'
import { dueCounts, dueItems, hasReviews, mistakesOf, rateCard, rateQuestion, recordAnswers } from '../review'
import { addDays, schedule, STEP_MS } from '../srs'

const NOW = new Date(2026, 11, 22, 14, 0).getTime()

const q = (id: string, extra: Partial<Question> = {}): Question => ({
  id,
  courseId: 'c1',
  unitId: null,
  lessonId: null,
  type: 'mcq',
  difficulty: 'easy',
  prompt: `Q ${id}`,
  choices: ['a', 'b'],
  correct: [0],
  explanation: '',
  modelAnswer: '',
  rubric: [],
  source: 'bank',
  starred: false,
  createdAt: NOW - DAY_MS,
  ...extra,
})
const DAY_MS = 86_400_000
const lesson = (id: string, extra: Partial<Lesson> = {}): Lesson => ({
  id,
  courseId: 'c1',
  unitId: 'u1',
  order: 0,
  title: `Lesson ${id}`,
  summary: '',
  content: '',
  keyTerms: [
    { term: 'Pole', definition: 'A root of the denominator' },
    { term: 'Zero', definition: 'A root of the numerator' },
  ],
  generatedAt: NOW,
  completedAt: null,
  ...extra,
})

describe('dueItems', () => {
  it('mixes due cards and due questions, quickest first, and leaves out what is not due', () => {
    const data = {
      questions: [
        q('essay', { type: 'essay', srs: schedule(undefined, 'again', NOW - DAY_MS) }),
        q('mcq', { srs: schedule(undefined, 'again', NOW - DAY_MS) }),
        q('tf', { type: 'truefalse', srs: schedule(undefined, 'again', NOW) }),
        q('later', { srs: schedule(undefined, 'easy', NOW) }),
        q('never'),
        q('starred', { starred: true, type: 'short' }),
        q('other', { courseId: 'c2', srs: schedule(undefined, 'again', NOW) }),
      ],
      lessons: [lesson('l1', { cardSrs: { Pole: schedule(undefined, 'again', NOW), Zero: schedule(undefined, 'good', NOW) } })],
    }
    const all = dueItems(data, NOW)
    expect(all.map((x) => x.key)).toEqual(['c:l1:Pole', 'q:tf', 'q:mcq', 'q:other', 'q:starred', 'q:essay'])
    expect(dueItems(data, NOW, { courseId: 'c2' }).map((x) => x.key)).toEqual(['q:other'])
    const counts = dueCounts(data, NOW)
    expect(counts.total).toBe(6)
    expect(counts.byCourse.get('c1')).toBe(5)
    // "Review your mistakes": exactly those questions, due or not, no cards
    expect(dueItems(data, NOW, { questionIds: ['later', 'never'] }).map((x) => x.key)).toEqual(['q:later', 'q:never'])
  })
})

describe('mistakes and the empty queue', () => {
  it('lists what an attempt got wrong or only partly right', () => {
    const qs = new Map([
      ['a', { type: 'mcq' as const }],
      ['b', { type: 'multi' as const }],
      ['c', { type: 'essay' as const }],
      ['d', { type: 'essay' as const }],
    ])
    const answers = [
      { questionId: 'a', score: 1 },
      { questionId: 'b', score: 0.5 },
      { questionId: 'c', score: 0.95 },
      { questionId: 'd', score: 0.4 },
      { questionId: 'gone', score: 0 },
      { questionId: 'a', score: null },
    ].map((x) => ({ ...x, selected: [], text: '', feedback: '' }))
    expect(mistakesOf({ answers }, qs)).toEqual(['b', 'd'])
  })

  it('knows whether anything has joined the queue', () => {
    expect(hasReviews({ questions: [q('a')], lessons: [lesson('l')] })).toBe(false)
    expect(hasReviews({ questions: [q('a', { starred: true })], lessons: [] })).toBe(true)
    expect(hasReviews({ questions: [], lessons: [lesson('l', { cardSrs: { Pole: schedule(undefined, 'good', NOW) } })] }, 'c1')).toBe(true)
    expect(hasReviews({ questions: [], lessons: [lesson('l', { cardSrs: { Pole: schedule(undefined, 'good', NOW) } })] }, 'c2')).toBe(false)
  })
})

describe('writing review state', () => {
  beforeEach(async () => {
    await db.questions.clear()
    await db.lessons.clear()
    await db.courses.clear()
  })

  it('wrong answers from an attempt join the queue; right ones to new questions do not', async () => {
    await db.questions.bulkAdd([q('a'), q('b'), q('c', { type: 'short' })])
    await recordAnswers({ id: 'c1' }, [
      { questionId: 'a', score: 0 },
      { questionId: 'b', score: 1 },
      { questionId: 'c', score: 0.75 },
      { questionId: 'gone', score: 0 },
    ], NOW)
    expect((await db.questions.get('a'))!.srs!.due).toBe(NOW + STEP_MS)
    expect((await db.questions.get('b'))!.srs).toBeUndefined()
    expect((await db.questions.get('c'))!.srs!.due).toBe(addDays(NOW, 1))
  })

  it('caps by the course exam date', async () => {
    const friday = new Date(2026, 11, 25, 9).getTime()
    await db.courses.add({ id: 'c1', name: 'C', description: '', overview: '', createdAt: NOW, updatedAt: NOW, ...({ exam: { at: friday } } as object) })
    await db.questions.add(q('a', { srs: { due: NOW, ivl: 6, ease: 2.5, reps: 2, lapses: 0, last: NOW - 6 * DAY_MS } }))
    const next = await rateQuestion('a', 'good', NOW)
    expect(next!.due).toBe(addDays(friday, -1))
  })

  it('rates flashcards by term on the lesson row', async () => {
    await db.lessons.add(lesson('l1'))
    await rateCard('l1', 'Pole', 'good', NOW)
    await rateCard('l1', 'Zero', 'again', NOW)
    const l = (await db.lessons.get('l1'))!
    expect(l.cardSrs!.Pole.due).toBe(addDays(NOW, 1))
    expect(l.cardSrs!.Zero.due).toBe(NOW + STEP_MS)
  })
})
