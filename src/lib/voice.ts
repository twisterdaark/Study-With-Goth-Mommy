import { useEffect, useState, useSyncExternalStore } from 'react'
import { getDictation, inClaude, type Tts, useAgain } from './claude'
import { GIRLS, type GirlId } from './girls'
import { line, type LineKey } from './lines'
import { clampRate, getSettings, saveSettings, voiceOf } from './settings'

// ---------- Mommy's speech bubble, voice and lip-sync ----------

export type Mood =
  | 'idle'
  | 'speaking'
  | 'thinking'
  | 'proud'
  | 'gentle'
  | 'happy'
  | 'tease'
  | 'surprised'
  | 'sad'
  | 'pout'
  | 'blush'
  | 'smug'
  | 'wink'
  | 'love'
  | 'kiss'
  | 'sleepy'
  | 'excited'
  | 'stern'
/** Where her voice comes from in this window. */
export type VoiceKind = 'loading' | 'claude' | 'device' | 'none'

interface Companion {
  line: string
  mood: Mood
  speaking: boolean
  voice: VoiceKind
  /** True when she can be heard (Claude's voice, or the device voice the viewer chose). */
  voiceAvailable: boolean
  /** Claude's voice isn't offered here, but this browser has its own voices to fall back on. */
  deviceVoiceAvailable: boolean
  /** Why Claude's voice is off, in words for the viewer. */
  voiceNote: string
  /** A short reaction shown above her head ("Mm~", "Hmm...") and when it appeared. */
  emote: { text: string; at: number } | null
  /** Bumped on every poke, so the rig can bounce. */
  pokes: number
}
let state: Companion = {
  line: '',
  mood: 'idle',
  speaking: false,
  voice: 'loading',
  voiceAvailable: false,
  deviceVoiceAvailable: false,
  voiceNote: '',
  emote: null,
  pokes: 0,
}
const subs = new Set<() => void>()
const set = (p: Partial<Companion>) => {
  state = { ...state, ...p }
  state.voiceAvailable = state.voice === 'claude' || state.voice === 'device'
  subs.forEach((s) => s())
}
export function useCompanion(): Companion {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => state,
  )
}
export const companionNow = () => state

// --- lip-sync: what letter she is on right now ---
const lip = { lines: [] as string[], line: 0, ms: 0, stamp: 0, start: 0, rate: 1, devText: '', devChar: -1, pos: false }
/** Letters per second at pace 1 (Claude's voices are close to this). */
const CPS = 14.5

export type MouthShape = 'rest' | 'a' | 'e' | 'o' | 'm'
/** How open her mouth should be at time `t` (performance.now()), and its shape. */
export function mouthNow(t = performance.now()): { open: number; shape: MouthShape } {
  if (!state.speaking) return { open: 0, shape: 'rest' }
  let text = ''
  let idx = 0
  if (state.voice === 'device' && lip.devChar >= 0) {
    text = lip.devText
    idx = lip.devChar + Math.floor(((t - lip.stamp) / 1000) * CPS * lip.rate)
  } else {
    text = lip.lines[lip.line] ?? lip.lines[0] ?? ''
    const ms = lip.stamp ? lip.ms + Math.min(400, t - lip.stamp) : t - lip.start
    idx = Math.floor((ms / 1000) * CPS * lip.rate)
  }
  const ch = (text[idx] ?? ' ').toLowerCase()
  // a little natural wobble so long vowels don't freeze
  const w = 0.85 + 0.15 * Math.sin(t / 45)
  if ('ah'.includes(ch)) return { open: 0.95 * w, shape: 'a' }
  if ('eiy'.includes(ch)) return { open: 0.6 * w, shape: 'e' }
  if ('ouwq'.includes(ch)) return { open: 0.75 * w, shape: 'o' }
  if ('mbp'.includes(ch)) return { open: 0, shape: 'm' }
  if ('fv'.includes(ch)) return { open: 0.25, shape: 'e' }
  if (/[a-z0-9]/.test(ch)) return { open: 0.4 * w, shape: 'e' }
  if (ch === ' ') return { open: 0.12, shape: 'rest' }
  return { open: 0, shape: 'rest' }
}

// --- Claude's voice ---
// One fixed voice: the source (Claude's voice or the device's) is settled before she first speaks and then kept for
// the session, so she never changes voice halfway through. Only female voices are ever used.
let tts: Tts | null = null
/** The viewer turned reading aloud off for this app: no voice of any kind until they allow it again. */
let denied = false
/** The source she has spoken with this session. Once set, it doesn't change by itself. */
let locked: 'claude' | 'device' | null = null
function deny() {
  denied = true
  stopAll()
  set({ voice: 'none', speaking: false, deviceVoiceAvailable: false, voiceNote: 'Reading aloud is turned off for this app in its Permissions menu.' })
}
function attachTts(t: Tts) {
  tts = t
  t.onState(({ state: st, reason }) => {
    // Speech from the device voice reports through its own events.
    if (state.voice !== 'claude') return
    const speaking = st === 'speaking' || st === 'starting'
    set({ speaking, mood: speaking ? (state.mood === 'idle' ? 'speaking' : state.mood) : state.mood === 'speaking' ? 'idle' : state.mood })
    if (!speaking && reason === 'not_granted') deny()
    else if (!speaking && reason === 'unavailable') set({ voiceNote: "Claude's voice isn't available just now." })
  })
  t.onLine?.(({ line }) => {
    claudeLine?.(line)
    lip.ms = 0
    lip.stamp = performance.now()
  })
  t.onPosition?.(({ ms }) => {
    lip.ms = ms
    lip.stamp = performance.now()
    if (ms > 0) lip.pos = true
  })
}
function deviceNote() {
  return inClaude
    ? "Claude's voice isn't offered in this window. It works in Chrome or Edge at claude.ai, and in the main window of an up-to-date Claude desktop app (not a popped-out window)."
    : "Claude's voice only works when the app is opened inside Claude."
}
async function loadTts() {
  const t = await useAgain<Tts>('tts')
  if (denied) return
  if (t && t !== tts) attachTts(t)
  // Claude's voice wins, unless she has already spoken in the device voice this session.
  if (t && locked !== 'device') {
    set({ voice: 'claude', voiceNote: '' })
    return
  }
  if (!t) {
    const device = typeof speechSynthesis !== 'undefined'
    set({ voice: device && getSettings().deviceVoice ? 'device' : 'none', deviceVoiceAvailable: device, voiceNote: deviceNote() })
  }
}
/** Settles once the voice source is known (the first load, and the second ask after the first click). */
let settled: Promise<void> = loadTts()
let retrying = false
// Ask once more after the first click: some windows only offer the voice after the page has been used.
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    () => {
      if (state.voice === 'claude') return
      retrying = true
      settled = loadTts().finally(() => {
        retrying = false
      })
    },
    { once: true, capture: true },
  )
}

// --- the device's own voice (only when the viewer turns it on, and only a female one) ---
const FEMALE =
  /female|woman|zira|aria|jenny|sonia|libby|hazel|susan|heera|linda|catherine|natasha|clara|emma|ava\b|michelle|\bana\b|jane|nancy|sara\b|samantha|victoria|karen|moira|tessa|fiona|allison|serena|kate\b|veena|joanna|salli|kimberly|ivy|kendra|\bamy\b|olivia|elsa|maisie|abbi|bella|hollie|mia\b|google us english/i
const MALE =
  /\bmale\b|david|mark\b|george|\bguy\b|ryan|christopher|eric\b|roger|steffan|brian|andrew|daniel|\balex\b|fred\b|\btom\b|james|william|liam|thomas|oliver|arthur|aaron|gordon|rishi|reed|ralph|albert|junior|bruce|\blee\b|ravi|sean|connor|mitchell|prabhat|matthew|justin|joey|kevin|russell|\bmale voice/i
let devVoice: SpeechSynthesisVoice | null = null
let devFor: GirlId | null = null
const allVoices = () => (typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices())
function femaleVoices(): SpeechSynthesisVoice[] {
  return allVoices().filter((v) => v.lang.toLowerCase().startsWith('en') && FEMALE.test(v.name) && !MALE.test(v.name))
}
/** The device's English voices that aren't known to be male, for picking by hand. */
export function deviceVoiceChoices(): { name: string; lang: string; female: boolean }[] {
  return allVoices()
    .filter((v) => v.lang.toLowerCase().startsWith('en') && !MALE.test(v.name))
    .map((v) => ({ name: v.name, lang: v.lang, female: FEMALE.test(v.name) }))
    .sort((a, b) => Number(b.female) - Number(a.female) || a.name.localeCompare(b.name))
}
/** What the device offers, for the sound check in Settings. */
export function deviceVoiceReport() {
  const all = allVoices()
  return { total: all.length, english: all.filter((v) => v.lang.toLowerCase().startsWith('en')).length, female: femaleVoices().length, chosen: devVoice?.name ?? '' }
}
function pickDeviceVoice(girl: GirlId): SpeechSynthesisVoice | null {
  const own = getSettings().deviceVoiceName
  if (own) {
    const v = allVoices().find((x) => x.name === own)
    if (v) return v
  }
  const vs = femaleVoices()
  if (!vs.length) return null
  // Natural (online) voices sound far better on Edge and Windows 11.
  const natural = vs.filter((v) => /natural|online|neural/i.test(v.name))
  for (const pool of [natural, vs])
    for (const re of GIRLS[girl].deviceVoices) {
      const v = pool.find((x) => re.test(x.name))
      if (v) return v
    }
  return natural[0] ?? vs[0]
}
/** The device voice for the current girl, chosen once and then kept, so it never changes mid-session. */
async function deviceVoiceFor(girl: GirlId): Promise<SpeechSynthesisVoice | null> {
  if (devVoice && devFor === girl) return devVoice
  let v = pickDeviceVoice(girl)
  if (!v && typeof speechSynthesis !== 'undefined') {
    // The list of voices often arrives a moment after the page loads.
    await new Promise<void>((res) => {
      const done = () => {
        speechSynthesis.removeEventListener?.('voiceschanged', done)
        res()
      }
      speechSynthesis.addEventListener?.('voiceschanged', done)
      setTimeout(done, 1500)
    })
    v = pickDeviceVoice(girl)
  }
  devVoice = v
  devFor = girl
  if (!v) set({ voiceNote: "This device has no female English voice to fall back on, so she'll stay quiet here." })
  return v
}
/** Use a device voice you picked yourself ('' to let her pick). */
export function chooseDeviceVoice(name: string) {
  saveSettings({ deviceVoiceName: name })
  devVoice = null
  devFor = null
}
/** Turn the device-voice fallback on or off (only used when Claude's voice isn't offered). */
export function setDeviceVoice(on: boolean) {
  saveSettings({ deviceVoice: on })
  if (state.voice === 'claude' || denied) return
  if (!on) stopAll()
  set({ voice: on && state.deviceVoiceAvailable ? 'device' : 'none' })
}

/** Silence both engines, so two voices can never overlap. */
function stopAll() {
  tts?.stop().catch(() => {})
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
}

/** Markdown and LaTeX read badly aloud: keep the words. */
export function speakable(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' (see the code on screen) ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' (see the formula on screen) ')
    .replace(/\$([^$\n]+)\$/g, (_, m: string) => m.replace(/\\[a-z]+/gi, ' ').replace(/[{}^_]/g, ' '))
    .replace(/^\s*\|.*\|\s*$/gm, '')
    .replace(/!\[[^\]]*]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Lines of a few sentences each (at most ~450 letters). Short lines start sooner, and if one fails the reading
 * can pick up again from the next one.
 */
export function toLines(text: string, max = 450): string[] {
  const out: string[] = []
  for (const para of text.split(/\n\s*\n/)) {
    const p = para.replace(/\s+/g, ' ').trim()
    if (!p) continue
    const sentences = p.match(/[^.!?]+(?:[.!?]+["”’)\]]*|$)\s*/g) ?? [p]
    let cur = ''
    for (let sen of sentences) {
      sen = sen.trim()
      while (sen.length > max) {
        const cut = sen.lastIndexOf(', ', max)
        const at = cut > 120 ? cut + 1 : max
        if (cur) out.push(cur), (cur = '')
        out.push(sen.slice(0, at).trim())
        sen = sen.slice(at).trim()
      }
      if (cur && cur.length + sen.length + 1 > max) {
        out.push(cur)
        cur = ''
      }
      cur = cur ? `${cur} ${sen}` : sen
    }
    if (cur) out.push(cur)
  }
  return out.slice(0, 99)
}

// --- her little sounds ---
export type MurmurKind = 'thinking' | 'pleased' | 'tease' | 'comfort' | 'greet' | 'poke' | 'reading'
const MURMUR_LINE: Record<MurmurKind, LineKey> = {
  thinking: 'thinking',
  pleased: 'pleased',
  tease: 'tease',
  comfort: 'comfort',
  greet: 'welcomeBack',
  poke: 'pokeBody',
  reading: 'reading',
}
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/** Show a short reaction above her head and, if her voice is on, say it. */
export function murmur(kind: MurmurKind | LineKey, mood?: Mood, opts: { speak?: boolean } = {}) {
  const text = line((MURMUR_LINE as Record<string, LineKey>)[kind] ?? (kind as LineKey))
  set({ emote: { text, at: Date.now() }, ...(mood ? { mood } : {}) })
  const s = getSettings()
  // A little sound may cut off another little sound (so taps feel instant), never a lesson or an answer.
  if (opts.speak === false || !s.murmurs || s.muted || !state.voiceAvailable) return
  // Taps in quick succession: the words still pop up, but she only says one every second or so.
  const now = performance.now()
  if (now - lastShort < 900) return
  lastShort = now
  voiceShort(text)
}

let lastShort = 0
const pokeTimes: number[] = []
/** She reacts when you click or tap her. Poke her too often and she tells you off. */
export function poke(where: 'head' | 'body' | 'hand') {
  const now = Date.now()
  pokeTimes.push(now)
  while (pokeTimes.length && now - pokeTimes[0] > 6000) pokeTimes.shift()
  set({ pokes: state.pokes + 1 })
  if (pokeTimes.length >= 6) {
    pokeTimes.length = 0
    murmur('pokeSpam', 'pout')
    return
  }
  const moods: Mood[] = where === 'head' ? ['happy', 'blush', 'tease'] : where === 'hand' ? ['happy', 'wink'] : ['tease', 'surprised', 'blush', 'smug']
  murmur(where === 'head' ? 'pokeHead' : where === 'hand' ? 'pokeHand' : 'pokeBody', pick(moods))
}

// ---------- the reading engine ----------
// Everything she says goes through one reading at a time: a list of lines, spoken in her one voice (Claude's or the
// device's), or, when she can't be heard, played silently at speaking pace so lessons still move along with
// captions. Readings can be paused, resumed and stopped; a line that fails is skipped silently, never retried in
// another voice.

export interface ReadingLine {
  id: string
  text: string
}
/** 'blocked': the browser wants a tap before she may speak (nothing was said). */
export type ReadingEnd = 'done' | 'stopped' | 'blocked'
export interface Reading {
  readonly lines: ReadingLine[]
  /** Resolves when every line has been said ('done') or the reading was stopped or replaced. */
  done: Promise<ReadingEnd>
  pause(): void
  resume(): void
  stop(): void
  isPaused(): boolean
}
interface Live {
  lines: ReadingLine[]
  index: number
  /** When the current line started, and how much of it was heard before a pause (ms of speech). */
  lineStart: number
  heard: number
  paused: boolean
  mode: 'claude' | 'device' | 'silent'
  kind: 'short' | 'long'
  onLine?: (id: string, index: number) => void
  finish: (e: ReadingEnd) => void
  timer?: number
}
let live: Live | null = null
let gen = 0

function rateNow() {
  return clampRate(getSettings().rate)
}
/** How long a line takes at speaking pace, for silent playback. */
export function lineMs(text: string, rate = rateNow()) {
  return Math.max(1400, (text.length / (CPS * rate)) * 1000 + 350)
}

/**
 * Where the current reading is: which line, and roughly how many letters of it have been said. `heard` is true once
 * her voice has really started on this line (captions only light words up then); `mode` 'silent' means no voice is
 * playing at all (muted, not offered here, or it failed).
 */
export function readingProgress(t = performance.now()): { id: string; index: number; chars: number; heard: boolean; mode: 'claude' | 'device' | 'silent' } | null {
  if (!live) return null
  const l = live.lines[live.index]
  if (!l) return null
  const mode = live.mode
  const at = (ms: number) => Math.floor((ms / 1000) * CPS * rateNow())
  if (mode === 'claude') {
    // Only count what has actually played: with position reports, wait for the first one; without them, run from
    // the moment the line's audio started.
    const withPos = !!tts?.onPosition
    if (!lip.stamp || (withPos && !lip.pos)) return { id: l.id, index: live.index, chars: 0, heard: false, mode }
    const ms = withPos ? lip.ms + Math.min(400, t - lip.stamp) : t - lip.stamp
    return { id: l.id, index: live.index, chars: at(live.paused ? lip.ms : ms), heard: true, mode }
  }
  if (mode === 'device') {
    if (lip.devChar < 0) return { id: l.id, index: live.index, chars: 0, heard: false, mode }
    return { id: l.id, index: live.index, chars: lip.devChar + Math.floor(((t - lip.stamp) / 1000) * CPS * lip.rate), heard: true, mode }
  }
  let ms = live.heard
  if (!live.paused) ms += t - live.lineStart
  return { id: l.id, index: live.index, chars: at(ms), heard: false, mode }
}

function enterLine(r: Live, i: number) {
  r.index = i
  r.lineStart = performance.now()
  r.heard = 0
  lip.line = i
  lip.ms = 0
  lip.pos = false
  lip.stamp = r.mode === 'claude' ? 0 : performance.now()
  lip.start = performance.now()
  const l = r.lines[i]
  if (l) r.onLine?.(l.id, i)
}

function endReading(r: Live, e: ReadingEnd) {
  if (r.timer) window.clearTimeout(r.timer)
  if (live === r) {
    live = null
    set({ speaking: false, mood: state.mood === 'speaking' ? 'idle' : state.mood })
  }
  r.finish(e)
}

/** Silent playback from line i: captions and the board move at speaking pace. */
function playSilent(r: Live, from: number, my: number) {
  r.mode = 'silent'
  set({ speaking: false })
  const step = (i: number) => {
    if (my !== gen) return
    if (i >= r.lines.length) return endReading(r, 'done')
    enterLine(r, i)
    const wait = () => {
      if (my !== gen) return
      if (r.paused) {
        r.timer = window.setTimeout(wait, 120)
        return
      }
      const left = lineMs(r.lines[i].text) - r.heard - (performance.now() - r.lineStart)
      if (left <= 0) step(i + 1)
      else r.timer = window.setTimeout(wait, Math.min(left, 200))
    }
    wait()
  }
  step(from)
}

async function playClaude(r: Live, from: number, my: number) {
  r.mode = 'claude'
  locked = 'claude'
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  const s = getSettings()
  const voice = voiceOf(s)
  const rest = r.lines.slice(from)
  claudeLine = (n) => {
    if (my === gen) enterLine(r, from + n)
  }
  enterLine(r, from)
  try {
    await tts!.speak(rest.map((l) => ({ text: l.text, voice, rate: clampRate(s.rate), language: 'en', id: l.id })))
    if (my === gen) endReading(r, 'done')
  } catch (e) {
    if (my !== gen) return
    const err = e as { code?: string; reason?: string }
    if (err?.code === 'not_granted') {
      deny()
      return playSilent(r, r.index, my)
    }
    if (err?.code === 'stopped' && (err.reason === 'stopped' || err.reason === 'replaced')) return endReading(r, 'stopped')
    if (err?.code === 'no_gesture') return endReading(r, 'blocked')
    if (err?.code === 'stopped' && err.reason === 'viewer_stopped') {
      // They pressed Claude's own Stop: respect it, and let the reading finish silently (paused).
      r.paused = true
      set({ voiceNote: '' })
      return playSilent(r, r.index, my)
    }
    // Rate limits, a network hiccup, a busy microphone: carry on silently from where she was, so nothing is lost.
    set({ voiceNote: `Claude's voice stopped working just now (${err?.code ?? 'error'}${err?.reason ? `: ${err.reason}` : ''}). Lessons carry on with captions.` })
    set({ emote: { text: err?.code === 'rate_limited' ? '(I need a breather. Reading on silently.)' : '(My voice cut out. Reading on silently.)', at: Date.now() } })
    playSilent(r, Math.min(r.index + 1, r.lines.length), my)
  }
}
/** Claude's onLine, routed to the reading under way (line numbers count from the call's first line). */
let claudeLine: ((n: number) => void) | null = null

async function playDevice(r: Live, from: number, my: number) {
  r.mode = 'device'
  locked = 'device'
  tts?.stop().catch(() => {})
  const s = getSettings()
  const voice = await deviceVoiceFor(s.girl)
  if (my !== gen) return
  if (!voice) return playSilent(r, from, my)
  speechSynthesis.cancel()
  const next = (i: number) => {
    if (my !== gen) return
    if (i >= r.lines.length) return endReading(r, 'done')
    const text = r.lines[i].text
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.pitch = GIRLS[s.girl].pitch
    u.volume = Math.max(0, Math.min(1, s.voiceVolume * s.masterVolume))
    u.rate = Math.max(0.6, Math.min(1.4, s.rate * 0.95))
    enterLine(r, i)
    lip.devText = text
    lip.devChar = -1
    lip.rate = u.rate
    u.onstart = () => {
      if (lip.devChar < 0) lip.devChar = 0
      lip.stamp = performance.now()
    }
    u.onboundary = (e) => {
      lip.devChar = e.charIndex
      lip.stamp = performance.now()
    }
    u.onend = () => next(i + 1)
    u.onerror = (e) => {
      if (my !== gen || e.error === 'interrupted' || e.error === 'canceled') return
      if (e.error === 'not-allowed' && i === 0) return endReading(r, 'blocked')
      playSilent(r, i + 1, my)
    }
    speechSynthesis.speak(u)
  }
  set({ speaking: true })
  next(from)
}

/**
 * Start a reading. It replaces whatever she was saying. `onLine` fires as each line starts (also in silent
 * playback), which is how the board and captions keep in step with her.
 */
export function read(
  lines: ReadingLine[],
  opts: { onLine?: (id: string, index: number) => void; mood?: Mood; silent?: boolean; kind?: 'short' | 'long'; force?: boolean } = {},
): Reading {
  const my = ++gen
  if (live) {
    const old = live
    live = null
    if (old.timer) window.clearTimeout(old.timer)
    old.finish('stopped')
  }
  let finish: (e: ReadingEnd) => void = () => {}
  const done = new Promise<ReadingEnd>((res) => (finish = res))
  const r: Live = { lines, index: 0, lineStart: performance.now(), heard: 0, paused: false, mode: 'silent', kind: opts.kind ?? 'long', onLine: opts.onLine, finish }
  live = r
  lip.lines = lines.map((l) => l.text)
  lip.rate = getSettings().rate
  if (opts.mood) set({ mood: opts.mood })
  const s = getSettings()
  const audible = !opts.silent && !denied && (!s.muted || opts.force)
  void (async () => {
    // Before she has ever spoken, wait (briefly) until we know which voice she has, so the first words aren't in a
    // different voice from the rest. After that, never wait.
    if (audible && !locked && (state.voice === 'loading' || retrying)) await Promise.race([settled, new Promise((res) => setTimeout(res, 1200))])
    if (my !== gen) return
    if (!lines.length) return endReading(r, 'done')
    if (audible && state.voice === 'claude' && tts) void playClaude(r, 0, my)
    else if (audible && state.voice === 'device') void playDevice(r, 0, my)
    else playSilent(r, 0, my)
  })()
  return {
    lines,
    done,
    isPaused: () => r.paused,
    pause() {
      if (r.paused || live !== r) return
      r.paused = true
      r.heard += performance.now() - r.lineStart
      if (r.mode === 'claude') void tts?.pause?.().catch(() => {})
      else if (r.mode === 'device') speechSynthesis.pause()
      set({ speaking: false })
    },
    resume() {
      if (!r.paused || live !== r) return
      r.paused = false
      r.lineStart = performance.now()
      if (r.mode === 'claude') {
        void tts?.resume?.().catch(() => {})
        set({ speaking: true })
      } else if (r.mode === 'device') {
        speechSynthesis.resume()
        set({ speaking: true })
      }
    },
    stop() {
      if (live !== r) return
      gen++
      stopAll()
      endReading(r, 'stopped')
    },
  }
}

/** A short sound of hers (a reaction): may cut off another short one, never a lesson or an answer. */
function voiceShort(text: string) {
  if (live && live.kind === 'long') return
  read([{ id: 'm', text }], { kind: 'short' })
}

/**
 * Show a line in her speech bubble and, unless muted, say it.
 * `force` speaks even when muted (a Play button). `murmur` may start with a little "Mm~" of hers.
 */
export async function say(text: string, opts: { mood?: Mood; speak?: boolean; force?: boolean; murmur?: MurmurKind } = {}): Promise<void> {
  set({ line: text, mood: opts.mood ?? 'gentle' })
  const s = getSettings()
  if (opts.speak === false || !state.voiceAvailable || (s.muted && !opts.force)) return
  const lines = toLines(speakable(text))
  if (!lines.length) return
  const pre = opts.murmur && s.murmurs && Math.random() < 0.6 ? [line(MURMUR_LINE[opts.murmur])] : []
  if (pre.length) set({ emote: { text: pre[0], at: Date.now() } })
  await read([...pre, ...lines].map((t, i) => ({ id: `s${i}`, text: t })), { force: opts.force }).done
}

export function stopSpeaking() {
  if (live) {
    const r = live
    gen++
    stopAll()
    endReading(r, 'stopped')
  } else {
    gen++
    stopAll()
    set({ speaking: false })
  }
}

export function setMuted(m: boolean) {
  saveSettings({ muted: m })
  if (m) stopSpeaking()
}

export function setMood(mood: Mood) {
  set({ mood })
}

/** Apply a pace change to the reading under way (for the slider). */
export function setLiveRate(r: number) {
  void tts?.setRate?.(clampRate(r))
}

// ---------- microphone ----------

export interface Mic {
  available: boolean
  listening: boolean
  partial: string
  toggle: () => void
}

/** Dictation: `onFinal` gets each settled phrase to append to the text box. */
export function useMic(onFinal: (text: string) => void): Mic {
  const [d, setD] = useState<Awaited<ReturnType<typeof getDictation>>>(null)
  const [listening, setListening] = useState(false)
  const [partial, setPartial] = useState('')
  const [denied, setDenied] = useState(false)
  const [cb] = useState(() => ({ current: onFinal }))
  cb.current = onFinal

  useEffect(() => {
    let live = true
    getDictation().then((x) => {
      if (!live || !x) return
      x.onPartial(({ text }) => setPartial(text))
      x.onFinal(({ text }) => {
        setPartial('')
        cb.current(text)
      })
      x.onState(({ state: st }) => setListening(st === 'listening'))
      setD(x)
    })
    return () => {
      live = false
    }
  }, [cb])

  const toggle = () => {
    if (!d) return
    if (listening) {
      d.stop().catch(() => {})
      return
    }
    stopSpeaking()
    // start() must run straight from the click
    d.start().catch((e: { code?: string }) => {
      if (e?.code === 'not_granted') setDenied(true)
    })
  }
  return { available: !!d && !denied, listening, partial, toggle }
}
