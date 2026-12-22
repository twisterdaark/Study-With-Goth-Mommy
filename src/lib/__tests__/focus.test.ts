import { describe, expect, it } from 'vitest'
import {
  advance,
  breakAfter,
  clock,
  credit,
  customRhythm,
  EMPTY_STATS,
  focusHearts,
  focusStreak,
  minutesOn,
  newSession,
  parseSession,
  pause,
  phaseFrac,
  remaining,
  resume,
  RHYTHMS,
  roundInSet,
  skip,
  startRound,
  stop,
} from '../focus'

const MIN = 60_000
const T0 = new Date(2026, 11, 22, 9, 0, 0).getTime()
const classic = RHYTHMS[0]
const start = (auto = false) => newSession({ id: 's1', rhythm: classic, auto, now: T0 })

describe('focus clock', () => {
  it('counts down from timestamps, not ticks', () => {
    const s = start()
    expect(remaining(s, T0)).toBe(25 * MIN)
    expect(remaining(s, T0 + 10 * MIN)).toBe(15 * MIN)
    expect(phaseFrac(s, T0 + 12.5 * MIN)).toBeCloseTo(0.5)
    expect(clock(remaining(s, T0))).toBe('25:00')
    expect(clock(remaining(s, T0 + 1))).toBe('25:00')
    expect(clock(remaining(s, T0 + 61_000))).toBe('23:59')
    expect(clock(90 * MIN)).toBe('1:30:00')
  })

  it('pausing freezes the clock and resuming moves the start on', () => {
    let s = pause(start(), T0 + 5 * MIN)
    expect(remaining(s, T0 + 60 * MIN)).toBe(20 * MIN)
    // nothing ends while paused, however long
    expect(advance(s, T0 + 120 * MIN).events).toEqual([])
    s = resume(s, T0 + 15 * MIN)
    expect(remaining(s, T0 + 15 * MIN)).toBe(20 * MIN)
    expect(s.start).toBe(T0 + 10 * MIN)
  })

  it('a focus round ends into a short break, then waits for you', () => {
    const a = advance(start(), T0 + 25 * MIN)
    expect(a.events).toEqual([{ kind: 'focusDone', round: 1, ms: 25 * MIN, full: true, at: T0 + 25 * MIN }])
    expect(a.s.phase).toBe('short')
    expect(a.s.start).toBe(T0 + 25 * MIN)
    expect(a.s.rounds).toBe(1)
    const b = advance(a.s, T0 + 30 * MIN)
    expect(b.events[0]).toMatchObject({ kind: 'breakDone', round: 1, long: false })
    expect(b.s.phase).toBe('ready')
    expect(b.s.round).toBe(2)
    // ready has no clock: nothing more happens until you start
    expect(advance(b.s, T0 + 300 * MIN).events).toEqual([])
    const c = startRound(b.s, T0 + 40 * MIN)
    expect(c.phase).toBe('focus')
    expect(remaining(c, T0 + 40 * MIN)).toBe(25 * MIN)
  })

  it('catches up on several phases after a sleep (auto on), with a long break after 4 rounds', () => {
    // 4 rounds of 25 + 3 short breaks of 5 = 115 min, then the long break of 15
    const a = advance(start(true), T0 + 116 * MIN)
    expect(a.events.filter((e) => e.kind === 'focusDone')).toHaveLength(4)
    expect(a.s.phase).toBe('long')
    expect(a.s.start).toBe(T0 + 115 * MIN)
    expect(a.s.focusMs).toBe(100 * MIN)
    expect(breakAfter(4, classic)).toBe('long')
    expect(breakAfter(5, classic)).toBe('short')
    expect(roundInSet(5, classic)).toBe(1)
    expect(roundInSet(4, classic)).toBe(4)
  })

  it('skip cuts a focus round short (its time counts) and ends a break early', () => {
    const a = skip(start(), T0 + 10 * MIN)
    expect(a.events).toEqual([{ kind: 'focusDone', round: 1, ms: 10 * MIN, full: false, at: T0 + 10 * MIN }])
    expect(a.s.phase).toBe('short')
    expect(a.s.rounds).toBe(0)
    expect(a.s.focusMs).toBe(10 * MIN)
    const b = skip(a.s, T0 + 12 * MIN)
    expect(b.events[0]).toMatchObject({ kind: 'breakDone', skipped: true })
    expect(b.s.phase).toBe('focus')
    expect(b.s.round).toBe(2)
    expect(b.s.start).toBe(T0 + 12 * MIN)
  })

  it('stop counts the focus time so far', () => {
    const a = stop(start(), T0 + 7 * MIN)
    expect(a.s.focusMs).toBe(7 * MIN)
    expect(a.events).toHaveLength(1)
    expect(stop(start(), T0 + 500).events).toHaveLength(0)
  })

  it('custom rhythms stay within limits', () => {
    expect(customRhythm(40, 8, 20)).toMatchObject({ focus: 40, short: 8, long: 20, every: 4 })
    expect(customRhythm(0, 999, NaN)).toMatchObject({ focus: 5, short: 60, long: 5 })
  })

  it('hearts grow with the round and need 10 minutes', () => {
    expect(focusHearts(5 * MIN)).toBe(0)
    expect(focusHearts(25 * MIN)).toBe(3)
    expect(focusHearts(50 * MIN)).toBe(6)
    expect(focusHearts(300 * MIN)).toBe(12)
  })

  it('reads a stored session back, and drops broken or abandoned ones', () => {
    const s = start()
    expect(parseSession(JSON.parse(JSON.stringify(s)), T0 + 60 * MIN)).toEqual(s)
    expect(parseSession({ ...s, phase: 'nap' }, T0)).toBeNull()
    expect(parseSession(null, T0)).toBeNull()
    expect(parseSession(s, T0 + 25 * 60 * MIN)).toBeNull()
  })
})

describe('focus stats', () => {
  it('adds minutes to the day and counts a streak of days', () => {
    const day = (n: number) => T0 + n * 24 * 60 * MIN
    let st = credit(EMPTY_STATS, day(-2), 25 * MIN)
    st = credit(st, day(-1), 30 * MIN)
    expect(focusStreak(st, day(0))).toBe(2) // alive until the end of today
    st = credit(st, day(0), 25 * MIN)
    st = credit(st, day(0), 5 * MIN)
    expect(minutesOn(st, day(0))).toBe(30)
    expect(focusStreak(st, day(0))).toBe(3)
    expect(focusStreak(st, day(2))).toBe(0) // a day missed
    expect(credit(st, day(0), 0)).toBe(st)
  })
})
