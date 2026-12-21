import { describe, expect, it } from 'vitest'
import {
  bestLesson,
  inCourseOrder,
  lessonForQuestion,
  lessonPool,
  lessonsToRevisit,
  pickQuiz,
  planQuiz,
  quizOrigin,
  quizTitle,
  QUIZ_MIN,
  QUIZ_SIZE,
  unitPool,
  words,
} from '../crosslink'
import type { Lesson, Question, Unit } from '../db'
import type { QuestionStats } from '../grading'

const unit = (id: string, order: number, title = `Unit ${id}`): Unit => ({ id, courseId: 'c', order, title, summary: '', objectives: [] })
const lesson = (id: string, unitId: string, order: number, title: string, extra: Partial<Lesson> = {}): Lesson => ({
  id, courseId: 'c', unitId, order, title, summary: '', content: '', keyTerms: [], generatedAt: null, completedAt: null, ...extra,
})
const question = (id: string, extra: Partial<Question> = {}): Question => ({
  id, courseId: 'c', unitId: null, lessonId: null, type: 'mcq', difficulty: 'easy', prompt: 'What?', choices: ['a', 'b'], correct: [0],
  explanation: '', modelAnswer: '', rubric: [], source: 'bank', starred: false, createdAt: 0, ...extra,
})

const units = [unit('U2', 1, 'Energy'), unit('U1', 0, 'Cell structure')]
const lessons = [
  lesson('L3', 'U2', 0, 'Mitochondria and ATP', { summary: 'How respiration makes ATP', keyTerms: [{ term: 'ATP synthase', definition: 'The enzyme that makes ATP' }] }),
  lesson('L1', 'U1', 0, 'Organelles', { summary: 'The nucleus, ribosomes and the Golgi apparatus', content: 'The nucleus stores DNA. Ribosomes build proteins.' }),
  lesson('L2', 'U1', 1, 'Membranes', { summary: 'Lipid bilayers and transport across membranes', keyTerms: [{ term: 'Diffusion', definition: 'Movement down a gradient' }] }),
  lesson('L4', 'U2', 1, 'Photosynthesis', { summary: 'Chloroplasts capture light energy' }),
]

describe('words', () => {
  it('keeps meaningful words, stemmed, without stop words or short ones', () => {
    expect([...words('Which of the following transports molecules across the Membranes?')].sort()).toEqual(['across', 'membran', 'molecul', 'transport'])
    // singular and plural meet
    expect([...words('membrane molecule transported')]).toEqual([...words('membranes molecules transport')])
  })
})

describe('inCourseOrder', () => {
  it('orders lessons by unit order, then lesson order', () => {
    expect(inCourseOrder(units, lessons).map((l) => l.id)).toEqual(['L1', 'L2', 'L3', 'L4'])
  })
})

describe('lessonForQuestion', () => {
  it('uses the question’s own lesson link first', () => {
    const q = question('q', { lessonId: 'L2', unitId: 'U1', prompt: 'What does the nucleus store?' })
    expect(lessonForQuestion(q, units, lessons)).toEqual({ lesson: lessons[2], how: 'lesson' })
  })
  it('picks the best-matching lesson of the question’s unit when it has no lesson link', () => {
    const q = question('q', { unitId: 'U1', prompt: 'Which process moves molecules across a membrane down a gradient?', choices: ['Diffusion', 'Translation'] })
    const r = lessonForQuestion(q, units, lessons)
    expect(r?.lesson.id).toBe('L2')
    expect(r?.how).toBe('unit')
  })
  it('falls back to the unit’s first lesson when nothing matches', () => {
    const q = question('q', { unitId: 'U2', prompt: 'Zzz qqq?' })
    expect(lessonForQuestion(q, units, lessons)).toEqual({ lesson: lessons[0], how: 'unit' })
  })
  it('follows a lesson link that is gone back to its unit', () => {
    const q = question('q', { lessonId: 'gone', unitId: 'U2', prompt: 'Where do chloroplasts capture light energy?' })
    expect(lessonForQuestion(q, units, lessons)?.lesson.id).toBe('L4')
  })
  it('matches across the course only when the match is clear, and gives up otherwise', () => {
    const clear = question('q', { prompt: 'What does ATP synthase make during respiration?', choices: ['ATP', 'DNA'] })
    expect(lessonForQuestion(clear, units, lessons)).toEqual({ lesson: lessons[0], how: 'match' })
    expect(lessonForQuestion(question('q', { prompt: 'Name a famous painter.' }), units, lessons)).toBeNull()
    expect(lessonForQuestion(question('q', { unitId: 'U9' }), units, [])).toBeNull()
  })
  it('lets the earlier lesson win a tie', () => {
    const a = lesson('A', 'U1', 0, 'Cells')
    const b = lesson('B', 'U1', 1, 'Cells')
    expect(bestLesson(question('q', { prompt: 'What are cells?' }), [a, b])?.id).toBe('A')
  })
})

describe('quiz pools', () => {
  const qs = [
    question('own1', { lessonId: 'L2', unitId: 'U1' }),
    question('own2', { lessonId: 'L2', unitId: 'U1', type: 'essay' }),
    question('unit-match', { unitId: 'U1', prompt: 'What is diffusion across a membrane?' }),
    question('unit-other', { unitId: 'U1', prompt: 'What do ribosomes build?', choices: ['Proteins', 'Lipids'] }),
    question('other-unit', { lessonId: 'L3', unitId: 'U2' }),
  ]
  it('a lesson’s pool: its own questions first, then unit questions that map to it, never essays', () => {
    expect(lessonPool(lessons[2], units, lessons, qs).map((q) => q.id)).toEqual(['own1', 'unit-match'])
    expect(lessonPool(lessons[1], units, lessons, qs).map((q) => q.id)).toEqual(['unit-other'])
  })
  it('a unit’s pool: questions by their unit or their lesson’s unit, never essays', () => {
    const extra = question('lesson-only', { lessonId: 'L1' })
    expect(unitPool(units[1], lessons, [...qs, extra]).map((q) => q.id)).toEqual(['own1', 'unit-match', 'unit-other', 'lesson-only'])
  })
})

describe('pickQuiz and planQuiz', () => {
  const pool = ['a', 'b', 'c', 'd'].map((id) => question(id, { lessonId: 'L1', unitId: 'U1' }))
  const stats = new Map<string, QuestionStats>([
    ['a', { seen: 1, avg: 1, last: 1 }],
    ['b', { seen: 1, avg: 0, last: 0 }],
  ])
  it('puts unseen questions first, then the weakest', () => {
    const picked = pickQuiz(pool, stats, 3, () => 0.5).map((q) => q.id)
    expect(picked.slice(0, 2).sort()).toEqual(['c', 'd'])
    expect(picked[2]).toBe('b')
  })
  it('uses the bank when it has enough, and asks for new questions when it is thin', () => {
    const enough = planQuiz({ kind: 'lesson', lesson: lessons[1] }, units, lessons, pool, stats)
    expect(enough.write).toBe(0)
    expect(enough.picked).toHaveLength(4)
    const thin = planQuiz({ kind: 'lesson', lesson: lessons[1] }, units, lessons, pool.slice(0, QUIZ_MIN - 1), stats)
    expect(thin.write).toBe(QUIZ_SIZE.lesson - (QUIZ_MIN - 1))
    const empty = planQuiz({ kind: 'unit', unit: units[0] }, units, lessons, [], stats)
    expect(empty).toEqual({ picked: [], write: QUIZ_SIZE.unit, size: QUIZ_SIZE.unit })
  })
})

describe('titles, origins and lessons to revisit', () => {
  it('names quizzes after their lesson or numbered unit', () => {
    expect(quizTitle({ kind: 'lesson', lesson: lessons[1] }, units)).toBe('Quiz: Organelles')
    expect(quizTitle({ kind: 'unit', unit: units[0] }, units)).toBe('Quiz: Unit 2 · Energy')
  })
  it('finds where a quiz came from, if it still exists', () => {
    expect(quizOrigin({ from: { kind: 'lesson', id: 'L2' } }, units, lessons)).toEqual({ lesson: lessons[2] })
    expect(quizOrigin({ from: { kind: 'unit', id: 'U1' } }, units, lessons)).toEqual({ unit: units[1] })
    expect(quizOrigin({ from: { kind: 'lesson', id: 'gone' } }, units, lessons)).toBeNull()
    expect(quizOrigin({}, units, lessons)).toBeNull()
  })
  it('lists the lessons behind missed questions, most missed first, then in course order', () => {
    const missed = [
      question('1', { lessonId: 'L3' }),
      question('2', { lessonId: 'L2' }),
      question('3', { lessonId: 'L3' }),
      question('4', { lessonId: 'L1' }),
      question('5', { prompt: 'Name a famous painter.' }),
    ]
    expect(lessonsToRevisit(missed, units, lessons).map((x) => [x.lesson.id, x.n])).toEqual([
      ['L3', 2],
      ['L1', 1],
      ['L2', 1],
    ])
  })
})
