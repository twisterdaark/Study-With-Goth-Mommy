import { describe, expect, it } from 'vitest'
import type { Attempt, Course, Lesson, Question, Unit } from '../db'
import { courseStats, type HomeData, isNotes, provisionalName, recommend, upNext } from '../home'

const course = (id: string, updatedAt: number): Course => ({ id, name: `Course ${id}`, description: '', overview: '', createdAt: 0, updatedAt })
const unit = (id: string, courseId: string, order: number): Unit => ({ id, courseId, order, title: `Unit ${id}`, summary: '', objectives: [] })
const lesson = (id: string, courseId: string, unitId: string, order: number, extra: Partial<Lesson> = {}): Lesson => ({
  id, courseId, unitId, order, title: `Lesson ${id}`, summary: '', content: '', keyTerms: [], generatedAt: null, completedAt: null, ...extra,
})
const question = (id: string, courseId: string, unitId: string): Question => ({
  id, courseId, unitId, lessonId: null, type: 'mcq', difficulty: 'easy', prompt: 'Q', choices: ['a', 'b'], correct: [0],
  explanation: '', modelAnswer: '', rubric: [], source: 'bank', starred: false, createdAt: 0,
})

function data(): HomeData {
  return {
    courses: [course('old', 1), course('new', 5)],
    units: [unit('n2', 'new', 1), unit('n1', 'new', 0), unit('o1', 'old', 0)],
    lessons: [
      lesson('n1b', 'new', 'n1', 1),
      lesson('n1a', 'new', 'n1', 0, { completedAt: 3 }),
      lesson('n2a', 'new', 'n2', 0),
      lesson('o1a', 'old', 'o1', 0),
    ],
    questions: [],
    attempts: [],
  }
}

describe('upNext', () => {
  it('takes the newest course first, then unit and lesson order, skipping finished lessons', () => {
    const n = upNext(data())!
    expect(n.course.id).toBe('new')
    expect(n.lesson.id).toBe('n1b')
    expect(n.unitIndex).toBe(0)
  })
  it('moves on to the next course when one is finished', () => {
    const d = data()
    d.lessons = d.lessons.map((l) => (l.courseId === 'new' ? { ...l, completedAt: 9 } : l))
    expect(upNext(d)!.lesson.id).toBe('o1a')
  })
  it('is null with no lessons left', () => {
    expect(upNext({ ...data(), lessons: [] })).toBeNull()
  })
})

describe('courseStats', () => {
  it('counts lessons, finished lessons, questions and units per course', () => {
    const d = { ...data(), questions: [question('q1', 'new', 'n1')] }
    expect(courseStats(d).new).toEqual({ lessons: 3, done: 1, questions: 1, units: 2 })
    expect(courseStats(d).old).toEqual({ lessons: 1, done: 0, questions: 0, units: 1 })
  })
})

describe('recommend', () => {
  it('suggests the weakest unit, another course to continue and a course with no outline', () => {
    const d = data()
    d.courses.push(course('bare', 0))
    d.questions = ['a', 'b', 'c', 'd'].map((x) => question(x, 'new', 'n2'))
    const attempt: Attempt = {
      id: 't', courseId: 'new', mode: 'practice', title: '', questionIds: [], timeLimit: 0, startedAt: 1, finishedAt: 2, score: 0.25, summary: '',
      answers: ['a', 'b', 'c', 'd'].map((x, i) => ({ questionId: x, selected: [], text: '', score: i === 0 ? 1 : 0, feedback: '' })),
    }
    d.attempts = [attempt]
    const r = recommend(d)
    expect(r.map((x) => x.kind)).toEqual(['practise', 'setup', 'continue'])
    expect(r[0].title).toBe('Practise Unit n2')
    expect(r[0].why).toContain('25%')
    expect(r[2].to).toBe('/c/old/lesson/o1a')
  })
  it('suggests flashcards and a question bank once lessons are studied', () => {
    const d = data()
    d.lessons[1] = { ...d.lessons[1], keyTerms: [1, 2, 3, 4].map((i) => ({ term: `t${i}`, definition: 'd' })) }
    const kinds = recommend(d).map((x) => x.kind)
    expect(kinds).toContain('cards')
    expect(kinds).toContain('bank')
  })
  it('is empty with no courses', () => {
    expect(recommend({ courses: [], units: [], lessons: [], questions: [], attempts: [] })).toEqual([])
  })
})

describe('naming and notes', () => {
  it('treats long or multi-line text as notes', () => {
    expect(isNotes('Bode plots for my controls exam on Friday')).toBe(false)
    expect(isNotes('Week 1\nThe nucleus stores DNA')).toBe(true)
    expect(isNotes('x'.repeat(300))).toBe(true)
  })
  it('names a course from the topic, the first line of notes, or the first file', () => {
    expect(provisionalName('bode plots for my controls exam', [])).toBe('Bode plots for my controls exam')
    expect(provisionalName('# Week 3: Enzymes\nnotes…', [])).toBe('Week 3: Enzymes')
    expect(provisionalName('', [{ name: 'lecture-04 slides.pptx' }])).toBe('Lecture-04 slides')
    expect(provisionalName('word '.repeat(30), []).length).toBeLessThanOrEqual(61)
  })
})
