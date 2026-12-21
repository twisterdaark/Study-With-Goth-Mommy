import { beforeEach, describe, expect, it } from 'vitest'
import { line } from '../lines'
import {
  applyEvent,
  bandOf,
  dailyBonus,
  EMPTY,
  type EventData,
  type EventKind,
  getRewards,
  HEARTS,
  isUnlocked,
  isWorn,
  LEVELS,
  levelFor,
  looseText,
  progressIn,
  resetRewards,
  rewardEvent,
  type RewardState,
  setWorn,
  streakBonus,
  unlockedBoards,
  UNLOCKS,
  wornAccessories,
} from '../rewards'

const DAY = 86_400_000
const T0 = new Date(2026, 11, 21, 12, 0, 0).getTime()
/** Runs events one after another from a state, all on the same day unless `now` is given. */
function run(s: RewardState, steps: [EventKind, unknown, number?][], rng = () => 0.9) {
  const outs = []
  for (const [kind, data, now] of steps) {
    const r = applyEvent(s, kind, data as EventData[typeof kind], { now: now ?? T0, rng })
    s = r.state
    outs.push(r.outcome)
  }
  return { s, outs }
}
const right = (questionId?: string): [EventKind, unknown] => ['answer', { right: true, source: 'practice', questionId }]
const wrong = (terms?: { term: string; definition: string }[]): [EventKind, unknown] => ['answer', { right: false, source: 'practice', terms }]
/** A state that already studied today (so the daily bonus doesn't muddle the sums). */
const today = (p: Partial<RewardState> = {}): RewardState => ({ ...EMPTY, lastDay: '2026-12-21', days: 1, ...p })

describe('levels', () => {
  it('climbs through the named levels at the thresholds', () => {
    expect(levelFor(0).name).toBe('Stranger')
    expect(levelFor(19).n).toBe(1)
    expect(levelFor(20).name).toBe('New student')
    expect(levelFor(130).name).toBe('Teacher’s pet')
    expect(levelFor(99999).name).toBe('One and only')
    expect(LEVELS.every((l, i) => i === 0 || l.at > LEVELS[i - 1].at)).toBe(true)
  })
  it('knows how far into a level you are', () => {
    const p = progressIn(40)
    expect(p.level.n).toBe(2)
    expect(p.next?.n).toBe(3)
    expect(p.into).toBe(20)
    expect(p.span).toBe(40)
    expect(p.frac).toBeCloseTo(0.5)
    expect(p.toNext).toBe(20)
    expect(progressIn(5000).frac).toBe(1)
  })
  it('unlocks two clothed things at every level from 2 up', () => {
    for (const l of LEVELS.slice(1)) expect(UNLOCKS.filter((u) => u.level === l.n)).toHaveLength(2)
    expect(UNLOCKS.filter((u) => u.kind === 'accessory').map((u) => u.id).sort()).toEqual(['beret', 'cat-ears-headband', 'choker', 'glasses', 'hair-ribbon'])
  })
})

describe('answers and streaks', () => {
  it('pays for right answers and adds streak bonuses at 3, 5 and 10', () => {
    expect([1, 2, 3, 4, 5, 9, 10, 15, 20, 21].map(streakBonus)).toEqual([0, 0, 1, 0, 3, 0, 5, 6, 6, 0])
    const { s, outs } = run(today(), Array.from({ length: 5 }, () => right()))
    expect(s.hearts).toBe(5 * HEARTS.right + 1 + 3)
    expect(s.streak).toBe(5)
    expect(outs[2].milestone).toBe(3)
    expect(outs[3].milestone).toBeUndefined()
    expect(outs[4].milestone).toBe(5)
  })
  it('a wrong answer ends the streak but keeps the best', () => {
    const { s } = run(today(), [right(), right(), right(), wrong(), right()])
    expect(s.streak).toBe(1)
    expect(s.bestStreak).toBe(3)
  })
  it('flashcards pay a little and never count as wrong in a row', () => {
    const { s } = run(today(), [
      ['answer', { right: true, source: 'card' }],
      ['answer', { right: false, source: 'card' }],
      ['answer', { right: false, source: 'card' }],
      ['answer', { right: false, source: 'card' }],
    ])
    expect(s.hearts).toBe(HEARTS.card)
    expect(s.penance).toBeNull()
  })
})

describe('study days', () => {
  it('gives a daily bonus once a day and counts days in a row', () => {
    const { s, outs } = run({ ...EMPTY }, [right(), right(), [...right(), T0 + DAY], [...right(), T0 + 2 * DAY]])
    expect(outs[0].daily).toEqual({ days: 1, bonus: dailyBonus(1) })
    expect(outs[1].daily).toBeUndefined()
    expect(outs[2].daily?.days).toBe(2)
    expect(outs[3].daily?.days).toBe(3)
    expect(s.days).toBe(3)
    expect(s.bestDays).toBe(3)
  })
  it('starts the count again after a missed day', () => {
    const { s } = run({ ...EMPTY }, [right(), [...right(), T0 + DAY], [...right(), T0 + 3 * DAY]])
    expect(s.days).toBe(1)
    expect(s.bestDays).toBe(2)
  })
  it('caps the daily bonus at 10', () => {
    expect(dailyBonus(1)).toBe(3)
    expect(dailyBonus(30)).toBe(10)
  })
})

describe('results', () => {
  const attempt = (id: string, score: number, extra: Partial<EventData['attempt']> = {}): [EventKind, unknown] => [
    'attempt',
    { id, mode: 'practice', score, courseId: 'c', total: 10, right: [], missed: [], finishedAt: T0, ...extra },
  ]
  it('bands the score', () => {
    expect([0.95, 0.9, 0.75, 0.5, 0.49].map(bandOf)).toEqual(['90', '90', '70', '50', '0'])
  })
  it('pays by band, more for a perfect score, plus a heart per right exam answer', () => {
    const r = run(today(), [attempt('a', 0.92), attempt('b', 1), attempt('c', 0.8, { mode: 'exam', right: ['1', '2', '3', '4', '5', '6', '7', '8'] })])
    expect(r.outs[0].gained).toBe(HEARTS.band['90'])
    expect(r.outs[1].gained).toBe(HEARTS.perfect)
    expect(r.outs[1].perfect).toBe(true)
    expect(r.outs[2].gained).toBe(HEARTS.band['70'] + 8 * HEARTS.examRight)
  })
  it('a missed exam answer ends your answer streak', () => {
    const r = run(today(), [right(), right(), attempt('e', 0.8, { mode: 'exam', right: ['1'], missed: ['2'] })])
    expect(r.s.streak).toBe(0)
    expect(r.s.bestStreak).toBe(2)
  })
  it('never pays twice for the same attempt, nor for old ones', () => {
    const r = run(today(), [attempt('a', 0.95), attempt('a', 0.95), attempt('old', 0.95, { finishedAt: T0 - 2 * 3_600_000 })])
    expect(r.outs[1].dup).toBe(true)
    expect(r.outs[2].dup).toBe(true)
    expect(r.s.hearts).toBe(HEARTS.band['90'])
  })
  it('pays for a lesson once', () => {
    const r = run(today(), [['lesson', { id: 'l1' }], ['lesson', { id: 'l1' }], ['deck', { n: 12 }]])
    expect(r.s.hearts).toBe(HEARTS.lesson + HEARTS.deck)
  })
})

describe('penances', () => {
  it('three wrong in a row gives a 3-in-a-row penance, and holds back a few hearts (never a whole level)', () => {
    const { s, outs } = run(today({ hearts: 24 }), [wrong(), wrong(), wrong()])
    expect(outs[2].penanceStarted?.kind).toBe('streak')
    // 24 hearts is 4 into level 2: only those 4 can be held
    expect(s.penance?.held).toBe(4)
    expect(s.hearts).toBe(20)
    expect(levelFor(s.hearts).n).toBe(2)
    expect(outs[2].gained).toBe(-4)
  })
  it('holds back at most 5', () => {
    const { s } = run(today({ hearts: 100 }), [wrong(), wrong(), wrong()])
    expect(s.penance?.held).toBe(HEARTS.hold)
  })
  it('sometimes asks you to write a key term out instead', () => {
    const terms = [{ term: 'Mitochondria', definition: 'Makes ATP' }]
    const { s } = run(today(), [wrong(terms), wrong(terms), wrong(terms)], () => 0.1)
    expect(s.penance?.kind).toBe('write')
    expect(s.penance?.term).toBe('Mitochondria')
  })
  it('3 right in a row wins her back: held hearts return, plus a bonus', () => {
    const start = run(today({ hearts: 100 }), [wrong(), wrong(), wrong()]).s
    expect(start.hearts).toBe(95)
    const { s, outs } = run(start, [right(), wrong(), right(), right(), right()])
    expect(outs[0].penanceStep?.progress).toBe(1)
    expect(outs[1].penanceReset).toBe(true)
    expect(outs[4].penanceDone?.kind).toBe('streak')
    expect(s.penance).toBeNull()
    expect(s.forgiven).toBe(1)
    // 4 right answers, the 3-streak bonus, the 5 held back and the forgiveness bonus
    expect(s.hearts).toBe(95 + 4 * HEARTS.right + 1 + 5 + HEARTS.forgiven)
  })
  it('a bad result means redoing the missed questions; each one fixed counts', () => {
    const bad: [EventKind, unknown] = ['attempt', { id: 'x', mode: 'exam', score: 0.3, courseId: 'c', total: 10, right: ['q1'], missed: ['q2', 'q3', 'q4'], finishedAt: T0 }]
    const a = run(today({ hearts: 60 }), [bad])
    expect(a.outs[0].penanceStarted?.kind).toBe('redo')
    expect(a.s.penance?.questionIds).toEqual(['q2', 'q3', 'q4'])
    expect(a.s.penance?.goal).toBe(3)
    const b = run(a.s, [right('q2'), right('q9'), right('q2'), ['attempt', { id: 'redo', mode: 'practice', score: 0.66, courseId: 'c', total: 3, right: ['q3', 'q4'], missed: ['q2'], finishedAt: T0 }]])
    expect(b.outs[0].penanceStep?.progress).toBe(1)
    expect(b.outs[1].penanceStep).toBeUndefined()
    expect(b.outs[2].penanceStep).toBeUndefined()
    expect(b.outs[3].penanceDone?.kind).toBe('redo')
    expect(b.s.penance).toBeNull()
  })
  it('doesn’t stack penances: a second bad thing just nags', () => {
    const { s, outs } = run(today(), [wrong(), wrong(), wrong(), wrong(), wrong(), wrong()])
    expect(outs[2].penanceStarted).toBeDefined()
    expect(outs[5].penanceNag).toBe(true)
    expect(s.penance?.kind).toBe('streak')
  })
  it('writing lines: loose match counts, typos don’t', () => {
    const terms = [{ term: 'Golgi apparatus', definition: 'Ships proteins' }]
    const start = run(today(), [wrong(terms), wrong(terms), wrong(terms)], () => 0.1).s
    const { s, outs } = run(start, [
      ['write', { text: 'golgi aparatus' }],
      ['write', { text: 'Golgi apparatus' }],
      ['write', { text: '  golgi APPARATUS. ' }],
      ['write', { text: 'Golgi-apparatus' }],
    ])
    expect(outs[0].typo).toBe(true)
    expect(outs[1].penanceStep?.progress).toBe(1)
    expect(outs[3].penanceDone?.kind).toBe('write')
    expect(s.penance).toBeNull()
    expect(looseText('A, b!  C')).toBe('abc')
  })
  it('you can ask for a different punishment; she keeps the same hearts on hold', () => {
    const bad: [EventKind, unknown] = ['attempt', { id: 'x', mode: 'practice', score: 0.2, courseId: 'c', total: 5, right: [], missed: ['q1', 'q2', 'q3', 'q4'], finishedAt: T0 }]
    const a = run(today({ hearts: 70 }), [bad])
    const held = a.s.penance!.held
    const b = run(a.s, [['swap', {}]])
    expect(b.s.penance?.kind).toBe('streak')
    expect(b.s.penance?.held).toBe(held)
    const c = run(b.s, [['swap', { terms: [{ term: 'ATP', definition: 'Energy' }] }]])
    expect(c.s.penance?.kind).toBe('write')
    expect(c.s.hearts).toBe(a.s.hearts)
  })
})

describe('the store, unlocks and what she wears', () => {
  beforeEach(() => resetRewards())
  it('levels up with a list of what it unlocked', () => {
    resetRewards({ hearts: 125, lastDay: '2026-12-21', days: 1 })
    const o = rewardEvent('lesson', { id: 'L', voice: 'none' }, T0)
    expect(o.levelUp).toBe(true)
    expect(o.level.n).toBe(4)
    expect(o.unlocked.map((u) => u.id).sort()).toEqual(['board-rose', 'glasses'])
    expect(getRewards().hearts).toBe(135)
    expect(isUnlocked('glasses')).toBe(true)
    expect(isUnlocked('choker')).toBe(false)
    expect(unlockedBoards().map((b) => b.id)).toEqual(['rose'])
  })
  it('wears accessories once unlocked, unless you ask her to take them off', () => {
    resetRewards({ hearts: 600 })
    expect(wornAccessories()).toEqual(['hair-ribbon', 'glasses', 'choker', 'beret', 'cat-ears-headband'])
    setWorn('beret', false)
    expect(isWorn('beret')).toBe(false)
    expect(wornAccessories()).not.toContain('beret')
    setWorn('beret', true)
    expect(isWorn('beret')).toBe(true)
  })
})

describe('her lines', () => {
  beforeEach(() => resetRewards())
  it('fills the level and term into her lines', () => {
    for (let i = 0; i < 20; i++) expect(line('levelUp', { level: 'Favourite' })).not.toContain('{level}')
    for (let i = 0; i < 20; i++) expect(line('punishWrite', { term: 'ATP' })).toContain('ATP')
  })
  it('greets you more fondly once her affection unlocks it', () => {
    const fond = new Set<string>()
    for (let i = 0; i < 80; i++) fond.add(line('greet'))
    resetRewards({ hearts: 900 })
    const more = new Set<string>()
    for (let i = 0; i < 200; i++) more.add(line('greet'))
    expect(more.size).toBeGreaterThan(fond.size)
  })
})
