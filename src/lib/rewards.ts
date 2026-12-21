// Her affection: hearts you earn by doing well, levels with names, answer and day streaks, clothed unlocks, and the
// odd teasing penance when things go badly. Everything here is plain state and maths (no sounds, no lines): the
// moments she reacts with live in components/Rewards.tsx, which listens through onReward().
import { useMemo, useSyncExternalStore } from 'react'

export type Source = 'practice' | 'exam' | 'board' | 'card'
export type Band = '90' | '70' | '50' | '0'

export interface Level {
  n: number
  /** Hearts needed to reach it. */
  at: number
  /** What she thinks of you (the flirty tutors), and the plain tutor's word for it. */
  name: string
  plain: string
}

export const LEVELS: Level[] = [
  { n: 1, at: 0, name: 'Stranger', plain: 'Newcomer' },
  { n: 2, at: 20, name: 'New student', plain: 'Learner' },
  { n: 3, at: 60, name: 'Study buddy', plain: 'Regular' },
  { n: 4, at: 130, name: 'Teacher’s pet', plain: 'Dedicated' },
  { n: 5, at: 230, name: 'Favourite', plain: 'Diligent' },
  { n: 6, at: 380, name: 'Sweetheart', plain: 'Scholar' },
  { n: 7, at: 580, name: 'Darling', plain: 'Expert' },
  { n: 8, at: 850, name: 'One and only', plain: 'Master' },
]

export type AccessoryId = 'hair-ribbon' | 'glasses' | 'choker' | 'beret' | 'cat-ears-headband'
export type UnlockKind = 'accessory' | 'board' | 'stamp' | 'pets' | 'greeting'
export interface Unlock {
  id: string
  kind: UnlockKind
  level: number
  label: string
  note: string
}

/** Everything her affection unlocks, by level. All clothed, all cosmetic: nothing that exists by default is gated. */
export const UNLOCKS: Unlock[] = [
  { id: 'hair-ribbon', kind: 'accessory', level: 2, label: 'Hair ribbon', note: 'A satin bow she ties in for you.' },
  { id: 'stamp-star', kind: 'stamp', level: 2, label: 'Gold star stamp', note: 'She stamps your good results.' },
  { id: 'pets-1', kind: 'pets', level: 3, label: 'New pet names', note: 'Sweeter things she calls you.' },
  { id: 'greet-1', kind: 'greeting', level: 3, label: 'Fond greetings', note: 'She says hello like she missed you.' },
  { id: 'board-rose', kind: 'board', level: 4, label: 'Love letter board', note: 'Blush paper and little hearts.' },
  { id: 'glasses', kind: 'accessory', level: 4, label: 'Reading glasses', note: 'For the serious lessons.' },
  { id: 'stamp-heart', kind: 'stamp', level: 5, label: 'Heart seal', note: 'A wax heart on your best work.' },
  { id: 'choker', kind: 'accessory', level: 5, label: 'Velvet choker', note: 'A ribbon choker with a tiny charm.' },
  { id: 'beret', kind: 'accessory', level: 6, label: 'Beret', note: 'Very artsy. Very cute.' },
  { id: 'pets-2', kind: 'pets', level: 6, label: 'Darling names', note: 'The names she saves for favourites.' },
  { id: 'board-velvet', kind: 'board', level: 7, label: 'Velvet night board', note: 'Plum velvet and gold ink.' },
  { id: 'cat-ears-headband', kind: 'accessory', level: 7, label: 'Cat-ears headband', note: 'She swears it’s for warmth.' },
  { id: 'stamp-signed', kind: 'stamp', level: 8, label: 'Her signature', note: 'She signs your results herself.' },
  { id: 'greet-2', kind: 'greeting', level: 8, label: 'Darling greetings', note: 'How she greets her one and only.' },
]
export const ACCESSORIES: AccessoryId[] = ['hair-ribbon', 'glasses', 'choker', 'beret', 'cat-ears-headband']

/** Extra board looks, added to the board picker once unlocked. */
export const BOARD_UNLOCKS: { id: 'rose' | 'velvet'; label: string; unlock: string }[] = [
  { id: 'rose', label: 'Love letter', unlock: 'board-rose' },
  { id: 'velvet', label: 'Velvet night', unlock: 'board-velvet' },
]

export type PenanceKind = 'redo' | 'streak' | 'write'
export interface Penance {
  kind: PenanceKind
  since: number
  /** Why she's punishing you, in a few words ("Exam 34%", "3 wrong in a row"). */
  why: string
  /** redo: the questions to get right again, and those fixed so far. */
  courseId?: string
  fromAttempt?: string
  questionIds?: string[]
  fixed?: string[]
  /** write: the key term to write out, and what it means. */
  term?: string
  definition?: string
  /** Steps done and needed (questions fixed, right answers in a row, times written). */
  progress: number
  goal: number
  /** Hearts she holds back until you're forgiven (returned, with a bonus, when it's done). */
  held: number
}

export interface LogEntry {
  at: number
  text: string
  hearts: number
}

export interface RewardState {
  v: 1
  hearts: number
  /** Every heart ever earned (never goes down). */
  earned: number
  streak: number
  bestStreak: number
  /** Wrong answers in a row (practice and board questions). */
  wrongRun: number
  days: number
  bestDays: number
  /** Local date (YYYY-MM-DD) you last studied. */
  lastDay: string
  penance: Penance | null
  forgiven: number
  /** Attempts and lessons already rewarded, so nothing pays twice. */
  paid: string[]
  /** Accessories you asked her to take off. */
  off: string[]
  log: LogEntry[]
  updatedAt: number
}

export const EMPTY: RewardState = {
  v: 1,
  hearts: 0,
  earned: 0,
  streak: 0,
  bestStreak: 0,
  wrongRun: 0,
  days: 0,
  bestDays: 0,
  lastDay: '',
  penance: null,
  forgiven: 0,
  paid: [],
  off: [],
  log: [],
  updatedAt: 0,
}

// ---------- the maths ----------

export const HEARTS = {
  right: 2,
  card: 1,
  examRight: 1,
  lesson: 10,
  deck: 3,
  band: { '90': 12, '70': 7, '50': 3, '0': 0 } as Record<Band, number>,
  perfect: 16,
  /** Returned on top of the held hearts when a penance is done. */
  forgiven: 3,
  /** Most hearts a penance holds back. */
  hold: 5,
}
/** Wrong answers in a row before she hands out a penance. */
export const WRONG_LIMIT = 3
/** Right answers in a row that win her smile back, and lines to write. */
export const STREAK_GOAL = 3
export const WRITE_GOAL = 3
/** A redo penance asks for at most this many fixed questions, so it stays doable. */
export const REDO_MAX = 10
/** Results older than this when first opened don't pay (old attempts from before rewards existed). */
export const FRESH_MS = 30 * 60_000

export function levelFor(hearts: number): Level {
  let l = LEVELS[0]
  for (const x of LEVELS) if (hearts >= x.at) l = x
  return l
}
export function nextLevel(l: Level): Level | null {
  return LEVELS[l.n] ?? null
}
/** Where you are inside your level: hearts into it, the level's size, and the fraction (1 at the top level). */
export function progressIn(hearts: number) {
  const level = levelFor(hearts)
  const next = nextLevel(level)
  const into = hearts - level.at
  const span = next ? next.at - level.at : 0
  return { level, next, into, span, toNext: next ? next.at - hearts : 0, frac: next ? Math.max(0, Math.min(1, into / span)) : 1 }
}
export function bandOf(score: number): Band {
  return score >= 0.9 ? '90' : score >= 0.7 ? '70' : score >= 0.5 ? '50' : '0'
}
/** Bonus hearts for reaching an answer streak: 3, 5, 10, then every 5. */
export function streakBonus(n: number): number {
  if (n === 3) return 1
  if (n === 5) return 3
  if (n === 10) return 5
  if (n > 10 && n % 5 === 0) return 6
  return 0
}
/** First study of the day: more for longer runs of days, up to 10. */
export function dailyBonus(days: number): number {
  return 2 + Math.min(days, 8)
}

const pad = (n: number) => String(n).padStart(2, '0')
export function dayKey(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
function dayBefore(t: number): string {
  const d = new Date(t)
  d.setDate(d.getDate() - 1)
  return dayKey(d.getTime())
}
/** Written-out answers are compared loosely: case, spaces and punctuation don't matter. */
export const looseText = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')

// ---------- events ----------

export interface Term {
  term: string
  definition: string
}
export interface EventData {
  /** One answer: a practice check, a board check question or a flashcard (exam answers come with the attempt). */
  answer: { right: boolean; source: Source; questionId?: string; terms?: Term[] }
  /** A practice set or exam finished and marked. */
  attempt: { id: string; mode: 'practice' | 'exam'; score: number; courseId: string; total: number; right: string[]; missed: string[]; finishedAt?: number; title?: string }
  /** A lesson taught to the end. */
  lesson: { id: string; title?: string }
  /** A flashcard deck cleared. */
  deck: { n: number }
  /** One line written for a 'write' penance. */
  write: { text: string }
  /** Ask her for a different penance. */
  swap: { terms?: Term[] }
  /** Count today as a study day (other events do this too). */
  daily: Record<string, never>
}
export type EventKind = keyof EventData
/** Who speaks for this moment: she does ('auto'), the page that sent it ('caller'), a silent bubble ('emote'), or nobody. */
export type VoiceMode = 'auto' | 'caller' | 'emote' | 'none'

export interface Outcome {
  kind: EventKind
  voice: VoiceMode
  /** Hearts gained (negative when she holds some back). */
  gained: number
  hearts: number
  level: Level
  prevLevel: Level
  levelUp: boolean
  unlocked: Unlock[]
  streak: number
  /** Set when this answer reached a streak milestone (3, 5, 10, 15…). */
  milestone?: number
  /** First study of the day: days in a row, and the bonus. */
  daily?: { days: number; bonus: number }
  band?: Band
  perfect?: boolean
  penanceStarted?: Penance
  penanceDone?: Penance
  /** An active penance moved on a step (and isn't done yet). */
  penanceStep?: Penance
  /** A wrong answer knocked a 'streak' penance back to zero. */
  penanceReset?: boolean
  /** Things went badly again while a penance was already running. */
  penanceNag?: boolean
  /** A written line that didn't match the term. */
  typo?: boolean
  /** Already rewarded (an attempt or lesson opened again), or too old to pay. */
  dup?: boolean
  /** What happened, in a few words (for the log and the toast). */
  label: string
}

interface Ctx {
  now: number
  rng: () => number
}

function startPenance(s: RewardState, p: Omit<Penance, 'held' | 'since' | 'progress'> & { progress?: number }, now: number): Penance {
  // She holds back a few hearts, never enough to drop you a level.
  const held = Math.max(0, Math.min(HEARTS.hold, s.hearts - levelFor(s.hearts).at))
  s.hearts -= held
  const pen: Penance = { progress: 0, ...p, held, since: now }
  s.penance = pen
  return pen
}

function pickTerm(terms: Term[] | undefined, rng: () => number): Term | null {
  const ok = (terms ?? []).filter((t) => t.term.trim() && t.term.length <= 40)
  return ok.length ? ok[Math.floor(rng() * ok.length)] : null
}

/** A 'streak' penance, or (half the time, when there's a key term to hand) a 'write' one. */
function lightPenance(s: RewardState, why: string, terms: Term[] | undefined, ctx: Ctx, preferWrite = ctx.rng() < 0.5): Penance {
  const t = preferWrite ? pickTerm(terms, ctx.rng) : null
  if (t) return startPenance(s, { kind: 'write', why, term: t.term.trim(), definition: t.definition, goal: WRITE_GOAL }, ctx.now)
  return startPenance(s, { kind: 'streak', why, goal: STREAK_GOAL }, ctx.now)
}

/**
 * Applies one event to a copy of the state. Pure (time and randomness come in `ctx`), so it can be tested.
 * Returns the new state and what happened, for her reaction.
 */
export function applyEvent<K extends EventKind>(prev: RewardState, kind: K, data: EventData[K], ctx: Ctx, voice: VoiceMode = 'auto'): { state: RewardState; outcome: Outcome } {
  const s: RewardState = { ...prev, paid: [...prev.paid], log: [...prev.log], penance: prev.penance ? { ...prev.penance, fixed: prev.penance.fixed && [...prev.penance.fixed] } : null }
  const prevLevel = levelFor(prev.hearts)
  const o: Outcome = { kind, voice, gained: 0, hearts: 0, level: prevLevel, prevLevel, levelUp: false, unlocked: [], streak: s.streak, label: '' }
  // gain: newly earned hearts; refund: held hearts given back when she forgives you.
  let gain = 0
  let refund = 0
  const labels: string[] = []
  const finish = () => {
    const p = s.penance
    if (!p || p.progress < p.goal) return
    refund += p.held
    gain += HEARTS.forgiven
    s.forgiven += 1
    s.penance = null
    o.penanceDone = p
    o.penanceStep = undefined
    labels.push('Forgiven')
  }

  // Already rewarded, or an old result from before: nothing to pay.
  const paidKey = kind === 'attempt' ? `a:${(data as EventData['attempt']).id}` : kind === 'lesson' ? `l:${(data as EventData['lesson']).id}` : ''
  if (paidKey && s.paid.includes(paidKey)) return { state: prev, outcome: { ...o, hearts: prev.hearts, dup: true, label: 'Already rewarded' } }
  if (kind === 'attempt') {
    const a = data as EventData['attempt']
    if ((a.finishedAt && ctx.now - a.finishedAt > FRESH_MS) || a.total <= 0) return { state: prev, outcome: { ...o, hearts: prev.hearts, dup: true, label: 'Too old to reward' } }
  }
  if (paidKey) s.paid = [...s.paid, paidKey].slice(-300)

  // A study day (the first thing you do each day counts).
  if (kind !== 'write' && kind !== 'swap') {
    const today = dayKey(ctx.now)
    if (s.lastDay !== today) {
      s.days = s.lastDay === dayBefore(ctx.now) ? s.days + 1 : 1
      s.bestDays = Math.max(s.bestDays, s.days)
      s.lastDay = today
      const bonus = dailyBonus(s.days)
      gain += bonus
      o.daily = { days: s.days, bonus }
      labels.push(s.days > 1 ? `${s.days} days in a row` : 'First study today')
    }
  }

  if (kind === 'answer') {
    const a = data as EventData['answer']
    const p = s.penance
    if (a.right) {
      s.streak += 1
      s.bestStreak = Math.max(s.bestStreak, s.streak)
      s.wrongRun = 0
      gain += a.source === 'card' ? HEARTS.card : HEARTS.right
      const bonus = streakBonus(s.streak)
      if (bonus) {
        gain += bonus
        o.milestone = s.streak
        labels.push(`${s.streak} in a row`)
      } else labels.push(a.source === 'card' ? 'Card known' : 'Right answer')
      if (p?.kind === 'streak') {
        p.progress += 1
        o.penanceStep = p
      } else if (p?.kind === 'redo' && a.questionId && p.questionIds?.includes(a.questionId) && !p.fixed?.includes(a.questionId)) {
        p.fixed = [...(p.fixed ?? []), a.questionId]
        p.progress = p.fixed.length
        o.penanceStep = p
      }
      finish()
    } else {
      s.streak = 0
      labels.push('Missed one')
      if (p?.kind === 'streak' && p.progress > 0) {
        p.progress = 0
        o.penanceReset = true
      }
      // Flashcards are self-marked and exams are marked at the end: only practice and board questions add up.
      if (a.source === 'practice' || a.source === 'board') {
        s.wrongRun += 1
        if (s.wrongRun >= WRONG_LIMIT) {
          s.wrongRun = 0
          if (s.penance) o.penanceNag = true
          else o.penanceStarted = lightPenance(s, `${WRONG_LIMIT} wrong in a row`, a.terms, ctx)
        }
      }
    }
  } else if (kind === 'attempt') {
    const a = data as EventData['attempt']
    const band = bandOf(a.score)
    o.band = band
    o.perfect = a.score >= 0.999
    gain += o.perfect ? HEARTS.perfect : HEARTS.band[band]
    // Exam answers aren't marked one by one, so each right one counts here (and a miss ends your answer streak).
    if (a.mode === 'exam') {
      gain += a.right.length * HEARTS.examRight
      if (a.missed.length) s.streak = 0
    }
    labels.push(`${a.mode === 'exam' ? 'Exam' : 'Practice'} ${Math.round(a.score * 100)}%`)
    const p = s.penance
    if (p?.kind === 'redo' && p.questionIds) {
      const fresh = a.right.filter((id) => p.questionIds!.includes(id) && !p.fixed?.includes(id))
      if (fresh.length) {
        p.fixed = [...(p.fixed ?? []), ...fresh]
        p.progress = p.fixed.length
        o.penanceStep = p
      }
      finish()
    }
    if (band === '0' && a.missed.length) {
      if (s.penance) o.penanceNag = true
      else {
        const ids = a.missed.slice(0, 40)
        o.penanceStarted = startPenance(
          s,
          { kind: 'redo', why: labels[labels.length - 1], courseId: a.courseId, fromAttempt: a.id, questionIds: ids, fixed: [], goal: Math.min(REDO_MAX, ids.length) },
          ctx.now,
        )
      }
    }
  } else if (kind === 'lesson') {
    gain += HEARTS.lesson
    labels.push('Lesson finished')
  } else if (kind === 'deck') {
    gain += HEARTS.deck
    labels.push('Deck cleared')
  } else if (kind === 'write') {
    const p = s.penance
    if (p?.kind === 'write' && p.term) {
      if (looseText((data as EventData['write']).text) === looseText(p.term)) {
        p.progress += 1
        o.penanceStep = p
        labels.push('Wrote it out')
        finish()
      } else {
        o.typo = true
        labels.push('Not quite written')
      }
    }
  } else if (kind === 'swap') {
    const p = s.penance
    if (p) {
      // Same held hearts, a different task: redo or write become 3-in-a-row; 3-in-a-row becomes writing a term.
      const t = p.kind === 'streak' ? pickTerm((data as EventData['swap']).terms, ctx.rng) : null
      s.penance = t
        ? { kind: 'write', why: p.why, since: ctx.now, term: t.term.trim(), definition: t.definition, progress: 0, goal: WRITE_GOAL, held: p.held }
        : { kind: 'streak', why: p.why, since: ctx.now, progress: 0, goal: STREAK_GOAL, held: p.held }
      o.penanceStarted = s.penance
      labels.push('New punishment')
    }
  }

  const punished = !!o.penanceStarted && kind !== 'swap'
  if (punished) labels.push('Punished')
  s.hearts += gain + refund
  s.earned += gain
  o.gained = gain + refund - (punished ? o.penanceStarted!.held : 0)
  o.hearts = s.hearts
  o.streak = s.streak
  o.level = levelFor(s.hearts)
  o.levelUp = o.level.n > prevLevel.n
  o.unlocked = UNLOCKS.filter((u) => u.level > prevLevel.n && u.level <= o.level.n)
  if (o.levelUp) labels.push(`Level ${o.level.n}`)
  // The most telling bit first: a level, a penance, a result, then the rest.
  o.label = labels.reverse().join(' · ')
  if (o.gained !== 0 || o.penanceStarted || o.penanceDone) s.log = [{ at: ctx.now, text: o.label, hearts: o.gained }, ...s.log].slice(0, 12)
  s.updatedAt = ctx.now
  return { state: s, outcome: o }
}

// ---------- the store ----------

const KEY = 'swgm.rewards'

function clean(raw: unknown): RewardState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY }
  const r = raw as Partial<RewardState>
  const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  return {
    ...EMPTY,
    hearts: Math.max(0, num(r.hearts)),
    earned: Math.max(0, num(r.earned)),
    streak: num(r.streak),
    bestStreak: num(r.bestStreak),
    wrongRun: num(r.wrongRun),
    days: num(r.days),
    bestDays: num(r.bestDays),
    lastDay: typeof r.lastDay === 'string' ? r.lastDay : '',
    penance: r.penance && typeof r.penance === 'object' && typeof r.penance.kind === 'string' ? r.penance : null,
    forgiven: num(r.forgiven),
    paid: strs(r.paid),
    off: strs(r.off),
    log: Array.isArray(r.log) ? r.log.slice(0, 12) : [],
    updatedAt: num(r.updatedAt),
  }
}

function load(): RewardState {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? clean(JSON.parse(raw)) : { ...EMPTY }
  } catch {
    return { ...EMPTY }
  }
}

let state: RewardState = typeof window === 'undefined' ? { ...EMPTY } : load()
const subs = new Set<() => void>()
const listeners = new Set<(o: Outcome) => void>()
let changed: ((s: RewardState) => void) | null = null

function commit(next: RewardState, echo = true) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* storage can be off inside some frames; the cloud copy still saves */
  }
  subs.forEach((f) => f())
  if (echo) changed?.(state)
}

export function getRewards(): RewardState {
  return state
}
export function useRewards(): RewardState {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => state,
  )
}

/** Hear about every reward moment (her reactions, toasts and heart bursts). Returns an unsubscribe. */
export function onReward(cb: (o: Outcome) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/**
 * Something happened that she should reward (or punish). Saves the new state, tells the listeners (who play her
 * reaction), and returns what happened. `voice` says who speaks: 'caller' when the page says its own line (use
 * momentLine() from components/Rewards to fold hers in), 'emote' for a silent bubble during a lesson.
 */
export function rewardEvent<K extends EventKind>(kind: K, data: EventData[K] & { voice?: VoiceMode }, now = Date.now()): Outcome {
  const { voice = 'auto', ...rest } = data
  const { state: next, outcome } = applyEvent(state, kind, rest as unknown as EventData[K], { now, rng: Math.random }, voice)
  if (next !== state) commit(next)
  listeners.forEach((f) => f(outcome))
  return outcome
}

export function isUnlocked(id: string, s: RewardState = state): boolean {
  const u = UNLOCKS.find((x) => x.id === id)
  return !!u && levelFor(s.hearts).n >= u.level
}
/** True when an accessory is unlocked and you haven't asked her to take it off (for drawing her). */
export function isWorn(id: AccessoryId, s: RewardState = state): boolean {
  return isUnlocked(id, s) && !s.off.includes(id)
}
export function setWorn(id: AccessoryId, on: boolean) {
  const off = state.off.filter((x) => x !== id)
  commit({ ...state, off: on ? off : [...off, id], updatedAt: Date.now() })
}
/** The accessories she has on right now. */
export function wornAccessories(s: RewardState = state): AccessoryId[] {
  return ACCESSORIES.filter((a) => isWorn(a, s))
}
/** The same, as a hook that re-renders when it changes. */
export function useWorn(): AccessoryId[] {
  const s = useRewards()
  const key = wornAccessories(s).join(',')
  return useMemo(() => (key ? (key.split(',') as AccessoryId[]) : []), [key])
}
/** Board looks you have unlocked (for the board picker). */
export function unlockedBoards(s: RewardState = state) {
  return BOARD_UNLOCKS.filter((b) => isUnlocked(b.unlock, s))
}

/** Set by the sync layer so your hearts follow you between devices. */
export function onRewardsChange(cb: (s: RewardState) => void) {
  changed = cb
}
/** Takes the cloud copy if it is newer than this one. Returns true when it was applied. */
export function applyRemoteRewards(remote: unknown): boolean {
  const r = clean(remote)
  if (r.updatedAt <= state.updatedAt) return false
  commit(r, false)
  return true
}
/** Start over (tests, and a reset button if one is ever wanted). */
export function resetRewards(next: Partial<RewardState> = {}) {
  commit({ ...EMPTY, ...next, updatedAt: Date.now() })
}
