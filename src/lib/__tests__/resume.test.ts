import { describe, expect, it } from 'vitest'
import type { AnswerRecord, Attempt, Lesson } from '../db'
import { ago, answeredCount, attemptStatus, latestUnfinished, resumeIndex, timeLeft, touchedAt, unfinishedAttempts } from '../resume'

const MIN = 60_000
const ans = (questionId: string, extra: Partial<AnswerRecord> = {}): AnswerRecord => ({ questionId, selected: [], text: '', score: null, feedback: '', ...extra })
const attempt = (id: string, extra: Partial<Attempt> = {}): Attempt => ({
  id, courseId: 'c', mode: 'practice', title: `Set ${id}`, questionIds: ['q0', 'q1', 'q2', 'q3'], answers: ['q0', 'q1', 'q2', 'q3'].map((q) => ans(q)),
  timeLimit: 0, startedAt: 1000, finishedAt: null, score: null, summary: '', ...extra,
})
const lesson = (id: string, extra: Partial<Lesson> = {}): Lesson => ({
  id, courseId: 'c', unitId: 'u', order: 0, title: `Lesson ${id}`, summary: '', content: '', keyTerms: [], generatedAt: null, completedAt: null, ...extra,
})

describe('resumeIndex', () => {
  it('reopens a practice set at the first question not checked yet', () => {
    const a = attempt('a', { answers: [ans('q0', { selected: [1], score: 1 }), ans('q1', { selected: [0], score: 0 }), ans('q2'), ans('q3')] })
    expect(resumeIndex(a)).toBe(2)
  })
  it('reopens an exam at the first unanswered question (nothing is marked until you hand it in)', () => {
    const a = attempt('a', { mode: 'exam', answers: [ans('q0', { selected: [1] }), ans('q1', { text: 'An answer' }), ans('q2', { text: '   ' }), ans('q3')] })
    expect(resumeIndex(a)).toBe(2)
  })
  it('stays on the question you were on when it is still open, else moves to the next open one, wrapping round', () => {
    const answers = [ans('q0'), ans('q1', { selected: [0] }), ans('q2', { selected: [2] }), ans('q3')]
    expect(resumeIndex(attempt('a', { mode: 'exam', answers, at: 3 }))).toBe(3)
    expect(resumeIndex(attempt('a', { mode: 'exam', answers, at: 1 }))).toBe(3)
    const wrap = [ans('q0'), ans('q1', { selected: [0] }), ans('q2', { selected: [2] }), ans('q3', { selected: [1] })]
    expect(resumeIndex(attempt('a', { mode: 'exam', answers: wrap, at: 2 }))).toBe(0)
  })
  it('goes back to where you were when everything is answered, and copes with odd values', () => {
    const all = ['q0', 'q1', 'q2', 'q3'].map((q) => ans(q, { selected: [0] }))
    expect(resumeIndex(attempt('a', { mode: 'exam', answers: all, at: 2 }))).toBe(2)
    expect(resumeIndex(attempt('a', { mode: 'exam', answers: all, at: 99 }))).toBe(3)
    expect(resumeIndex(attempt('a', { answers: [] }))).toBe(0)
  })
})

describe('unfinishedAttempts', () => {
  it('keeps only unfinished ones, newest touched first, by course and mode', () => {
    const list = [
      attempt('old', { startedAt: 100 }),
      attempt('done', { startedAt: 900, finishedAt: 950 }),
      attempt('touched', { startedAt: 50, touchedAt: 500 }),
      attempt('exam', { mode: 'exam', startedAt: 300 }),
      attempt('other', { courseId: 'd', startedAt: 800 }),
    ]
    expect(unfinishedAttempts(list).map((a) => a.id)).toEqual(['other', 'touched', 'exam', 'old'])
    expect(unfinishedAttempts(list, { courseId: 'c' }).map((a) => a.id)).toEqual(['touched', 'exam', 'old'])
    expect(unfinishedAttempts(list, { courseId: 'c', mode: 'practice' }).map((a) => a.id)).toEqual(['touched', 'old'])
  })
  it('falls back to the start time on rows saved before touchedAt existed', () => {
    expect(touchedAt(attempt('a', { startedAt: 7 }))).toBe(7)
    expect(touchedAt(attempt('a', { startedAt: 7, touchedAt: 9 }))).toBe(9)
  })
})

describe('latestUnfinished', () => {
  const lessons = [lesson('open', { openedAt: 400 }), lesson('done', { openedAt: 900, completedAt: 950 }), lesson('elsewhere', { courseId: 'd', openedAt: 700 })]
  it('offers the lesson when it was touched after any unfinished quiz', () => {
    const r = latestUnfinished(lessons, [attempt('a', { touchedAt: 300 })], 'c')
    expect(r).toMatchObject({ kind: 'lesson', at: 400 })
    expect(r?.kind === 'lesson' && r.lesson.id).toBe('open')
  })
  it('offers the quiz when you left it after the lesson', () => {
    const r = latestUnfinished(lessons, [attempt('a', { touchedAt: 600 }), attempt('b', { touchedAt: 500 })], 'c')
    expect(r?.kind === 'attempt' && r.attempt.id).toBe('a')
  })
  it('ignores finished quizzes and finished lessons, and looks across courses without a course', () => {
    expect(latestUnfinished(lessons, [attempt('a', { touchedAt: 999, finishedAt: 999 })], 'c')?.kind).toBe('lesson')
    const r = latestUnfinished(lessons, [attempt('a', { touchedAt: 600 })])
    expect(r?.kind === 'lesson' && r.lesson.id).toBe('elsewhere')
  })
  it('offers a quiz when no lesson is open, and nothing when there is neither', () => {
    expect(latestUnfinished([], [attempt('a')])?.kind).toBe('attempt')
    expect(latestUnfinished([lesson('new')], [])).toBeNull()
  })
})

describe('ago', () => {
  const now = 10_000 * MIN
  it('says how long ago in words', () => {
    expect(ago(now - 10_000, now)).toBe('just now')
    expect(ago(now - 50_000, now)).toBe('1 min ago')
    expect(ago(now - 12 * MIN, now)).toBe('12 min ago')
    expect(ago(now - 59.9 * MIN, now)).toBe('59 min ago')
    expect(ago(now - 60 * MIN, now)).toBe('1 hour ago')
    expect(ago(now - 5 * 60 * MIN, now)).toBe('5 hours ago')
    expect(ago(now - 30 * 60 * MIN, now)).toBe('yesterday')
    expect(ago(now - 3 * 24 * 60 * MIN, now)).toBe('3 days ago')
    expect(ago(now + MIN, now)).toBe('just now')
  })
})

describe('attemptStatus', () => {
  it('reads like "Quiz · 4 of 10 answered · 12 min ago"', () => {
    const answers = Array.from({ length: 10 }, (_, i) => ans(`q${i}`, i < 4 ? { selected: [0] } : {}))
    const now = 100 * MIN
    const st = attemptStatus(attempt('a', { answers, touchedAt: now - 12 * MIN }), now)
    expect(st.meta).toBe('Quiz · 4 of 10 answered · 12 min ago')
    expect(st.frac).toBeCloseTo(0.4)
    expect(st.expired).toBe(false)
    expect(answeredCount(attempt('a', { answers }))).toBe(4)
  })
  it('shows the time left on a timed exam, and when it ran out', () => {
    const start = 1_000_000
    const exam = attempt('e', { mode: 'exam', timeLimit: 60 * 60, startedAt: start })
    expect(timeLeft(exam, start + 22 * MIN)).toBe(38 * 60)
    expect(attemptStatus(exam, start + 22 * MIN).meta).toBe('Exam · 0 of 4 answered · 38 min left')
    expect(attemptStatus(exam, start + 61 * MIN)).toMatchObject({ expired: true, when: 'Time’s up' })
    expect(timeLeft(attempt('p'), start)).toBeNull()
  })
})
