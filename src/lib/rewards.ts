// Her affection: hearts you earn by doing well, levels with names, answer and day streaks, clothed unlocks, and the
// odd teasing penance when things go badly. Everything here is plain state and maths (no sounds, no lines): the
// moments she reacts with live in components/Rewards.tsx, which listens through onReward().
import { useMemo, useSyncExternalStore } from 'react'
import { focusHearts } from './focus'
import { GIRL_IDS, type GirlId, isGirl } from './girls'
import { getSettings, subscribeSettings } from './settings'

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

/** Yours, whoever you study with: your answer and day streaks, and what has already been paid for (so switching
 *  tutors never pays for the same quiz twice). */
export interface SharedState {
  streak: number
  bestStreak: number
  /** Wrong answers in a row (practice and board questions). */
  wrongRun: number
  days: number
  bestDays: number
  /** Local date (YYYY-MM-DD) you last studied. */
  lastDay: string
  /** Attempts and lessons already rewarded, so nothing pays twice. */
  paid: string[]
  updatedAt: number
}

/** Between you and one girl: her hearts (and so her level and unlocks), her penance, what she wears and the history. */
export interface LoveState {
  hearts: number
  /** Every heart ever earned with her (never goes down). */
  earned: number
  penance: Penance | null
  forgiven: number
  /** Accessories you asked her to take off. */
  off: string[]
  log: LogEntry[]
  updatedAt: number
}

/** Everything saved: the shared streaks, and each girl's own affection. */
export interface RewardStore {
  v: 2
  shared: SharedState
  girls: Partial<Record<GirlId, LoveState>>
  /** The newest change to any part. */
  updatedAt: number
}

/** One girl's side of it (her affection plus your shared streaks): what the pages and the maths work with. */
export interface RewardState extends SharedState, LoveState {
  girl: GirlId
  /** The most hearts any girl has: accessories and board looks unlocked with one girl work with every girl. */
  best?: number
}

const SHARED_EMPTY: SharedState = { streak: 0, bestStreak: 0, wrongRun: 0, days: 0, bestDays: 0, lastDay: '', paid: [], updatedAt: 0 }
const LOVE_EMPTY: LoveState = { hearts: 0, earned: 0, penance: null, forgiven: 0, off: [], log: [], updatedAt: 0 }

export const EMPTY: RewardState = { ...SHARED_EMPTY, ...LOVE_EMPTY, girl: 'goth' }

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
  /** A "Teach it back" marked (score 0..1); `id` is unique per try. */
  teach: { id: string; score: number; title?: string }
  /** One line written for a 'write' penance. */
  write: { text: string }
  /** Ask her for a different penance. */
  swap: { terms?: Term[] }
  /** Count today as a study day (other events do this too). */
  daily: Record<string, never>
  /** A focus round (Pomodoro) finished: `id` is the session and round, `minutes` how long you focused. */
  focus: { id: string; minutes: number }
}
export type EventKind = keyof EventData
/** Who speaks for this moment: she does ('auto'), the page that sent it ('caller'), a silent bubble ('emote'), or nobody. */
export type VoiceMode = 'auto' | 'caller' | 'emote' | 'none'

export interface Outcome {
  kind: EventKind
  voice: VoiceMode
  /** Whose hearts these are: the girl you were studying with. */
  girl: GirlId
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
  const o: Outcome = { kind, girl: prev.girl, voice, gained: 0, hearts: 0, level: prevLevel, prevLevel, levelUp: false, unlocked: [], streak: s.streak, label: '' }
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
  const paidKey =
    kind === 'attempt' ? `a:${(data as EventData['attempt']).id}` : kind === 'lesson' ? `l:${(data as EventData['lesson']).id}` : kind === 'teach' ? `t:${(data as EventData['teach']).id}` : kind === 'focus' ? `f:${(data as EventData['focus']).id}` : ''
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
    labels.push(lessonLabel((data as EventData['lesson']).id))
  } else if (kind === 'deck') {
    gain += HEARTS.deck
    labels.push('Deck cleared')
  } else if (kind === 'teach') {
    // Explaining it back always earns a little; a strong explanation earns what a strong practice set does.
    const t = data as EventData['teach']
    o.band = bandOf(t.score)
    o.perfect = t.score >= 0.999
    gain += o.perfect ? HEARTS.perfect : Math.max(HEARTS.right, HEARTS.band[o.band])
    labels.push(`Taught it back ${Math.round(t.score * 100)}%`)
  } else if (kind === 'focus') {
    gain += focusHearts((data as EventData['focus']).minutes * 60_000)
    labels.push('Focus round')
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
  // Things already unlocked with another girl aren't news.
  o.unlocked = UNLOCKS.filter((u) => u.level > prevLevel.n && u.level <= o.level.n && !isUnlocked(u.id, prev))
  if (o.levelUp) labels.push(`Level ${o.level.n}`)
  // The most telling bit first: a level, a penance, a result, then the rest.
  o.label = labels.reverse().join(' · ')
  if (o.gained !== 0 || o.penanceStarted || o.penanceDone) s.log = [{ at: ctx.now, text: o.label, hearts: o.gained }, ...s.log].slice(0, 12)
  s.updatedAt = ctx.now
  return { state: s, outcome: o }
}

// ---------- the store ----------
// Each girl keeps her own hearts, level, unlocks, penance, worn accessories and history: what you earn goes to the
// girl you are studying with (settings.girl). Your answer and day streaks are about your studying, not about her, so
// they stay shared (as does the list of results already paid for). Saved as a RewardStore; the pages read one girl's
// side of it as a flat RewardState (getRewards / useRewards).

const KEY = 'swgm.rewards'

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function cleanShared(raw: unknown): SharedState {
  const r = isObj(raw) ? raw : {}
  return {
    streak: num(r.streak),
    bestStreak: num(r.bestStreak),
    wrongRun: num(r.wrongRun),
    days: num(r.days),
    bestDays: num(r.bestDays),
    lastDay: typeof r.lastDay === 'string' ? r.lastDay : '',
    paid: strs(r.paid),
    updatedAt: num(r.updatedAt),
  }
}
function cleanLove(raw: unknown): LoveState {
  const r = isObj(raw) ? raw : {}
  const pen = r.penance
  return {
    hearts: Math.max(0, num(r.hearts)),
    earned: Math.max(0, num(r.earned)),
    penance: isObj(pen) && typeof pen.kind === 'string' ? (pen as unknown as Penance) : null,
    forgiven: num(r.forgiven),
    off: strs(r.off),
    log: Array.isArray(r.log) ? (r.log.filter(isObj).slice(0, 12) as unknown as LogEntry[]) : [],
    updatedAt: num(r.updatedAt),
  }
}

/**
 * Reads a saved copy (this device's or the cloud's) of any age. The old shape (one shared affection, before each
 * girl had her own) moves over whole to `girl`: the girl you study with now, so nothing earned is lost.
 */
export function readRewardStore(raw: unknown, girl: GirlId = 'goth'): RewardStore {
  const r = isObj(raw) ? raw : {}
  if (isObj(r.girls) && isObj(r.shared)) {
    const girls: RewardStore['girls'] = {}
    for (const g of GIRL_IDS) if (isObj(r.girls[g])) girls[g] = cleanLove(r.girls[g])
    const shared = cleanShared(r.shared)
    const newest = Math.max(shared.updatedAt, ...Object.values(girls).map((x) => x!.updatedAt))
    return { v: 2, shared, girls, updatedAt: Math.max(num(r.updatedAt), newest) }
  }
  // The old shape: everything earned so far was with her.
  const shared = cleanShared(r)
  const love = cleanLove(r)
  const met = love.hearts > 0 || love.earned > 0 || love.log.length > 0 || !!love.penance || love.off.length > 0 || love.forgiven > 0
  return { v: 2, shared, girls: met ? { [girl]: love } : {}, updatedAt: Math.max(shared.updatedAt, love.updatedAt) }
}

/** One girl's side of the store (the girls you haven't studied with yet are at level 1). */
function viewOf(st: RewardStore, girl: GirlId): RewardState {
  const love = st.girls[girl] ?? LOVE_EMPTY
  const best = Math.max(0, ...Object.values(st.girls).map((x) => x!.hearts))
  return { ...st.shared, ...love, girl, best, updatedAt: Math.max(st.shared.updatedAt, love.updatedAt) }
}
/** Puts a girl's changed view back: the streak part into the shared state, the rest into hers. */
function fold(st: RewardStore, v: RewardState): RewardStore {
  const shared: SharedState = { streak: v.streak, bestStreak: v.bestStreak, wrongRun: v.wrongRun, days: v.days, bestDays: v.bestDays, lastDay: v.lastDay, paid: v.paid, updatedAt: v.updatedAt }
  const love: LoveState = { hearts: v.hearts, earned: v.earned, penance: v.penance, forgiven: v.forgiven, off: v.off, log: v.log, updatedAt: v.updatedAt }
  return { v: 2, shared, girls: { ...st.girls, [v.girl]: love }, updatedAt: Math.max(st.updatedAt, v.updatedAt) }
}
const emptyStore = (): RewardStore => ({ v: 2, shared: { ...SHARED_EMPTY }, girls: {}, updatedAt: 0 })

/** The girl you're studying with: whatever you earn goes to her. */
export function currentGirl(): GirlId {
  const g = getSettings().girl
  return isGirl(g) ? g : 'goth'
}

/**
 * What goes into storage: the store, plus the current girl's side laid out flat the old way, so a copy of the app
 * from before per-girl hearts (an old tab, another device not updated yet) still reads her progress, not zero.
 */
function saved(st: RewardStore) {
  const { girl: _g, best: _b, ...flat } = viewOf(st, currentGirl())
  void _g
  void _b
  return { ...flat, v: 2 as const, shared: st.shared, girls: st.girls, updatedAt: st.updatedAt }
}

function load(): RewardStore {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? readRewardStore(JSON.parse(raw), currentGirl()) : emptyStore()
  } catch {
    return emptyStore()
  }
}

let store: RewardStore = typeof window === 'undefined' ? emptyStore() : load()
const views = new Map<GirlId, RewardState>()
const subs = new Set<() => void>()
const listeners = new Set<(o: Outcome) => void>()
let changed: ((s: RewardStore) => void) | null = null

function commit(next: RewardStore, echo = true) {
  store = next
  views.clear()
  try {
    localStorage.setItem(KEY, JSON.stringify(saved(store)))
  } catch {
    /* storage can be off inside some frames; the cloud copy still saves */
  }
  subs.forEach((f) => f())
  if (echo) changed?.(store)
}

/** One girl's side (the girl you study with unless you name another). The same object until something changes. */
export function getRewards(girl: GirlId = currentGirl()): RewardState {
  let v = views.get(girl)
  if (!v) views.set(girl, (v = viewOf(store, girl)))
  return v
}
/** Everything saved, for the sync layer. */
export function getRewardStore(): RewardStore {
  return store
}
/** What the cloud copy holds (the same as this device's storage). */
export function rewardsForCloud() {
  return saved(store)
}

function subscribe(cb: () => void) {
  subs.add(cb)
  // picking another girl shows her own hearts
  const off = subscribeSettings(cb)
  return () => {
    subs.delete(cb)
    off()
  }
}
/** One girl's side, as a hook: the girl you study with, or the one named (the relationship page can look at others). */
export function useRewards(girl?: GirlId): RewardState {
  return useSyncExternalStore(subscribe, () => getRewards(girl ?? currentGirl()))
}

/** The girls you have studied with (anyone with hearts, a history or a penance), in the tutor order, plus `also`. */
export function studiedWith(st: RewardStore = store, also?: GirlId): GirlId[] {
  return GIRL_IDS.filter((g) => {
    const l = st.girls[g]
    return g === also || (!!l && (l.earned > 0 || l.hearts > 0 || l.log.length > 0 || !!l.penance))
  })
}
export function useStudiedWith(also?: GirlId): GirlId[] {
  const st = useSyncExternalStore(subscribe, () => store)
  const key = studiedWith(st, also).join(',')
  return useMemo(() => key.split(',').filter(isGirl), [key])
}

/** Hear about every reward moment (her reactions, toasts and heart bursts). Returns an unsubscribe. */
export function onReward(cb: (o: Outcome) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/**
 * Something happened that she should reward (or punish). Saves the new state, tells the listeners (who play her
 * reaction), and returns what happened. `voice` says who speaks: 'caller' when the page says its own line (use
 * momentLine() from components/Rewards to fold hers in), 'emote' for a silent bubble during a lesson. The hearts go
 * to the girl you are studying with.
 */
/** What finishing something at the board is called: a full lesson, a summary of one, or a problem she solved. */
export const LESSON_LABELS = { full: 'Lesson finished', summary: 'Summary finished', solve: 'Problem solved' }
const lessonLabel = (id: string) => (id.startsWith('solve:') ? LESSON_LABELS.solve : /^(quick|unit):/.test(id) ? LESSON_LABELS.summary : LESSON_LABELS.full)

export function rewardEvent<K extends EventKind>(kind: K, data: EventData[K] & { voice?: VoiceMode }, now = Date.now()): Outcome {
  const { voice = 'auto', ...rest } = data
  const prev = getRewards()
  const { state: next, outcome } = applyEvent(prev, kind, rest as unknown as EventData[K], { now, rng: Math.random }, voice)
  if (next !== prev) commit(fold(store, next))
  listeners.forEach((f) => f(outcome))
  return outcome
}

/** Things to wear and board looks are yours once any girl gives them to you; names, greetings and stamps are hers. */
const isShared = (u: Unlock) => u.kind === 'accessory' || u.kind === 'board'

export function isUnlocked(id: string, s: RewardState = getRewards()): boolean {
  const u = UNLOCKS.find((x) => x.id === id)
  return !!u && levelFor(isShared(u) ? Math.max(s.hearts, s.best ?? 0) : s.hearts).n >= u.level
}
/** True when an accessory is unlocked and you haven't asked her to take it off (for drawing her). */
export function isWorn(id: AccessoryId, s: RewardState = getRewards()): boolean {
  return isUnlocked(id, s) && !s.off.includes(id)
}
/** Put an accessory on (or take it off) one girl: the girl you study with unless you name another. */
export function setWorn(id: AccessoryId, on: boolean, girl: GirlId = currentGirl()) {
  const love = store.girls[girl] ?? LOVE_EMPTY
  const off = love.off.filter((x) => x !== id)
  const now = Date.now()
  commit({ ...store, girls: { ...store.girls, [girl]: { ...love, off: on ? off : [...off, id], updatedAt: now } }, updatedAt: now })
}
/** The accessories she has on right now. */
export function wornAccessories(s: RewardState = getRewards()): AccessoryId[] {
  return ACCESSORIES.filter((a) => isWorn(a, s))
}
/** The same, as a hook that re-renders when it changes: the girl you study with, or the one named. */
export function useWorn(girl?: GirlId): AccessoryId[] {
  const s = useRewards(girl)
  const key = wornAccessories(s).join(',')
  return useMemo(() => (key ? (key.split(',') as AccessoryId[]) : []), [key])
}
/** Board looks you have unlocked (for the board picker). */
export function unlockedBoards(s: RewardState = getRewards()) {
  return BOARD_UNLOCKS.filter((b) => isUnlocked(b.unlock, s))
}
/** The board look to draw: chalk when the picked one isn't unlocked. */
export function usableBoard<T extends string>(style: T, s: RewardState = getRewards()): T | 'chalk' {
  const b = BOARD_UNLOCKS.find((x) => x.id === style)
  return b && !isUnlocked(b.unlock, s) ? 'chalk' : style
}

/** Set by the sync layer so your hearts follow you between devices. */
export function onRewardsChange(cb: (s: RewardStore) => void) {
  changed = cb
}

/**
 * Takes in the cloud copy (either shape). Each part (the shared streaks, and each girl) keeps whichever copy is
 * newer, so progress made with different girls on two devices both survive. `took`: something from the cloud was
 * applied. `behind`: this device has something newer than the cloud copy (or the cloud holds the old shape), so it
 * should be sent up.
 */
export function applyRemoteRewards(remote: unknown): { took: boolean; behind: boolean } {
  const old = !(isObj(remote) && isObj(remote.girls))
  const r = readRewardStore(remote, currentGirl())
  let took = false
  let behind = old && r.updatedAt > 0
  const pick = <T extends { updatedAt: number }>(mine: T | undefined, theirs: T | undefined): T | undefined => {
    if (!theirs) {
      if (mine) behind = true
      return mine
    }
    if (!mine || theirs.updatedAt > mine.updatedAt) {
      took = true
      return theirs
    }
    if (mine.updatedAt > theirs.updatedAt) behind = true
    return mine
  }
  const girls: RewardStore['girls'] = {}
  for (const g of GIRL_IDS) {
    const x = pick(store.girls[g], r.girls[g])
    if (x) girls[g] = x
  }
  const shared = pick(store.shared, r.shared)!
  if (took) commit({ v: 2, shared, girls, updatedAt: Math.max(store.updatedAt, r.updatedAt) }, false)
  return { took, behind }
}

/** Start over (tests, and a reset button if one is ever wanted): `next` is the side of `girl` (the current one). */
export function resetRewards(next: Partial<RewardState> = {}, girl: GirlId = currentGirl()) {
  commit(fold(emptyStore(), { ...EMPTY, ...next, girl, updatedAt: Date.now() }))
}
/** Replace everything with a saved copy of any shape (tests). */
export function loadRewards(raw: unknown) {
  commit(readRewardStore(raw, currentGirl()))
}
