import { beforeEach, describe, expect, it } from 'vitest'
import { createAttempt, saveProgress } from '../attempts'
import { db } from '../db'

describe('saveProgress', () => {
  beforeEach(async () => {
    await db.attempts.clear()
  })

  it('saves answers, the question you were on and flags as you go, and marks the attempt touched', async () => {
    const id = await createAttempt('c', 'exam', 'Exam', ['q0', 'q1', 'q2'], 600)
    const before = (await db.attempts.get(id))!
    expect(before.at).toBe(0)
    const answers = before.answers.map((a, i) => (i === 1 ? { ...a, selected: [2] } : a))
    await new Promise((r) => setTimeout(r, 5))
    await saveProgress(id, { answers, at: 2, flags: [1] })
    const after = (await db.attempts.get(id))!
    expect(after.answers[1].selected).toEqual([2])
    expect(after.at).toBe(2)
    expect(after.flags).toEqual([1])
    expect(after.touchedAt!).toBeGreaterThan(before.touchedAt!)
  })

  it('never wipes a grade already written by an older copy of the answers', async () => {
    const id = await createAttempt('c', 'practice', 'Practice', ['q0', 'q1'])
    const stale = (await db.attempts.get(id))!.answers.map((a) => ({ ...a, selected: [0] }))
    await db.attempts.update(id, { answers: stale.map((a, i) => (i === 0 ? { ...a, score: 1, feedback: 'Right' } : a)) })
    await saveProgress(id, { answers: stale })
    const row = (await db.attempts.get(id))!
    expect(row.answers[0]).toMatchObject({ score: 1, feedback: 'Right' })
    expect(row.answers[1].selected).toEqual([0])
  })

  it('leaves a finished attempt alone', async () => {
    const id = await createAttempt('c', 'practice', 'Practice', ['q0'])
    await db.attempts.update(id, { finishedAt: 5, score: 1, answers: [{ questionId: 'q0', selected: [1], text: '', score: 1, feedback: '' }] })
    await saveProgress(id, { answers: [{ questionId: 'q0', selected: [], text: '', score: null, feedback: '' }], at: 3 })
    const row = (await db.attempts.get(id))!
    expect(row.answers[0].selected).toEqual([1])
    expect(row.at).toBe(0)
  })
})
