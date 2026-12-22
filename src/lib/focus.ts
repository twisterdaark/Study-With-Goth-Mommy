// Focus sessions (Pomodoro with her): the rhythm, the running session and your focus stats. Pure logic, no storage
// and no timers: every time is worked out from timestamps (`start`, `pausedAt`, now), so the clock stays right when the
// tab is hidden, the device sleeps or the page reloads. `advance` catches up on every phase that ended meanwhile.

export type Phase = 'focus' | 'short' | 'long'
export type RhythmId = 'r25' | 'r50' | 'r90' | 'custom'

/** Minutes of each part, and after how many focus rounds the break is a long one. */
export interface Rhythm {
  id: RhythmId
  focus: number
  short: number
  long: number
  every: number
}

export const LONG_EVERY = 4
export const RHYTHMS: (Rhythm & { label: string; note: string })[] = [
  { id: 'r25', focus: 25, short: 5, long: 15, every: LONG_EVERY, label: '25 / 5', note: 'Classic. Easy to start.' },
  { id: 'r50', focus: 50, short: 10, long: 20, every: LONG_EVERY, label: '50 / 10', note: 'Deeper work.' },
  { id: 'r90', focus: 90, short: 15, long: 30, every: LONG_EVERY, label: '90 / 15', note: 'One long dive.' },
]
/** Limits for a custom rhythm (minutes). */
export const LIMITS = { focus: [5, 180], short: [1, 60], long: [5, 90] } as const

export function clampMin(v: number, [lo, hi]: readonly [number, number]): number {
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo
}
export function customRhythm(focus: number, short: number, long: number): Rhythm {
  return { id: 'custom', focus: clampMin(focus, LIMITS.focus), short: clampMin(short, LIMITS.short), long: clampMin(long, LIMITS.long), every: LONG_EVERY }
}

/** What you said you're working on (a task from today's exam plan, or your own words). */
export interface FocusTask {
  title: string
  courseId?: string
  taskId?: string
  /** Where the task opens. */
  link?: string
}

export interface FocusSession {
  v: 1
  id: string
  rhythm: Rhythm
  task: FocusTask | null
  /** Start the next focus round on its own when a break ends (else wait for you). */
  auto: boolean
  /** The focus round you're on, from 1. In a break: the round just finished. In 'ready': the one about to start. */
  round: number
  /** 'ready' waits for you to start the next round. */
  phase: Phase | 'ready'
  /** When the phase started, moved on by pauses, so (now - start) is always the time it has run. */
  start: number
  pausedAt: number | null
  startedAt: number
  /** Focus rounds run to the end, and all focus time so far (cut-short rounds too). */
  rounds: number
  focusMs: number
}

export type FocusEvent =
  /** A focus round ended (`full` false when you cut it short). `ms` is the focus time it gave. */
  | { kind: 'focusDone'; round: number; ms: number; full: boolean; at: number }
  /** A break ended (`skipped` when you ended it early). */
  | { kind: 'breakDone'; round: number; long: boolean; skipped: boolean; at: number }

const MIN = 60_000

export function newSession(o: { id: string; rhythm: Rhythm; task?: FocusTask | null; auto?: boolean; now: number }): FocusSession {
  return { v: 1, id: o.id, rhythm: o.rhythm, task: o.task ?? null, auto: !!o.auto, round: 1, phase: 'focus', start: o.now, pausedAt: null, startedAt: o.now, rounds: 0, focusMs: 0 }
}

/** How long a phase lasts (ms); 'ready' has no clock. */
export function phaseMs(s: FocusSession, phase: FocusSession['phase'] = s.phase): number {
  if (phase === 'ready') return 0
  return s.rhythm[phase] * MIN
}
export const isBreak = (p: FocusSession['phase']) => p === 'short' || p === 'long'
export function elapsed(s: FocusSession, now: number): number {
  if (s.phase === 'ready') return 0
  return Math.max(0, (s.pausedAt ?? now) - s.start)
}
export function remaining(s: FocusSession, now: number): number {
  return Math.max(0, phaseMs(s) - elapsed(s, now))
}
/** 0..1 through the current phase. */
export function phaseFrac(s: FocusSession, now: number): number {
  const len = phaseMs(s)
  return len ? Math.min(1, elapsed(s, now) / len) : 0
}
/** The break after a focus round: long after every `every` rounds. */
export function breakAfter(round: number, r: Rhythm): Phase {
  return round > 0 && round % r.every === 0 ? 'long' : 'short'
}
/** Where you are in the set of rounds before a long break: 1..every. */
export function roundInSet(round: number, r: Rhythm): number {
  return ((round - 1) % r.every) + 1
}

/** Moves the session on past every phase that has ended by `now` (more than one after a sleep). */
export function advance(s: FocusSession, now: number): { s: FocusSession; events: FocusEvent[] } {
  const events: FocusEvent[] = []
  let x = s
  for (let i = 0; i < 500 && x.phase !== 'ready' && x.pausedAt == null; i++) {
    const len = phaseMs(x)
    const end = x.start + len
    if (now < end) break
    if (x.phase === 'focus') {
      events.push({ kind: 'focusDone', round: x.round, ms: len, full: true, at: end })
      x = { ...x, phase: breakAfter(x.round, x.rhythm), start: end, rounds: x.rounds + 1, focusMs: x.focusMs + len }
    } else {
      events.push({ kind: 'breakDone', round: x.round, long: x.phase === 'long', skipped: false, at: end })
      x = { ...x, phase: x.auto ? 'focus' : 'ready', round: x.round + 1, start: end }
    }
  }
  return { s: x, events }
}

export function pause(s: FocusSession, now: number): FocusSession {
  if (s.pausedAt != null || s.phase === 'ready') return s
  return { ...s, pausedAt: now }
}
export function resume(s: FocusSession, now: number): FocusSession {
  if (s.pausedAt == null) return s
  return { ...s, start: s.start + Math.max(0, now - s.pausedAt), pausedAt: null }
}
/** From 'ready': the next focus round starts now. */
export function startRound(s: FocusSession, now: number): FocusSession {
  if (s.phase !== 'ready') return s
  return { ...s, phase: 'focus', start: now, pausedAt: null }
}

/** Skip ahead: a focus round ends now (its time so far still counts) and the break starts; a break ends and the next
 *  round starts now; 'ready' starts the round. */
export function skip(s: FocusSession, now: number): { s: FocusSession; events: FocusEvent[] } {
  const a = advance(s, now)
  const x = a.s
  const events = [...a.events]
  if (x.phase === 'ready') return { s: startRound(x, now), events }
  const at = x.pausedAt ?? now
  if (x.phase === 'focus') {
    const ms = elapsed(x, now)
    events.push({ kind: 'focusDone', round: x.round, ms, full: false, at })
    return { s: { ...x, phase: breakAfter(x.round, x.rhythm), start: now, pausedAt: null, focusMs: x.focusMs + ms }, events }
  }
  events.push({ kind: 'breakDone', round: x.round, long: x.phase === 'long', skipped: true, at })
  return { s: { ...x, phase: 'focus', round: x.round + 1, start: now, pausedAt: null }, events }
}

/** Ends the session: what's run of a focus round still counts. Returns the session as it ended (for the summary). */
export function stop(s: FocusSession, now: number): { s: FocusSession; events: FocusEvent[] } {
  const a = advance(s, now)
  const x = a.s
  if (x.phase !== 'focus') return a
  const ms = elapsed(x, now)
  if (ms < 1000) return a
  return { s: { ...x, focusMs: x.focusMs + ms }, events: [...a.events, { kind: 'focusDone', round: x.round, ms, full: false, at: x.pausedAt ?? now }] }
}

/** Hearts for a focus round: none under 10 minutes, then about 3 per 25 minutes (12 at most). */
export function focusHearts(ms: number): number {
  const min = ms / MIN
  if (min < 10) return 0
  return Math.min(12, Math.max(1, Math.round((min / 25) * 3)))
}

// ---------- stats: minutes focused each day, and your streak of days ----------

export interface FocusStats {
  /** Minutes focused by day (YYYY-MM-DD, local time). */
  days: Record<string, number>
}
export const EMPTY_STATS: FocusStats = { days: {} }
/** Days kept (older ones are dropped). */
const KEEP_DAYS = 400

const pad = (n: number) => String(n).padStart(2, '0')
export function dayKeyOf(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
function dayBack(t: number, n: number): number {
  const d = new Date(t)
  d.setDate(d.getDate() - n)
  return d.getTime()
}

/** Adds focus time to the day it ended on. */
export function credit(stats: FocusStats, at: number, ms: number): FocusStats {
  if (!(ms > 0)) return stats
  const key = dayKeyOf(at)
  const days = { ...stats.days, [key]: Math.round(((stats.days[key] ?? 0) + ms / MIN) * 100) / 100 }
  const oldest = dayKeyOf(dayBack(at, KEEP_DAYS))
  for (const k of Object.keys(days)) if (k < oldest) delete days[k]
  return { days }
}
export function minutesOn(stats: FocusStats, t: number): number {
  return stats.days[dayKeyOf(t)] ?? 0
}
/** A day counts for the streak with at least this many minutes. */
export const STREAK_MIN = 1
/** Days in a row with focus time, up to today (a streak that ran until yesterday is still alive today). */
export function focusStreak(stats: FocusStats, now: number): number {
  const has = (t: number) => (stats.days[dayKeyOf(t)] ?? 0) >= STREAK_MIN
  let i = has(now) ? 0 : 1
  let n = 0
  while (i < KEEP_DAYS && has(dayBack(now, i))) {
    n++
    i++
  }
  return n
}

/** "24:59", "1:29:59". Rounds up, so it reads 25:00 at the start and 0:00 only at the end. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}
/** "45 min", "1 h 5 min" (whole minutes, rounded down). */
export function minutesText(min: number): string {
  const m = Math.max(0, Math.floor(min))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

/** Reads a stored session back, or null when it's missing, broken or long abandoned. */
export function parseSession(raw: unknown, now: number): FocusSession | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Partial<FocusSession>
  const r = s.rhythm
  if (s.v !== 1 || typeof s.id !== 'string' || !r || !(r.focus > 0) || !(r.short > 0) || !(r.long > 0) || !(r.every > 0)) return null
  if (!['focus', 'short', 'long', 'ready'].includes(s.phase as string)) return null
  if (typeof s.start !== 'number' || typeof s.startedAt !== 'number') return null
  // Left for more than a day: start fresh.
  if (now - Math.max(s.start, s.pausedAt ?? 0) > 24 * 60 * MIN) return null
  return s as FocusSession
}
