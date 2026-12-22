// Her rewards on screen: hearts that float up when you earn them, toasts for the big moments, the level-up moment,
// the little affection meter beside her, the penance card, the stamp on your results and the Progress section.
// The state and maths live in lib/rewards.ts; this file is how she reacts to it.
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useId, useState, useSyncExternalStore } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { createAttempt } from '../lib/attempts'
import { db } from '../lib/db'
import { line, type LineKey, petPack } from '../lib/lines'
import { useCountUp } from '../lib/motion'
import {
  type AccessoryId,
  BOARD_UNLOCKS,
  getRewards,
  HEARTS,
  isUnlocked,
  isWorn,
  LEVELS,
  type Level,
  onReward,
  type Outcome,
  type Penance,
  progressIn,
  LESSON_LABELS,
  rewardEvent,
  type RewardState,
  setWorn,
  type Term,
  type Unlock,
  UNLOCKS,
  useRewards,
} from '../lib/rewards'
import type { GirlId } from '../lib/girls'
import { lookFor, wornOn } from '../lib/looks'
import { getSettings, nameOf, saveSettings, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { companionNow, type Mood, murmur, say, setMood } from '../lib/voice'
import './rewards.css'

/** The relationship page's address (her heart meter, the nav and home all open it). */
export const HER_PATH = '/her'

// ---------- what she says ----------

export interface MomentLine {
  key: LineKey
  /** Her line, filled in. */
  text: string
  mood: Mood
  /** A short version for the bubble above her head (during lessons). */
  short: LineKey
}

/** Her name for your level (the plain tutor has plainer words). */
const levelName = (l: Level) => (getSettings().persona === 'plain' ? l.plain : l.name)

const said = new WeakMap<Outcome, MomentLine | null>()
/**
 * Her line for a reward moment (or null when it's nothing special). The same outcome always gets the same line, so
 * a page that speaks for itself (voice 'caller') and the toast show the same words.
 */
export function momentLine(o: Outcome): MomentLine | null {
  if (said.has(o)) return said.get(o)!
  const m = pickMoment(o)
  said.set(o, m)
  return m
}
function pickMoment(o: Outcome): MomentLine | null {
  if (o.dup) return null
  const mk = (key: LineKey, mood: Mood, short: LineKey, vars: Parameters<typeof line>[1] = {}): MomentLine => ({ key, text: line(key, vars), mood, short })
  const p = o.penanceStarted
  if (o.penanceDone) return mk('punishDone', 'love', 'forgiveShort')
  if (p && o.kind === 'swap') return mk('punishSwap', 'smug', 'punishShort')
  if (p) return p.kind === 'redo' ? mk('punish', 'stern', 'punishShort') : p.kind === 'write' ? mk('punishWrite', 'pout', 'punishShort', { term: p.term }) : mk('punishStreak', 'pout', 'punishShort')
  if (o.levelUp) return mk('levelUp', 'love', 'levelUpShort', { level: levelName(o.level) })
  if (o.perfect) return mk('perfect', 'love', 'rewardShort')
  if (o.penanceNag) return mk('punishNag', 'stern', 'punishShort')
  if (o.typo) return mk('writeTypo', 'pout', 'punishShort')
  if (o.milestone) return mk('streak', o.milestone >= 10 ? 'love' : 'wink', 'streakShort', { n: o.milestone })
  if (o.penanceStep && o.penanceStep.goal - o.penanceStep.progress > 0)
    return mk('punishStep', o.penanceStep.progress > 1 ? 'smug' : 'tease', 'punishShort', { n: o.penanceStep.goal - o.penanceStep.progress })
  if (o.penanceReset) return mk('punishReset', 'pout', 'punishShort')
  if (o.band === '90') return mk('reward', 'blush', 'rewardShort')
  if (o.kind === 'deck') return mk('cardsDone', 'proud', 'rewardShort')
  if (o.daily && o.daily.days > 1) return mk('dayStreak', 'happy', 'rewardShort', { n: o.daily.days })
  return null
}

// ---------- toasts, the level-up moment and loose hearts (a tiny store) ----------

type Icon = keyof typeof ICONS
interface Toast {
  id: number
  tone: 'love' | 'pout' | 'gold'
  icon: Icon
  title: string
  text: string
  /** When she has no line for it: how far to her next level. */
  note?: string
  amount: number
  chips: string[]
  action?: 'redo' | 'write'
  ms: number
}
interface Show {
  toasts: Toast[]
  level: { o: Outcome; text: string } | null
  pops: { id: number; n: number }[]
  dialog: boolean
}
let show: Show = { toasts: [], level: null, pops: [], dialog: false }
const showSubs = new Set<() => void>()
const setShow = (p: Partial<Show>) => {
  show = { ...show, ...p }
  showSubs.forEach((f) => f())
}
function useShow(): Show {
  return useSyncExternalStore(
    (cb) => {
      showSubs.add(cb)
      return () => showSubs.delete(cb)
    },
    () => show,
  )
}
let nextId = 1
/** How many affection meters are on screen: when none is, gains float up from the corner instead. */
let meters = 0

const fmt = (n: number) => (n > 0 ? `+${n}` : `${n}`)

function toastFor(o: Outcome, m: MomentLine | null): Omit<Toast, 'id' | 'ms'> | null {
  const chips: string[] = []
  if (o.daily) chips.push(o.daily.days > 1 ? `Day ${o.daily.days} in a row` : 'First study today')
  if (o.unlocked.length) chips.push(`${o.unlocked.length} new unlock${o.unlocked.length > 1 ? 's' : ''}`)
  const base = { amount: o.gained, chips, text: m?.text ?? '' }
  const p = o.penanceStarted
  // the plain tutor sets review tasks, not punishments
  const plain = getSettings().persona === 'plain'
  const pun = plain ? 'Review' : 'Punishment'
  if (o.levelUp && o.voice === 'emote') return { ...base, tone: 'love', icon: 'heart', title: `Level ${o.level.n} · ${levelName(o.level)}` }
  if (o.penanceDone) return { ...base, tone: 'love', icon: 'heart', title: plain ? 'Review done' : 'Forgiven' }
  if (p)
    return {
      ...base,
      tone: 'pout',
      icon: 'pout',
      title: p.kind === 'redo' ? `${pun}: fix ${p.goal} you missed` : p.kind === 'write' ? `${pun}: write it out` : `${pun}: ${p.goal} right in a row`,
      chips: [...chips, ...(p.held ? [`${p.held} ♥ on hold`] : [])],
      action: p.kind === 'redo' ? 'redo' : p.kind === 'write' ? 'write' : undefined,
    }
  if (o.penanceNag) return { ...base, tone: 'pout', icon: 'pout', title: plain ? 'Finish your review first' : 'You still owe her a penance' }
  if ((o.kind === 'attempt' || o.kind === 'teach') && o.gained > 0) return { ...base, tone: 'gold', icon: o.perfect ? 'star' : 'heart', title: o.perfect ? 'Perfect score' : o.label.split(' · ').find((x) => /%$/.test(x)) ?? 'Result' }
  if (o.milestone) return { ...base, tone: 'love', icon: 'flame', title: `${o.milestone} in a row` }
  if (o.kind === 'lesson' && o.gained > 0) return { ...base, tone: 'gold', icon: 'book', title: Object.values(LESSON_LABELS).find((x) => o.label.includes(x)) ?? LESSON_LABELS.full }
  if (o.kind === 'deck') return { ...base, tone: 'gold', icon: 'cards', title: 'Deck cleared' }
  if (o.kind === 'focus' && o.gained > 0) return { ...base, tone: 'gold', icon: 'flame', title: 'Focus round done' }
  if (o.daily) return { ...base, amount: o.daily.bonus, tone: 'gold', icon: 'calendar', title: o.daily.days > 1 ? `${o.daily.days} days in a row` : 'First study today', chips: chips.slice(1) }
  return null
}

function pushToast(t: Omit<Toast, 'id' | 'ms'>) {
  const ms = t.tone === 'pout' ? 9000 : 5500
  const toast = { ...t, id: nextId++, ms }
  setShow({ toasts: [toast, ...show.toasts].slice(0, 3) })
  window.setTimeout(() => dismiss(toast.id), ms)
}
function dismiss(id: number) {
  if (show.toasts.some((t) => t.id === id)) setShow({ toasts: show.toasts.filter((t) => t.id !== id) })
}

/** Her reaction to every reward moment: a sound, a face, her words (or a silent bubble), and something to see. */
function present(o: Outcome) {
  if (o.dup) return
  const m = momentLine(o)
  // sounds (pages already play their own right / wrong / result sounds)
  if (o.levelUp) {
    window.setTimeout(() => sfx.success(), o.kind === 'attempt' ? 900 : 250)
    window.setTimeout(() => sfx.sparkle(), o.kind === 'attempt' ? 1500 : 850)
  } else if (o.penanceDone || o.perfect || o.milestone || o.kind === 'lesson' || o.kind === 'deck') sfx.sparkle()
  else if (o.penanceStarted) sfx.toggle(false)

  // her voice: never over a lesson she's reading; the page speaks for itself when it says so
  if (m) {
    const busy = companionNow().speaking
    if (o.voice === 'emote' || (o.voice === 'auto' && busy)) murmur(m.short, m.mood, { speak: false })
    else if (o.voice === 'auto') void say(m.text, { mood: m.mood })
    else if (o.voice === 'caller') setMood(m.mood)
  }

  // something to see
  if (o.gained !== 0 && meters === 0) {
    const pop = { id: nextId++, n: o.gained }
    setShow({ pops: [...show.pops, pop].slice(-4) })
    window.setTimeout(() => setShow({ pops: show.pops.filter((x) => x.id !== pop.id) }), 1600)
  }
  if (o.levelUp && o.voice !== 'emote') {
    window.setTimeout(() => setShow({ level: { o, text: m?.key === 'levelUp' ? m.text : line('levelUp', { level: levelName(o.level) }) } }), o.kind === 'attempt' ? 900 : 300)
    // the toast below still carries a penance or a result that came with the level
    if (!o.penanceStarted && !o.penanceDone) return
  }
  const t = toastFor(o, m)
  if (!t) return
  const pr = progressIn(o.hearts)
  if (!t.text && pr.next) t.note = `${pr.toNext} ♥ more to ${levelName(pr.next)}`
  pushToast(t)
}

// Registered once per page load (and not twice under hot reload).
const w = typeof window === 'undefined' ? null : (window as unknown as { __rwOff?: () => void })
if (w) {
  w.__rwOff?.()
  w.__rwOff = onReward(present)
}

/** Starts a practice set of the questions a 'redo' penance still wants fixed. */
async function startRedo(p: Penance, nav: (to: string) => void) {
  const left = (p.questionIds ?? []).filter((id) => !p.fixed?.includes(id))
  const found = (await db.questions.bulkGet(left)).filter((q) => q != null).map((q) => q!.id)
  if (!p.courseId || !found.length) {
    // the questions are gone: she lets you off with something else
    rewardEvent('swap', {})
    return
  }
  const id = await createAttempt(p.courseId, 'practice', 'Punishment: redo the ones you missed', found)
  nav(`/c/${p.courseId}/attempt/${id}`)
}

// ---------- pictures ----------

const HEART = 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z'
const ICONS = {
  heart: <path d={HEART} fill="currentColor" stroke="none" />,
  flame: <path d="M12 2.5c.6 3.2-2.4 4.9-3.7 7.4-1.6 3-.6 7.1 3.7 8.6 4.6-.9 6.4-4.9 5-8.6-.5 1.4-1.4 2.2-2.4 2.4.9-3.5-.3-7.4-2.6-9.8z" fill="currentColor" stroke="none" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M12 17.2l-.6-.55c-1.6-1.4-2.6-2.3-2.6-3.4 0-.9.7-1.6 1.6-1.6.5 0 1 .25 1.3.6.3-.35.8-.6 1.3-.6.9 0 1.6.7 1.6 1.6 0 1.1-1 2-2.6 3.4z" fill="currentColor" stroke="none" />
    </>
  ),
  star: <path d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor" stroke="none" />,
  book: <path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5zM12 6v13.5" />,
  cards: (
    <>
      <rect x="7" y="3.5" width="12" height="15" rx="2" transform="rotate(8 13 11)" />
      <rect x="4.5" y="5" width="12" height="15" rx="2" fill="rgba(0,0,0,0.35)" />
    </>
  ),
  pout: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.2 9.6l2 .9M15.8 9.6l-2 .9M9.5 16c1.5-1.2 3.5-1.2 5 0" />
      <path d="M17.6 13.4c.9.2 1.6.9 1.6 1.8" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  ribbon: (
    <>
      <path d="M12 11.5L4 7.5v8zM12 11.5l8-4v8z" fill="currentColor" fillOpacity="0.25" />
      <circle cx="12" cy="11.5" r="1.9" fill="currentColor" />
      <path d="M11 13l-2.5 6.5M13 13l2.5 6.5" />
    </>
  ),
  glasses: (
    <>
      <circle cx="7" cy="13.5" r="3.6" />
      <circle cx="17" cy="13.5" r="3.6" />
      <path d="M10.6 13c.9-.7 1.9-.7 2.8 0M3.4 12.4L2.5 9.5M20.6 12.4l.9-2.9" />
    </>
  ),
  choker: (
    <>
      <path d="M3.5 8.5c2.2 3.2 5.1 4.8 8.5 4.8s6.3-1.6 8.5-4.8" strokeWidth="2.6" />
      <path d="M12 13.3v1.6" />
      <path d={HEART} transform="translate(9.2 14.6) scale(0.24)" fill="currentColor" stroke="none" />
    </>
  ),
  beret: (
    <>
      <path d="M3 13.5c0-4 4-6.5 9-6.5s9 2.5 9 6c0 1.4-1.2 2-3 2H6c-1.9 0-3-.4-3-1.5z" fill="currentColor" fillOpacity="0.25" />
      <path d="M12 7V5.2M6.5 15.5c1.5 1.1 3.4 1.6 5.5 1.6s4-.5 5.5-1.6" />
    </>
  ),
  ears: (
    <>
      <path d="M4 17.5C4.5 11 7.8 7.5 12 7.5s7.5 3.5 8 10" />
      <path d="M5.6 11.5L5 4.5l5 3.6M18.4 11.5l.6-7-5 3.6" fill="currentColor" fillOpacity="0.3" />
    </>
  ),
  seal: (
    <>
      <path d="M12 2.8l2 1.6 2.5-.4 1 2.4 2.4 1-.4 2.5 1.6 2.1-1.6 2 .4 2.5-2.4 1-1 2.4-2.5-.4-2 1.6-2-1.6-2.5.4-1-2.4-2.4-1 .4-2.5L2.9 12l1.6-2.1-.4-2.5 2.4-1 1-2.4 2.5.4z" fill="currentColor" fillOpacity="0.25" />
      <path d={HEART} transform="translate(7.2 7.3) scale(0.4)" fill="currentColor" stroke="none" />
    </>
  ),
  pen: (
    <>
      <path d="M3 17.5c2-3 3.5-3 4.5-1s2.5 2 4-.5 3-3.3 4.5-1" />
      <path d="M15 4.5l4 4-6.5 6.5-4.5.6.6-4.5z" />
    </>
  ),
  pets: (
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V16A2.5 2.5 0 0 1 4 13.5z" />
      <path d={HEART} transform="translate(8.4 5.6) scale(0.3)" fill="currentColor" stroke="none" />
    </>
  ),
  letter: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="M4 7l8 6 8-6" />
      <path d={HEART} transform="translate(9.6 12.6) scale(0.2)" fill="currentColor" stroke="none" />
    </>
  ),
  board: (
    <>
      <rect x="3" y="4.5" width="18" height="13" rx="2" />
      <path d="M6.5 9h7M6.5 12.5h4.5M8 21l2-3.5M16 21l-2-3.5" />
    </>
  ),
}
const UNLOCK_ICON: Record<string, Icon> = {
  'hair-ribbon': 'ribbon',
  'stamp-star': 'star',
  'pets-1': 'pets',
  'greet-1': 'letter',
  'board-rose': 'board',
  glasses: 'glasses',
  'stamp-heart': 'seal',
  choker: 'choker',
  beret: 'beret',
  'pets-2': 'pets',
  'board-velvet': 'board',
  'cat-ears-headband': 'ears',
  'stamp-signed': 'pen',
  'greet-2': 'letter',
}

export function RwIcon({ name, size = 20, className = '' }: { name: Icon; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={`rw-ico ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </svg>
  )
}

/** A heart that fills from the bottom as you get closer to her next level, with the level number on it. */
export function HeartGauge({ frac, label, size = 40, className = '' }: { frac: number; label?: string | number; size?: number; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={`rw-gauge ${className}`}>
      <defs>
        <clipPath id={`c${id}`}>
          <path d={HEART} />
        </clipPath>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb3cb" />
          <stop offset="1" stopColor="#c23b63" />
        </linearGradient>
      </defs>
      <path d={HEART} className="rw-gauge-bg" />
      <g clipPath={`url(#c${id})`}>
        <rect x="0" y="3" width="24" height="18.4" fill={`url(#g${id})`} className="rw-gauge-fill" style={{ transform: `scaleY(${Math.max(0.04, frac)})` }} />
      </g>
      <path d={HEART} className="rw-gauge-line" />
      {label != null && (
        <text x="12" y="12.4" textAnchor="middle" dominantBaseline="middle" className="rw-gauge-n">
          {label}
        </text>
      )}
    </svg>
  )
}

/** Little hearts and a "+2" that float up from whatever they're placed in, once per gain. */
function Burst({ n }: { n: number }) {
  const [bits] = useState(() =>
    Array.from({ length: Math.min(7, Math.max(2, Math.round(Math.abs(n) / 2) + 1)) }, (_, i) => ({
      x: Math.round((Math.random() - 0.5) * 70),
      r: Math.round((Math.random() - 0.5) * 50),
      d: i * 70 + Math.round(Math.random() * 60),
      s: 0.7 + Math.random() * 0.6,
    })),
  )
  return (
    <span className={`rw-burst ${n < 0 ? 'neg' : ''}`} aria-hidden>
      <b className="rw-plus">{fmt(n)}</b>
      {n > 0 &&
        bits.map((b, i) => (
          <i key={i} style={{ '--x': `${b.x}px`, '--r': `${b.r}deg`, '--d': `${b.d}ms`, '--s': b.s } as CSSProperties}>
            <RwIcon name="heart" size={14} />
          </i>
        ))}
    </span>
  )
}

/** Hearts gained since this meter appeared, each shown for a moment. */
function useBursts() {
  const [bursts, setBursts] = useState<{ id: number; n: number }[]>([])
  useEffect(() => {
    meters++
    const off = onReward((o) => {
      if (o.dup || o.gained === 0) return
      const b = { id: nextId++, n: o.gained }
      setBursts((x) => [...x, b].slice(-3))
      window.setTimeout(() => setBursts((x) => x.filter((y) => y.id !== b.id)), 1600)
    })
    return () => {
      meters--
      off()
    }
  }, [])
  return bursts
}

const levelLabel = (l: Level, plain: boolean) => (plain ? l.plain : l.name)

/** The compact affection meter: beside her on wide screens ('column'), and a heart in the dock on phones. */
export function HeartMeter({ variant = 'column' }: { variant?: 'column' | 'dock' }) {
  const r = useRewards()
  const s = useSettings()
  const bursts = useBursts()
  const pr = progressIn(r.hearts)
  const name = levelLabel(pr.level, s.persona === 'plain')
  const title = `${nameOf(s)}’s affection: ${name} (level ${pr.level.n}), ${r.hearts} hearts${pr.next ? `, ${pr.toNext} to ${levelLabel(pr.next, s.persona === 'plain')}` : ''}${r.penance ? '. She’s waiting on a penance.' : ''}`
  const beat = bursts.length > 0
  const inner =
    variant === 'dock' ? (
      <>
        <HeartGauge frac={pr.frac} label={pr.level.n} size={34} className={beat ? 'beat' : ''} />
        {r.penance && <span className="rw-dot" />}
        {bursts.map((b) => (
          <Burst key={b.id} n={b.n} />
        ))}
      </>
    ) : (
      <>
        <span className="rw-meter-heart">
          <HeartGauge frac={pr.frac} label={pr.level.n} size={38} className={beat ? 'beat' : ''} />
          {bursts.map((b) => (
            <Burst key={b.id} n={b.n} />
          ))}
        </span>
        <span className="rw-meter-text">
          <span className="rw-meter-top">
            <strong>{name}</strong>
            <span className="rw-meter-n">{r.hearts} ♥</span>
          </span>
          <span className="rw-track">
            <span style={{ transform: `scaleX(${pr.frac})` }} />
          </span>
          <span className="rw-meter-chips">
            {r.streak >= 2 && (
              <span className="rw-chip flame">
                <RwIcon name="flame" size={13} />
                {r.streak} in a row
              </span>
            )}
            {r.days >= 2 && (
              <span className="rw-chip">
                <RwIcon name="calendar" size={13} />
                {r.days} days
              </span>
            )}
            {r.penance && (
              <span className="rw-chip pout">
                <RwIcon name="pout" size={13} />
                Penance
              </span>
            )}
            {r.streak < 2 && r.days < 2 && !r.penance && pr.next && <span className="rw-chip faint">{pr.toNext} ♥ to next</span>}
          </span>
        </span>
      </>
    )
  const cls = `rw-meter ${variant}`
  // One tap to everything about the two of you.
  return (
    <Link to={HER_PATH} className={cls} title={`${title} Open You & ${nameOf(s)}.`} aria-label={`You & ${nameOf(s)}: ${title}`} data-sfx="soft">
      {inner}
    </Link>
  )
}

// ---------- the moments layer (mounted once in the app shell) ----------

export function RewardMoments() {
  const v = useShow()
  const s = useSettings()
  const nav = useNavigate()
  const r = useRewards()
  const plain = s.persona === 'plain'
  const path = useLocation().pathname
  useEffect(() => {
    if (show.toasts.some((t) => t.action)) setShow({ toasts: show.toasts.filter((t) => !t.action) })
  }, [path])
  const act = (a: Toast['action'], id: number) => {
    dismiss(id)
    const p = getRewards().penance
    if (!p) return
    if (a === 'redo') void startRedo(p, nav)
    if (a === 'write') setShow({ dialog: true })
  }
  return (
    <>
      <div className="rw-toasts" aria-live="polite">
        {v.toasts.map((t) => (
          <div key={t.id} className={`rw-toast ${t.tone}`} role="status" style={{ '--ms': `${t.ms}ms` } as CSSProperties}>
            <span className="rw-toast-ico">
              <RwIcon name={t.icon} size={22} />
            </span>
            <div className="rw-toast-body">
              <div className="rw-toast-head">
                <strong>{t.title}</strong>
                {t.amount !== 0 && <span className={`rw-amt ${t.amount < 0 ? 'neg' : ''}`}>{fmt(t.amount)} ♥</span>}
              </div>
              {t.text && <p>{t.text}</p>}
              {t.note && <p className="rw-toast-note">{t.note}</p>}
              {(t.chips.length > 0 || t.action) && (
                <div className="rw-toast-foot">
                  {t.chips.map((c) => (
                    <span key={c} className="rw-chip">
                      {c}
                    </span>
                  ))}
                  {t.action && r.penance && (
                    <button className="small" onClick={() => act(t.action, t.id)}>
                      {t.action === 'redo' ? 'Redo them now' : 'Write it out'}
                    </button>
                  )}
                </div>
              )}
            </div>
            <button className="rw-x" onClick={() => dismiss(t.id)} aria-label="Dismiss" data-sfx="soft">
              ×
            </button>
            <span className="rw-toast-time" />
          </div>
        ))}
      </div>
      <div className="rw-pops" aria-hidden>
        {v.pops.map((p) => (
          <span key={p.id} className={`rw-pop ${p.n < 0 ? 'neg' : ''}`}>
            {fmt(p.n)} <RwIcon name="heart" size={14} />
          </span>
        ))}
      </div>
      {v.level && (
        <LevelUp
          o={v.level.o}
          text={v.level.text}
          plain={plain}
          me={nameOf(s, v.level.o.girl)}
          onClose={() => setShow({ level: null })}
          onSee={() => {
            setShow({ level: null })
            nav(HER_PATH)
          }}
        />
      )}
      {v.dialog && r.penance && (
        <div className="rw-veil" onClick={(e) => e.target === e.currentTarget && setShow({ dialog: false })}>
          <div className="rw-dialog" role="dialog" aria-label="Your penance">
            <PenanceCard onDone={() => setShow({ dialog: false })} />
            <button className="ghost small rw-close" onClick={() => setShow({ dialog: false })}>
              Later
            </button>
          </div>
        </div>
      )}
    </>
  )
}

/** The big moment: a new level, her line, and what it unlocked. */
function LevelUp({ o, text, plain, me, onClose, onSee }: { o: Outcome; text: string; plain: boolean; me: string; onClose: () => void; onSee: () => void }) {
  const [rays] = useState(() =>
    Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3
      const d = 120 + Math.random() * 70
      return { x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d * 0.8), d: Math.round(Math.random() * 180), s: 0.7 + Math.random() * 0.7 }
    }),
  )
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="rw-veil level" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="rw-levelup" role="dialog" aria-label={`Level ${o.level.n}: ${levelLabel(o.level, plain)}`}>
        <div className="rw-lu-heart">
          {rays.map((r, i) => (
            <i key={i} style={{ '--x': `${r.x}px`, '--y': `${r.y}px`, '--d': `${r.d}ms`, '--s': r.s } as CSSProperties}>
              <RwIcon name="heart" size={16} />
            </i>
          ))}
          <HeartGauge frac={1} label={o.level.n} size={104} className="big" />
        </div>
        <p className="eyebrow">{plain ? 'Level up' : `${me} likes you more`}</p>
        <h2>{levelLabel(o.level, plain)}</h2>
        {text && <p className="rw-lu-line">{text}</p>}
        {o.unlocked.length > 0 && (
          <div className="rw-lu-unlocks">
            <span className="small muted">Unlocked</span>
            <div className="row wrap center-x">
              {o.unlocked.map((u) => (
                <span key={u.id} className="rw-chip gift">
                  <RwIcon name={UNLOCK_ICON[u.id] ?? 'heart'} size={15} />
                  {u.label}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="row wrap center-x rw-lu-actions">
          <button onClick={onClose} autoFocus>
            {plain ? 'Continue' : 'Mm, thank you'}
          </button>
          {o.unlocked.length > 0 && (
            <button className="secondary" onClick={onSee}>
              {o.unlocked.some((u) => u.kind === 'accessory' || u.kind === 'board') ? 'Try them on' : 'See your unlocks'} <span aria-hidden>›</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- penance ----------

const penanceTitle = (p: Penance) =>
  p.kind === 'redo' ? `Fix ${p.goal} of the ones you missed` : p.kind === 'write' ? `Write “${p.term}” three times` : `Get ${p.goal} right in a row`
const penanceHow = (p: Penance, me: string) =>
  p.kind === 'redo'
    ? `Redo the questions you got wrong (${p.why}). Each one you get right counts.`
    : p.kind === 'write'
      ? 'Lines, like at school. Type it out neatly, and read what it means while you do.'
      : `Any practice or board question counts. A miss starts the count again, and ${me} is counting.`

/** The penance she gave you, how far along you are, and how to finish it. `girl`: another girl's penance, shown
 *  without its buttons (it waits until you study with her again). */
export function PenanceCard({ terms, onDone, className = '', girl }: { terms?: Term[]; onDone?: () => void; className?: string; girl?: GirlId }) {
  const s = useSettings()
  const g = girl ?? s.girl
  const r = useRewards(g)
  const nav = useNavigate()
  const [text, setText] = useState('')
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const p = r.penance
  if (!p) return null
  const me = nameOf(s, g)
  const away = g !== s.girl
  // Shown clamped, so a stray count can never read 5/3 or draw more lines than asked for.
  const done = Math.max(0, Math.min(p.goal, p.progress))
  const left = p.goal - done
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const o = rewardEvent('write', { text, voice: 'auto' })
    const m = momentLine(o)
    if (o.typo) {
      sfx.wrong()
      setNote({ text: m?.text ?? 'Not quite. Again.', ok: false })
    } else {
      sfx.right()
      setText('')
      setNote(o.penanceDone ? null : { text: m?.text ?? 'Good.', ok: true })
      if (o.penanceDone) onDone?.()
    }
  }
  return (
    <section className={`card rw-penance ${p.kind} ${className}`}>
      <div className="rw-pen-head">
        <span className="rw-pen-face">
          <RwIcon name="pout" size={30} />
        </span>
        <div className="grow">
          <p className="eyebrow">{s.persona === 'plain' ? 'Review task' : 'Your punishment'}</p>
          <h3>{penanceTitle(p)}</h3>
          <p className="small muted">{penanceHow(p, me)}</p>
        </div>
      </div>
      <div className="rw-pen-steps" aria-label={`${done} of ${p.goal} done`}>
        {Array.from({ length: p.goal }, (_, i) => (
          <span key={i} className={i < done ? 'on' : ''}>
            <RwIcon name="heart" size={16} />
          </span>
        ))}
        <span className="small muted">
          {done}/{p.goal}
          {left > 0 ? ` · ${left} to go` : ''}
        </span>
      </div>
      {p.kind === 'write' && !away && (
        <form className="rw-write" onSubmit={submit}>
          {p.definition && (
            <p className="rw-def">
              <strong>{p.term}</strong>: {p.definition}
            </p>
          )}
          <div className="rw-lines" aria-hidden>
            {Array.from({ length: done }, (_, i) => (
              <span key={i}>{p.term}</span>
            ))}
          </div>
          <div className="row">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Type “${p.term}”`} aria-label={`Type ${p.term}`} autoComplete="off" spellCheck={false} className="grow" />
            <button type="submit" disabled={!text.trim()}>
              Write it
            </button>
          </div>
        </form>
      )}
      {note && <p className={`rw-note ${note.ok ? 'ok' : 'bad'}`}>{note.text}</p>}
      {p.held > 0 && (
        <p className="small muted rw-held">
          <RwIcon name="heart" size={13} /> {me} is holding back {p.held} ♥ until you’re forgiven. You get them back, plus {HEARTS.forgiven}.
        </p>
      )}
      {away ? (
        <p className="small muted rw-pen-away">It waits for you: study with {me} again to work on it.</p>
      ) : (
      <div className="row wrap rw-pen-foot">
        {p.kind === 'redo' && (
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await startRedo(p, nav).finally(() => setBusy(false))
            }}
          >
            Redo them now <span aria-hidden>›</span>
          </button>
        )}
        <button className="ghost small" onClick={() => rewardEvent('swap', { terms, voice: 'auto' })} title="Ask her for a different punishment">
          {p.kind === 'streak' ? 'Something else?' : 'Too hard? Ask for another'}
        </button>
      </div>
      )}
    </section>
  )
}

// ---------- the stamp on your results ----------

/** Her stamp on a good result: a gold star, a heart seal, or her own signature, once unlocked. */
export function ResultStamp({ score }: { score: number | null | undefined }) {
  const r = useRewards()
  const s = useSettings()
  if (score == null || score < 0.7) return null
  const kind = isUnlocked('stamp-signed', r) && score >= 0.9 ? 'signed' : isUnlocked('stamp-heart', r) && score >= 0.8 ? 'heart' : isUnlocked('stamp-star', r) ? 'star' : null
  if (!kind) return null
  return (
    <div className={`rw-stamp ${kind}`} aria-label={kind === 'signed' ? `Signed by ${nameOf(s)}` : kind === 'heart' ? 'Heart seal' : 'Gold star'}>
      {kind === 'signed' ? (
        <>
          <span className="rw-sign">With love,</span>
          <span className="rw-sign name">{nameOf(s)}</span>
          <RwIcon name="heart" size={18} />
        </>
      ) : (
        <RwIcon name={kind === 'heart' ? 'seal' : 'star'} size={54} />
      )}
    </div>
  )
}

// ---------- the Progress page section ----------

function Stat({ icon, value, label, best }: { icon: Icon; value: ReactNode; label: string; best?: string }) {
  return (
    <div className="rw-stat">
      <RwIcon name={icon} size={20} />
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
        {best && <small>{best}</small>}
      </div>
    </div>
  )
}

/** Puts something on, and a separate button to take it off again: one button for both undid itself on a double click. */
function PutOn({ on, off, put, label, worn, takeOff, className = '' }: { on: boolean; put: () => void; off: () => void; label: string; worn: string; takeOff: string; className?: string }) {
  return (
    <span className="rw-put">
      <button className={`swatch ${className} ${on ? 'on' : ''}`} onClick={() => !on && put()} aria-pressed={on}>
        {on ? worn : label}
      </button>
      {on && (
        <button className="ghost small" onClick={off}>
          {takeOff}
        </button>
      )}
    </span>
  )
}

function UnlockTile({ u, r, unlocked }: { u: Unlock; r: RewardState; unlocked: boolean }) {
  const s = useSettings()
  const away = r.girl !== s.girl
  const board = BOARD_UNLOCKS.find((b) => b.unlock === u.id)
  const pets = u.kind === 'pets' ? petPack(u.id === 'pets-1' ? 1 : 2, r.girl) : []
  let extra: ReactNode = null
  if (unlocked && u.kind === 'accessory') {
    const id = u.id as AccessoryId
    const on = isWorn(id, r)
    // Some looks have their own painted one, and it stays: say so rather than claim she put on a second.
    const own = wornOn(lookFor(r.girl, s.persona), [id]).length === 0
    extra = own ? (
      <span className="small muted">This look already has her own</span>
    ) : (
      <PutOn on={on} put={() => setWorn(id, true, r.girl)} off={() => setWorn(id, false, r.girl)} label="Ask her to wear it" worn="✓ She’s wearing it" takeOff="Take it off" />
    )
  } else if (unlocked && board && away) {
    extra = <span className="small muted">On your board while you study with {nameOf(s, r.girl)}</span>
  } else if (unlocked && board) {
    const on = s.boardStyle === board.id
    extra = (
      <PutOn
        on={on}
        put={() => saveSettings({ boardStyle: board.id })}
        off={() => saveSettings({ boardStyle: 'chalk' })}
        label="Use on the board"
        worn="✓ On your board"
        takeOff="Back to chalk"
        className={`sw-${board.id}`}
      />
    )
  } else if (u.kind === 'pets' && pets.length && s.persona !== 'plain') {
    extra = <span className="rw-pets">{pets.map((x) => `“${x}”`).join(' · ')}</span>
  } else if (u.kind === 'stamp' && unlocked) {
    extra = <span className="small muted">On results of {u.id === 'stamp-signed' ? '90' : u.id === 'stamp-heart' ? '80' : '70'}% and up</span>
  }
  return (
    <div className={`rw-unlock ${unlocked ? 'open' : 'shut'}`}>
      <span className="rw-unlock-ico">
        <RwIcon name={unlocked ? (UNLOCK_ICON[u.id] ?? 'heart') : 'lock'} size={22} />
      </span>
      <div className="rw-unlock-body">
        <strong>{u.label}</strong>
        <span className="small muted">{u.note}</span>
        {extra}
      </div>
    </div>
  )
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}

/** The unlocks waiting at a level. */
export const unlocksAt = (n: number) => UNLOCKS.filter((u) => u.level === n)

/** Her big heart, your level and how far to the next one. */
export function AffectionHead({ title, as: H = 'h2', girl }: { title?: string; as?: 'h1' | 'h2'; girl?: GirlId }) {
  const r = useRewards(girl)
  const s = useSettings()
  const plain = s.persona === 'plain'
  const me = nameOf(s, r.girl)
  const pr = progressIn(r.hearts)
  const shown = useCountUp(r.hearts)
  const coming = pr.next ? unlocksAt(pr.next.n) : []
  return (
    <div className="rw-panel-head">
      <div className="rw-big-heart">
        <HeartGauge frac={pr.frac} label={pr.level.n} size={92} />
      </div>
      <div className="grow">
        <p className="eyebrow">{title ?? (plain ? 'Your level' : `${me}’s affection`)}</p>
        <H className="rw-level-name">{levelLabel(pr.level, plain)}</H>
        <p className="muted small rw-sub">
          Level {pr.level.n} of {LEVELS.length} · <strong className="rw-count">{Math.round(shown ?? r.hearts)} ♥</strong>
        </p>
        <div className="rw-track big" role="img" aria-label={`${Math.round(pr.frac * 100)}% of the way to the next level`}>
          <span style={{ transform: `scaleX(${pr.frac})` }} />
        </div>
        <p className="small rw-to-next">
          {pr.next ? (
            <>
              <strong>{pr.toNext} ♥</strong> more to <strong>{levelLabel(pr.next, plain)}</strong>
              {coming.length > 0 && <span className="muted"> · unlocks {coming.map((u) => u.label).join(', ')}</span>}
            </>
          ) : (
            'The top level. Everything is unlocked.'
          )}
        </p>
      </div>
    </div>
  )
}

/** Answer streak, study-day streak and times forgiven. */
export function StreakStats({ girl }: { girl?: GirlId } = {}) {
  const r = useRewards(girl)
  return (
    <div className="rw-stats">
      <Stat icon="flame" value={r.streak} label="right in a row" best={`best ${r.bestStreak}`} />
      <Stat icon="calendar" value={r.days} label={r.days === 1 ? 'day studied' : 'days in a row'} best={`best ${r.bestDays}`} />
      <Stat icon="heart" value={r.forgiven} label={r.forgiven === 1 ? 'time forgiven' : 'times forgiven'} />
    </div>
  )
}

/** How hearts are earned (and lost for a while). */
export function HowToWin({ open = false, girl }: { open?: boolean; girl?: GirlId }) {
  const s = useSettings()
  const plain = s.persona === 'plain'
  const me = nameOf(s, girl)
  return (
    <details className="rw-how" open={open}>
      <summary>How to win {plain ? 'levels' : 'her heart'}</summary>
      <ul className="small">
        <li>Right answer in practice or a lesson check: +{HEARTS.right} ♥ (flashcard you know: +{HEARTS.card})</li>
        <li>Answer streaks: bonus hearts at 3, 5, 10 and every 5 after</li>
        <li>Finish a lesson: +{HEARTS.lesson} ♥. Clear a flashcard deck: +{HEARTS.deck} ♥</li>
        <li>
          Results: 90%+ gives +{HEARTS.band['90']} ♥ (perfect +{HEARTS.perfect}), 70%+ gives +{HEARTS.band['70']}, 50%+ gives +{HEARTS.band['50']}. Exams also pay +
          {HEARTS.examRight} per right answer
        </li>
        <li>Study every day: +3 ♥ on the first day, up to +10 when you keep a streak going</li>
        <li>Below 50%, or 3 wrong in a row, and {plain ? 'you get a short review task' : `${me} gives you a teasing punishment`}. Finish it to get your hearts back, plus a bonus</li>
      </ul>
    </details>
  )
}

/** The hearts you earned lately, and what for. */
export function HeartLog({ limit = 6, empty, girl }: { limit?: number; empty?: ReactNode; girl?: GirlId }) {
  const r = useRewards(girl)
  if (!r.log.length) return empty ? <>{empty}</> : null
  return (
    <div className="rw-log">
      <ul>
        {r.log.slice(0, limit).map((e, i) => (
          <li key={`${e.at}-${i}`}>
            <span className="grow">{e.text}</span>
            <span className={`rw-amt ${e.hearts < 0 ? 'neg' : ''}`}>{e.hearts ? `${fmt(e.hearts)} ♥` : ''}</span>
            <small className="muted">{ago(e.at)}</small>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Every level and what it unlocks, marked got / next / locked, with the unlocked things usable right there. */
export function UnlockLevels({ girl }: { girl?: GirlId } = {}) {
  const r = useRewards(girl)
  const s = useSettings()
  const plain = s.persona === 'plain'
  const pr = progressIn(r.hearts)
  return (
    <div className="rw-levels">
      {LEVELS.filter((l) => l.n > 1).map((l) => {
        const open = pr.level.n >= l.n
        const next = pr.next?.n === l.n
        const status = open ? 'got' : next ? 'next' : 'locked'
        return (
          <div key={l.n} className={`rw-level ${open ? 'open' : 'shut'} is-${status}`}>
            <div className="rw-level-head">
              <HeartGauge frac={open ? 1 : next ? pr.frac : 0} label={l.n} size={26} />
              <strong>{levelLabel(l, plain)}</strong>
              <span className={`rw-badge ${status}`}>{open ? 'Got it' : next ? `Next · ${pr.toNext} ♥ to go` : `Locked · at ${l.at} ♥`}</span>
            </div>
            <div className="rw-level-items">
              {unlocksAt(l.n).map((u) => (
                <UnlockTile key={u.id} u={u} r={r} unlocked={open} />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** A compact card about the two of you, with one tap to the full page (on the Progress tab). */
export function RelationshipCard() {
  const r = useRewards()
  const s = useSettings()
  const plain = s.persona === 'plain'
  const me = nameOf(s)
  const pr = progressIn(r.hearts)
  return (
    <section className="card rw-rel-card">
      <HeartGauge frac={pr.frac} label={pr.level.n} size={56} />
      <div className="grow rw-rel-text">
        <p className="eyebrow">You &amp; {me}</p>
        <strong className="rw-rel-level">{levelLabel(pr.level, plain)}</strong>
        <span className="rw-track">
          <span style={{ transform: `scaleX(${pr.frac})` }} />
        </span>
        <span className="small muted">
          {r.hearts} ♥{pr.next ? ` · ${pr.toNext} more to ${levelLabel(pr.next, plain)}` : ' · top level'}
          {r.penance ? ` · ${plain ? 'a review task is waiting' : 'a punishment is waiting'}` : ''}
        </span>
      </div>
      <Link className="btn secondary small rw-rel-go" to={HER_PATH} data-sfx="page">
        {plain ? 'Levels and unlocks' : 'Open'} <span aria-hidden>›</span>
      </Link>
    </section>
  )
}

/** Her affection, in full: level, hearts, streaks, the penance (if any), unlocks and what you did lately. */
export function RewardsPanel({ terms }: { terms?: Term[] }) {
  const r = useRewards()
  const s = useSettings()
  const plain = s.persona === 'plain'
  const me = nameOf(s)
  return (
    <>
      <section className="card rw-panel">
        <AffectionHead />
        <StreakStats />
        <HowToWin />
        {r.log.length > 0 && (
          <>
            <p className="menu-h">Lately</p>
            <HeartLog />
          </>
        )}
      </section>

      {r.penance && <PenanceCard terms={terms} />}

      <section className="card rw-unlocks">
        <h2>Unlocks</h2>
        <p className="muted small">
          {plain ? 'Earn levels to unlock new looks.' : `The closer you get, the more ${me} shows you. All cosmetic: new names, greetings, board looks, stamps, and things she wears.`}
        </p>
        <UnlockLevels />
      </section>
    </>
  )
}
