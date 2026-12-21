import { describe, expect, it } from 'vitest'
import { answerRule, lengthNudge, toLastSentence } from '../ai'
import { parts } from '../board'
import type { Lesson, Unit } from '../db'
import { lastOpen, lessonProgress, lessonState, nextToStudy, resumeMode, summarised, tally } from '../progress'
import type { Board, BoardItem } from '../schemas'
import { boardDigest, FULL_MINUTES, lessonMinutes, lessonSource, lessonTrack, QUICK, shortBoard, UNIT, unitSource, unitTrack } from '../summary'

const item = (kind: BoardItem['kind'], text: string, extra: Partial<BoardItem> = {}): BoardItem => ({
  kind, text, layout: 'none', items: [], answer: -1, explain: '', ...extra,
})
const ask = (text: string) => item('question', text, { items: ['A', 'B', 'C'], answer: 1, explain: 'Because.' })
const step = (say: string, ...board: BoardItem[]) => ({ say, board })

/** What a model might send back for "a quick summary" when it doesn't listen: too many parts, steps and questions. */
const LONG: Board = {
  parts: [
    { title: 'One', steps: [step('a1', item('heading', 'H1')), step('a2'), step('a3', ask('Q1')), step('a4'), step('a5'), step('a6')] },
    { title: 'Two', steps: [step('b1'), step('b2', ask('Q2'), ask('Q2b')), step('b3'), step('b4')] },
    { title: 'Three', steps: [step('c1'), step('c2', ask('Q3')), step('c3'), step('c4'), step('That is the gist.')] },
    { title: 'Four', steps: [step('d1')] },
  ],
}
const count = (b: Board) => b.parts.reduce((n, p) => n + p.steps.length, 0)
const questions = (b: Board) => b.parts.flatMap((p) => p.steps.flatMap((s) => s.board.filter((x) => x.kind === 'question')))

const lesson = (id: string, extra: Partial<Lesson> = {}): Lesson => ({
  id, courseId: 'c', unitId: 'u', order: 0, title: `Lesson ${id}`, summary: `What ${id} is about`, content: '', keyTerms: [], generatedAt: null, completedAt: null, ...extra,
})
const SMALL: Board = { parts: [{ title: 'Gist', steps: [step('The key idea.', item('point', 'Key idea')), step('Remember it.')] }] }

describe('shortBoard', () => {
  it('keeps a lesson summary to its limits: parts, steps per part, steps in all and one check question', () => {
    const b = shortBoard(LONG, QUICK)
    expect(b.parts.length).toBeLessThanOrEqual(QUICK.parts)
    for (const p of b.parts) expect(p.steps.length).toBeLessThanOrEqual(QUICK.steps + 1)
    expect(count(b)).toBeLessThanOrEqual(QUICK.total + 1)
    expect(questions(b).length).toBeLessThanOrEqual(QUICK.questions)
    expect(parts(b).length).toBe(b.parts.length)
  })
  it('keeps her closing words at the very end', () => {
    const b = shortBoard(LONG, QUICK)
    const last = b.parts[b.parts.length - 1]
    expect(last.steps[last.steps.length - 1].say).toBe('That is the gist.')
  })
  it('never lets one step ask two questions', () => {
    const b = shortBoard(LONG, { ...UNIT, questions: 5 })
    for (const p of b.parts) for (const s of p.steps) expect(s.board.filter((x) => x.kind === 'question').length).toBeLessThanOrEqual(1)
    expect(questions(b).map((q) => q.text)).toEqual(['Q1', 'Q2', 'Q3'])
  })
  it('leaves a board that is already short as it is', () => {
    expect(shortBoard(SMALL, QUICK)).toEqual(SMALL)
  })
})

describe('what a summary is made from', () => {
  it('reads a board as text, without its check questions', () => {
    const d = boardDigest({ parts: [{ title: 'Cells', steps: [step('The nucleus holds DNA.', item('diagram', 'Map', { layout: 'tree', items: ['Cell > Nucleus', 'Cell > Ribosome'] }), ask('Which one?'))] }] })
    expect(d).toContain('## Cells')
    expect(d).toContain('The nucleus holds DNA.')
    expect(d).toContain('[diagram] Map (Cell > Nucleus; Cell > Ribosome)')
    expect(d).not.toContain('Which one?')
  })
  it('uses the board, else the notes, else nothing', () => {
    expect(lessonSource(lesson('a', { board: SMALL, content: 'notes' }))).toContain('Key idea')
    expect(lessonSource(lesson('a', { content: '# Notes' }))).toBe('# Notes')
    expect(lessonSource(lesson('a'))).toBe('')
  })
  it('shares the room between a unit’s lessons', () => {
    const long = 'x'.repeat(50000)
    const src = unitSource([lesson('a', { content: long }), lesson('b', { content: long })], 10000)
    expect(src).toContain('title="Lesson a"')
    expect(src).toContain('title="Lesson b"')
    expect(src.length).toBeLessThan(13000)
  })
})

describe('minutes and tracks', () => {
  it('guesses the usual length before a board exists', () => {
    expect(lessonMinutes(lesson('a'), 'full')).toBe(FULL_MINUTES)
    expect(lessonMinutes(lesson('a'), 'summary')).toBe(QUICK.minutes)
  })
  it('plays the full lesson or its summary, each with its own place, notes and done', () => {
    const l = lesson('a', { board: LONG, boardAt: { part: 1, step: 2 }, quick: SMALL, quickAt: null, quickDoneAt: 5, completedAt: null })
    const full = lessonTrack(l, 'full')!
    const quick = lessonTrack(l, 'summary')!
    expect(full.kind).toBe('full')
    expect(full.at).toEqual({ part: 1, step: 2 })
    expect(full.doneAt).toBeNull()
    expect(quick.kind).toBe('quick')
    expect(quick.board).toBe(SMALL)
    expect(quick.doneAt).toBe(5)
    expect(lessonTrack(lesson('b'), 'summary')).toBeNull()
  })
  it('a unit summary is its own track with every lesson’s key terms', () => {
    const u: Unit = { id: 'u', courseId: 'c', order: 0, title: 'Cells', summary: '', objectives: [], recap: SMALL }
    const t = unitTrack(u, [lesson('a', { keyTerms: [{ term: 'DNA', definition: 'd' }] }), lesson('b', { unitId: 'other' })])!
    expect(t.kind).toBe('unit')
    expect(t.keyTerms.map((k) => k.term)).toEqual(['DNA'])
  })
})

describe('progress with summaries', () => {
  it('a finished summary leaves the lesson in progress, not done, and says so', () => {
    const l = lesson('a', { quickDoneAt: 10 })
    expect(lessonState(l)).toBe('wip')
    expect(summarised(l)).toBe(true)
    expect(lessonProgress(l).label).toBe('Summary done')
    expect(lessonProgress(l).frac).toBeLessThan(0.5)
    expect(summarised(lesson('b', { quickDoneAt: 10, completedAt: 20 }))).toBe(false)
  })
  it('counts summed-up lessons', () => {
    const t = tally([lesson('a', { quickDoneAt: 1 }), lesson('b', { completedAt: 1 }), lesson('c')])
    expect(t).toMatchObject({ done: 1, wip: 1, new: 1, summarised: 1 })
  })
  it('a lesson whose summary you finished is not "unfinished" (unless you are partway through the full one)', () => {
    const a = lesson('a', { openedAt: 50, quickDoneAt: 60 })
    const b = lesson('b', { openedAt: 40 })
    expect(lastOpen([a, b])?.id).toBe('b')
    expect(lastOpen([{ ...a, boardAt: { part: 1, step: 0 } }, b])?.id).toBe('a')
  })
  it('Continue goes back into whichever one you were partway through', () => {
    expect(resumeMode(lesson('a', { boardAt: { part: 0, step: 1 } }), 'summary')).toBe('full')
    expect(resumeMode(lesson('a', { quickAt: { part: 0, step: 1 } }), 'full')).toBe('summary')
    expect(resumeMode(lesson('a'), 'summary')).toBe('summary')
  })
  it('studying by summaries, the next lesson is the first one not done and not summed up', () => {
    const ls = [lesson('a', { completedAt: 1 }), lesson('b', { quickDoneAt: 1 }), lesson('c')]
    expect(nextToStudy(ls, 'summary')?.id).toBe('c')
    expect(nextToStudy(ls, 'full')?.id).toBe('b')
  })
})

describe('short answers', () => {
  it('asks for a few sentences by default and less still on a call', () => {
    expect(answerRule('chat', 'short')).toMatch(/60-90 words/)
    expect(answerRule('chat', 'short')).toMatch(/go deeper/)
    expect(answerRule('call', 'short')).toMatch(/1-2 spoken sentences/)
    expect(answerRule('board', 'short')).toMatch(/2-3 spoken sentences/)
    expect(answerRule('chat', 'detailed')).not.toMatch(/60-90/)
  })
  it('reminds her on the newest message only when there is a limit', () => {
    expect(lengthNudge('chat', 'short')).toMatch(/60-90 words/)
    expect(lengthNudge('chat', 'detailed')).toBe('')
  })
  it('a reply cut off by the cap ends at its last whole sentence', () => {
    expect(toLastSentence('The nucleus holds DNA. It controls the cell. Ribosomes then take the')).toBe('The nucleus holds DNA. It controls the cell.')
    expect(toLastSentence('Mitochondria make **ATP**. They are the')).toBe('Mitochondria make **ATP**.')
    expect(toLastSentence('no full stop at all here')).toBe('no full stop at all here')
  })
})
