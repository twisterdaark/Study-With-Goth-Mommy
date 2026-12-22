import { describe, expect, it } from 'vitest'
import { AIError } from '../ai'
import type { BoardItem } from '../schemas'
import { addSolved, checkSolution, gist, lessonFor, unbox, MAX_SOLVED, type Solution, type SolvedProblem, SolveSchema, solveHref, solveTask, UnreadableError } from '../solve'
import { isLessonPath, isPlayer } from '../../pages/CourseLayout'

const item = (kind: BoardItem['kind'], text: string, extra: Partial<BoardItem> = {}): BoardItem => ({
  kind, text, layout: 'none', items: [], answer: -1, explain: '', ...extra,
})

const SOLVED: Solution = {
  readable: true,
  unclear: '',
  title: '  Ball thrown upward  ',
  problem: 'A ball is thrown up at $12\\,m/s$. How high does it go?',
  lessonTitle: 'Projectile motion',
  parts: [
    { title: 'The problem', steps: [{ say: 'A ball goes straight up. How high?', board: [item('heading', 'How high does it go?')] }] },
    { title: 'The plan', steps: [{ say: 'At the top it stops, so final speed is zero.', board: [item('formula', 'v^2 = u^2 - 2gh')] }] },
    { title: 'Answer and check', steps: [{ say: 'About seven point three metres.', board: [item('formula', '\\boxed{h \\approx 7.3\\,m}')] }] },
  ],
}

const entry = (id: string, at = 0): SolvedProblem => ({ id, title: id, at, board: { parts: [] }, problem: '' })

describe('solve a problem on the board', () => {
  it('the task has its own TASK line and the parts of a board solution', () => {
    const t = solveTask('PHYS 101', { photos: 0, text: 'A ball is thrown up at 12 m/s. How high?' }, ['Kinematics', 'Projectile motion'])
    expect(t.startsWith('TASK: Solve a problem on the board')).toBe(true)
    expect(t).toContain('<problem>\nA ball is thrown up at 12 m/s. How high?\n</problem>')
    for (const part of ['The problem', 'The plan', 'Working it out', 'Answer and check', 'Your turn']) expect(t).toContain(part)
    expect(t).toContain('\\boxed')
    expect(t).toContain('- Projectile motion')
  })

  it('with photos, the text is a note and the photos are named as the last images', () => {
    const t = solveTask('PHYS 101', { photos: 2, text: 'only 2b' }, [])
    expect(t).toContain('2 photos of the problem')
    expect(t).toContain('the last 2 images attached')
    expect(t).toContain('Their note about it: "only 2b"')
    expect(t).not.toContain('<problem>')
    expect(t).not.toContain('Lessons in the course')
  })

  it('keeps a long pasted problem to a sane size', () => {
    const t = solveTask('X', { photos: 0, text: 'a'.repeat(20000) }, [])
    expect(t.length).toBeLessThan(9000)
  })

  it('the reply schema is the board shape plus what she read', () => {
    expect(SolveSchema.safeParse(SOLVED).success).toBe(true)
    expect(SolveSchema.safeParse({ ...SOLVED, parts: [{ title: 'x', steps: [{ say: 'y', board: [{ kind: 'nope' }] }] }] }).success).toBe(false)
  })

  it('tidies a good solution, and its boxed answer becomes a highlighted Answer line', () => {
    const s = checkSolution(SOLVED)
    expect(s.title).toBe('Ball thrown upward')
    expect(s.parts).toHaveLength(3)
    expect(s.parts[2].steps[0].board[0]).toMatchObject({ kind: 'heading', text: 'Answer: $h \\approx 7.3\\,m$' })
    expect(s.parts[1].steps[0].board[0]).toMatchObject({ kind: 'formula', text: 'v^2 = u^2 - 2gh' })
  })

  it('takes \\boxed off and keeps what was in it, nested braces too', () => {
    expect(unbox('\\boxed{x = \\frac{1}{2}}')).toBe('x = \\frac{1}{2}')
    expect(unbox('a + \\boxed{b} + \\boxed{{c}}')).toBe('a + b + {c}')
    expect(unbox('\\boxed{broken')).toBe('\\boxed{broken')
    expect(unbox('no box')).toBe('no box')
  })

  it('an unreadable photo becomes her asking for a clearer one', () => {
    const bad: Solution = { ...SOLVED, readable: false, unclear: 'The numbers are too blurry. Can you get closer?', parts: [] }
    expect(() => checkSolution(bad)).toThrow(UnreadableError)
    try {
      checkSolution(bad)
    } catch (e) {
      expect((e as UnreadableError).said).toBe('The numbers are too blurry. Can you get closer?')
      expect(e).toBeInstanceOf(AIError)
    }
    // with no reason of her own she still asks for a clearer photo
    try {
      checkSolution({ ...bad, unclear: '  ' })
    } catch (e) {
      expect((e as UnreadableError).said).toMatch(/photo/)
    }
  })

  it('an empty board is an error, not a blank lesson', () => {
    expect(() => checkSolution({ ...SOLVED, parts: [] })).toThrow(/empty/)
    expect(() => checkSolution({ ...SOLVED, parts: [{ title: 'x', steps: [{ say: '  ', board: [] }] }] })).toThrow(/empty/)
  })

  it('matches the lesson it practises loosely by title', () => {
    const ls = [{ id: 'a', title: 'Kinematics' }, { id: 'b', title: 'Projectile Motion ' }]
    expect(lessonFor('projectile motion', ls)).toBe('b')
    expect(lessonFor('', ls)).toBeNull()
    expect(lessonFor('Optics', ls)).toBeNull()
  })

  it('keeps the newest solved problems first, capped, with no duplicates', () => {
    let list: SolvedProblem[] | undefined
    for (let i = 0; i < MAX_SOLVED + 5; i++) list = addSolved(list, entry(`p${i}`, i))
    expect(list).toHaveLength(MAX_SOLVED)
    expect(list![0].id).toBe(`p${MAX_SOLVED + 4}`)
    const again = addSolved(list, { ...entry('p20'), title: 'new' })
    expect(again).toHaveLength(MAX_SOLVED)
    expect(again[0]).toMatchObject({ id: 'p20', title: 'new' })
    expect(again.filter((x) => x.id === 'p20')).toHaveLength(1)
  })

  it('shows a problem with math as one plain line in the list', () => {
    expect(gist('A ball is thrown up at $12\\ \\text{m/s}$. Take $g = 9.8\\,\\mathrm{m/s^2}$.')).toBe('A ball is thrown up at 12 m/s. Take g = 9.8 m/s^2.')
    expect(gist('Find $\\frac{a}{b} \\cdot x$ when **x** = 2')).toBe('Find (a)/(b) × x when x = 2')
  })

  it('a solved problem plays full screen; the solve page itself does not', () => {
    expect(solveHref('c1')).toBe('/c/c1/solve')
    expect(solveHref('c1', 's1')).toBe('/c/c1/solve/s1')
    expect(isLessonPath('/c/c1/solve/s1')).toBe(true)
    expect(isPlayer('/c/c1/solve/s1', '')).toBe(true)
    expect(isLessonPath('/c/c1/solve')).toBe(false)
    expect(isLessonPath('/c/c1/unit/u1')).toBe(true)
    expect(isLessonPath('/c/c1/lesson/l1')).toBe(true)
  })
})
