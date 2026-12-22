// The focus session in the app: kept in localStorage (so a reload carries on where you were), moved on by a ticker
// that keeps running on every page, and what happens when a phase ends: a soft chime, focus minutes for today,
// hearts, her one line on a break, and the study sound dipping for the break.
import { useSyncExternalStore } from 'react'
import { uid } from './db'
import {
  advance,
  credit,
  EMPTY_STATS,
  type FocusEvent,
  type FocusSession,
  type FocusStats,
  type FocusTask,
  focusHearts,
  isBreak,
  newSession,
  parseSession,
  pause as pauseS,
  resume as resumeS,
  type Rhythm,
  type RhythmId,
  RHYTHMS,
  customRhythm,
  skip as skipS,
  startRound as startRoundS,
  stop as stopS,
} from './focus'
import { focusLine } from './focusLines'
import { duckNoise } from './noise'
import { rewardEvent } from './rewards'
import { getSettings } from './settings'
import { audioOut } from './sfx'
import { companionNow, say, setMood, stopSpeaking } from './voice'

const SESSION_KEY = 'swgm.focus.session'
const STATS_KEY = 'swgm.focus.stats'
const PREFS_KEY = 'swgm.focus.prefs'

/** How loud the study sound plays during a break (1 = as set). */
const BREAK_DUCK = 0.3

// ---------- your last choices (this device) ----------

export interface FocusPrefs {
  rhythm: RhythmId
  custom: { focus: number; short: number; long: number }
  auto: boolean
}
const PREFS_DEFAULT: FocusPrefs = { rhythm: 'r25', custom: { focus: 40, short: 8, long: 20 }, auto: false }

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
function write(key: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* storage off inside some frames: it lasts until reload */
  }
}

export function rhythmOf(p: FocusPrefs): Rhythm {
  if (p.rhythm === 'custom') return customRhythm(p.custom.focus, p.custom.short, p.custom.long)
  const r = RHYTHMS.find((x) => x.id === p.rhythm) ?? RHYTHMS[0]
  return { id: r.id, focus: r.focus, short: r.short, long: r.long, every: r.every }
}

// ---------- the store ----------

/** How the session you just stopped went (shown until you start another). */
export interface FocusSummary {
  rounds: number
  focusMs: number
  task: FocusTask | null
}

export interface FocusState {
  session: FocusSession | null
  stats: FocusStats
  prefs: FocusPrefs
  summary: FocusSummary | null
  /** The last phase change (for the page to react to). */
  last: FocusEvent | null
}

function loadStats(): FocusStats {
  const raw = read<FocusStats>(STATS_KEY)
  return raw && raw.days && typeof raw.days === 'object' ? { days: { ...raw.days } } : EMPTY_STATS
}
function loadPrefs(): FocusPrefs {
  const raw = read<Partial<FocusPrefs>>(PREFS_KEY) ?? {}
  return { ...PREFS_DEFAULT, ...raw, custom: { ...PREFS_DEFAULT.custom, ...(raw.custom ?? {}) } }
}

let state: FocusState = {
  session: parseSession(read(SESSION_KEY), Date.now()),
  stats: loadStats(),
  prefs: loadPrefs(),
  summary: null,
  last: null,
}
const subs = new Set<() => void>()

function set(patch: Partial<FocusState>) {
  state = { ...state, ...patch }
  if ('session' in patch) write(SESSION_KEY, state.session)
  if ('stats' in patch) write(STATS_KEY, state.stats)
  if ('prefs' in patch) write(PREFS_KEY, state.prefs)
  subs.forEach((f) => f())
  schedule()
}
function subscribe(cb: () => void) {
  subs.add(cb)
  return () => subs.delete(cb)
}
export function useFocus(): FocusState {
  return useSyncExternalStore(subscribe, () => state)
}
export const focusNow = () => state

export function saveFocusPrefs(patch: Partial<FocusPrefs>) {
  set({ prefs: { ...state.prefs, ...patch } })
}

// ---------- sounds ----------

/** A soft three-note chime at the end of each phase: rising into a break, falling back into focus. It plays even with
 *  button sounds off (it is the timer's alarm), at the effects volume. */
function chime(up: boolean) {
  const a = audioOut()
  if (!a) return
  const { ctx, master } = a
  const v = Math.max(0.35, getSettings().sfxVolume)
  const notes = up ? [659.25, 830.61, 987.77] : [987.77, 830.61, 659.25]
  notes.forEach((f, i) => {
    for (const [mult, peak, decay] of [
      [1, 0.09, 1.6],
      [2.01, 0.025, 0.8],
      [3.02, 0.01, 0.5],
    ]) {
      const t = ctx.currentTime + i * 0.22
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f * mult
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(peak * v, t + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay)
      o.connect(g).connect(master)
      o.start(t)
      o.stop(t + decay + 0.05)
    }
  })
}

/** The study sound follows the phase: full while you focus, dipped on a break. */
function syncDuck(s: FocusSession | null) {
  duckNoise(s && isBreak(s.phase) ? BREAK_DUCK : 1)
}

// ---------- what happens when phases end ----------

/** Her line, without talking over a lesson she's reading. */
function speak(text: string, mood: Parameters<typeof setMood>[0]) {
  const busy = companionNow().speaking
  void say(text, { mood, speak: !busy })
}

function handle(events: FocusEvent[], s: FocusSession) {
  if (!events.length) return
  let stats = state.stats
  for (const e of events) {
    if (e.kind !== 'focusDone') continue
    stats = credit(stats, e.at, e.ms)
    if (focusHearts(e.ms) > 0) rewardEvent('focus', { id: `${s.id}:${e.round}`, minutes: Math.round(e.ms / 60_000), voice: 'caller' })
  }
  const last = events[events.length - 1]
  set({ session: s, stats, last })
  syncDuck(s)
  if (last.kind === 'focusDone') {
    chime(true)
    if (s.phase === 'long') speak(focusLine('long'), 'proud')
    else speak(focusLine('break'), Math.random() < 0.5 ? 'wink' : 'gentle')
  } else if (!last.skipped) {
    chime(false)
    speak(focusLine('back'), 'tease')
  }
}

/** Moves the running session on (called every second, and when the tab comes back). */
export function tick(now = Date.now()) {
  const s = state.session
  if (!s) return
  const a = advance(s, now)
  if (a.events.length) handle(a.events, a.s)
}

// ---------- actions ----------

export function startFocus(task: FocusTask | null, now = Date.now()) {
  const p = state.prefs
  const s = newSession({ id: uid(), rhythm: rhythmOf(p), task, auto: p.auto, now })
  set({ session: s, summary: null, last: null })
  syncDuck(s)
  stopSpeaking()
  void say(focusLine('start'), { mood: 'gentle', speak: !getSettings().muted })
}
export function pauseFocus(now = Date.now()) {
  tick(now)
  if (state.session) set({ session: pauseS(state.session, now) })
}
export function resumeFocus(now = Date.now()) {
  if (state.session) set({ session: resumeS(state.session, now) })
}
export function startNextRound(now = Date.now()) {
  if (!state.session) return
  const s = startRoundS(state.session, now)
  set({ session: s })
  syncDuck(s)
}
export function skipPhase(now = Date.now()) {
  const s = state.session
  if (!s) return
  const before = advance(s, now).s.phase
  const a = skipS(s, now)
  if (a.events.length) handle(a.events, a.s)
  else {
    set({ session: a.s })
    syncDuck(a.s)
  }
  // Ending a break early drops you straight into focus: she goes quiet.
  if (before !== 'focus' && a.s.phase === 'focus') setMood('gentle')
}
export function stopFocus(now = Date.now()) {
  const s = state.session
  if (!s) return
  const a = stopS(s, now)
  let stats = state.stats
  for (const e of a.events) {
    if (e.kind !== 'focusDone') continue
    stats = credit(stats, e.at, e.ms)
    if (focusHearts(e.ms) > 0) rewardEvent('focus', { id: `${s.id}:${e.round}`, minutes: Math.round(e.ms / 60_000), voice: 'caller' })
  }
  const summary: FocusSummary = { rounds: a.s.rounds, focusMs: a.s.focusMs, task: s.task }
  set({ session: null, stats, summary, last: null })
  syncDuck(null)
  if (summary.focusMs >= 60_000) speak(focusLine('done', { n: summary.rounds || 1 }), 'proud')
}
export function clearSummary() {
  set({ summary: null })
}

// ---------- the ticker ----------

let timer = 0
/** Ticks every second while a session runs (and not while paused or waiting for you), so the end of a phase is caught
 *  on time; hidden tabs tick slower, and coming back catches up at once. */
function schedule() {
  const s = state.session
  const live = !!s && s.phase !== 'ready' && s.pausedAt == null
  if (live && !timer) timer = window.setInterval(() => tick(), 1000)
  else if (!live && timer) {
    window.clearInterval(timer)
    timer = 0
  }
}
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick()
  })
  window.addEventListener('focus', () => tick())
  window.addEventListener('pageshow', () => tick())
  // A session restored after a reload: catch up now, put the sound right, and keep ticking.
  window.setTimeout(() => {
    tick()
    syncDuck(state.session)
    schedule()
  }, 0)
}
