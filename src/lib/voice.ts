import { escapeMoney, unescapeMoney } from './money'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { type Dictation, getDictation, inClaude, type Tts, useAgain } from './claude'
import { GIRLS, type GirlId } from './girls'
import { sayNumbers } from './arabicNumbers'
import { isArabic, stageArabic, stageLang } from './lang'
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
/** Arabic writes few of its vowels, so a letter takes longer to say; vowel marks add nothing. */
const AR_CPS = 11
const MARKS = /[\u064b-\u0652\u0670\u0640]/g
/** Letters per second for this text, counting every character in it. */
function cps(text: string): number {
  if (!isArabic(text)) return CPS
  const said = text.replace(MARKS, '').length
  return said ? (AR_CPS * text.length) / said : AR_CPS
}

export type MouthShape = 'rest' | 'a' | 'e' | 'o' | 'm'
/** How open her mouth should be at time `t` (performance.now()), and its shape. */
export function mouthNow(t = performance.now()): { open: number; shape: MouthShape } {
  if (!state.speaking) return { open: 0, shape: 'rest' }
  let text = ''
  let idx = 0
  if (live?.mode === 'device' && lip.devChar >= 0) {
    text = lip.devText
    idx = lip.devChar + Math.floor(((t - lip.stamp) / 1000) * cps(text) * lip.rate)
  } else {
    text = lip.lines[lip.line] ?? lip.lines[0] ?? ''
    const ms = lip.stamp ? lip.ms + Math.min(400, t - lip.stamp) : t - lip.start
    idx = Math.floor((ms / 1000) * cps(text) * lip.rate)
  }
  const ch = (text[idx] ?? ' ').toLowerCase()
  // a little natural wobble so long vowels don't freeze
  const w = 0.85 + 0.15 * Math.sin(t / 45)
  if ('ah'.includes(ch)) return { open: 0.95 * w, shape: 'a' }
  if ('eiy'.includes(ch)) return { open: 0.6 * w, shape: 'e' }
  if ('ouwq'.includes(ch)) return { open: 0.75 * w, shape: 'o' }
  if ('mbp'.includes(ch)) return { open: 0, shape: 'm' }
  if ('fv'.includes(ch)) return { open: 0.25, shape: 'e' }
  if ('اأآىةهعحخغ'.includes(ch)) return { open: 0.85 * w, shape: 'a' }
  if ('يئإ'.includes(ch)) return { open: 0.6 * w, shape: 'e' }
  if ('وؤ'.includes(ch)) return { open: 0.75 * w, shape: 'o' }
  if ('مب'.includes(ch)) return { open: 0, shape: 'm' }
  if (ch === 'ف') return { open: 0.25, shape: 'e' }
  if (/[a-z0-9\u0620-\u064a]/.test(ch)) return { open: 0.4 * w, shape: 'e' }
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
    if (state.voice !== 'claude' || live?.mode === 'device') return
    const speaking = st === 'speaking' || st === 'starting'
    set({ speaking, mood: speaking ? (state.mood === 'idle' ? 'speaking' : state.mood) : state.mood === 'speaking' ? 'idle' : state.mood })
    if (!speaking && reason === 'not_granted') deny()
    else if (!speaking && reason === 'unavailable') set({ voiceNote: "Claude's voice isn't available just now." })
  })
  t.onLine?.(({ line }) => {
    claudeLine?.(line)
    // she is heard again
    if (state.voiceNote) set({ voiceNote: '' })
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
/** Arabic voices that are female, by the names Microsoft, Apple and Google give them. */
const FEMALE_AR = /female|salma|hoda|zariyah|fatima|laila|layla|amina|\brana\b|sana\b|noura|iman\b|mouna|aysha|\bamal\b|amany|reem|maryam|mariam|\bmiral\b|سلمى|هدى|زارية|فاطمة|ليلى|أمينة|رنا|سناء|نورا|إيمان|منى|عائشة|أمل|أماني|ريم|مريم/i
const MALE_AR = /\bmale\b|naayf|shakir|hamed|maged|majed|tarik|hamdan|\bali\b|ismael|bassel|taim|fahed|rami|omar|abdullah|moaz|laith|hedi|saleh|شاكر|حامد|ماجد|نايف/i
type Tongue = 'en' | 'ar'
const tongueOf = (text: string): Tongue => (isArabic(text) ? 'ar' : 'en')
const inTongue = (v: SpeechSynthesisVoice, t: Tongue) => v.lang.toLowerCase().startsWith(t)
let devVoice: Record<Tongue, SpeechSynthesisVoice | null> = { en: null, ar: null }
let devFor: Record<Tongue, GirlId | null> = { en: null, ar: null }
const allVoices = () => (typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices())
function femaleVoices(t: Tongue = 'en'): SpeechSynthesisVoice[] {
  if (t === 'ar') return allVoices().filter((v) => inTongue(v, 'ar') && FEMALE_AR.test(v.name) && !MALE_AR.test(v.name))
  return allVoices().filter((v) => inTongue(v, 'en') && FEMALE.test(v.name) && !MALE.test(v.name))
}
/** The device has a female Arabic voice of its own. */
export const hasArabicDeviceVoice = () => femaleVoices('ar').length > 0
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
  return { total: all.length, english: all.filter((v) => v.lang.toLowerCase().startsWith('en')).length, female: femaleVoices().length, arabic: femaleVoices('ar').length, chosen: devVoice.en?.name ?? '' }
}
function pickDeviceVoice(girl: GirlId, tongue: Tongue): SpeechSynthesisVoice | null {
  if (tongue === 'ar') {
    // Egyptian first, and the natural (online) voices before the old ones.
    const score = (v: SpeechSynthesisVoice) => Number(/^ar[-_]eg/i.test(v.lang)) * 2 + Number(/natural|online|neural/i.test(v.name)) * 3
    return femaleVoices('ar').sort((a, b) => score(b) - score(a))[0] ?? null
  }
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
async function deviceVoiceFor(girl: GirlId, tongue: Tongue): Promise<SpeechSynthesisVoice | null> {
  if (devVoice[tongue] && devFor[tongue] === girl) return devVoice[tongue]
  let v = pickDeviceVoice(girl, tongue)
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
    v = pickDeviceVoice(girl, tongue)
  }
  devVoice[tongue] = v
  devFor[tongue] = girl
  if (!v) set({ voiceNote: `This device has no female ${tongue === 'ar' ? 'Arabic' : 'English'} voice to fall back on, so she'll stay quiet here.` })
  return v
}
/** Use a device voice you picked yourself ('' to let her pick). */
export function chooseDeviceVoice(name: string) {
  saveSettings({ deviceVoiceName: name })
  devVoice = { en: null, ar: null }
  devFor = { en: null, ar: null }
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
  const ar = isArabic(md)
  const said = escapeMoney(md)
    .replace(/```[\s\S]*?```/g, ar ? ' (الكود مكتوب على الشاشة) ' : ' (see the code on screen) ')
    .replace(/\$\$[\s\S]*?\$\$/g, ar ? ' (المعادلة مكتوبة على الشاشة) ' : ' (see the formula on screen) ')
    .replace(/(?<!\\)\$((?:\\.|[^$\\\n])+)\$/g, (_, m: string) => m.replace(/\\[a-z]+/gi, ' ').replace(/[{}^_]/g, ' '))
    .replace(/^\s*\|.*\|\s*$/gm, '')
    .replace(/!\[[^\]]*]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return unescapeMoney(said)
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
    const sentences = p.match(/[^.!?؟۔]+(?:[.!?؟۔]+["”’»)\]]*|$)\s*/g) ?? [p]
    let cur = ''
    for (let sen of sentences) {
      sen = sen.trim()
      while (sen.length > max) {
        const cut = Math.max(...[', ', '، ', '؛ ', '; '].map((c) => sen.lastIndexOf(c, max)))
        const gap = sen.lastIndexOf(' ', max)
        const at = cut > 120 ? cut + 1 : gap > 120 ? gap : max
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
  return Math.max(1400, (text.length / (cps(text) * rate)) * 1000 + 350)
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
  const speed = cps(l.text)
  const at = (ms: number) => Math.floor((ms / 1000) * speed * rateNow())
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
    return { id: l.id, index: live.index, chars: lip.devChar + Math.floor(((t - lip.stamp) / 1000) * speed * lip.rate), heard: true, mode }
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

/**
 * The lines as Claude's voice gets them. Every line is handed over as "en", Arabic ones too: Claude only keeps the
 * voice that was asked for in English, and reads any other language in that language's own voice (a man's, for
 * Arabic). Leaving the language out is no better, since it is then guessed from the words.
 */
export function herLines(lines: ReadingLine[], voice: string, rate: number) {
  const egyptian = stageLang() === 'arz'
  return lines.map((l) => ({ text: isArabic(l.text) ? sayNumbers(l.text, egyptian) : l.text, voice, rate, language: 'en', id: l.id }))
}

/** Why she went quiet, in words. */
function quiet(code?: string): string {
  if (code === 'rate_limited') return 'Claude’s reading aloud has hit its limit for now, so she can’t speak for a while. It comes back by itself.'
  if (code === 'busy') return 'Claude is using the microphone, so she can’t speak just now.'
  return `Claude’s voice stopped working just now (${code ?? 'error'}). She’ll try again on the next thing she says.`
}

async function playClaude(r: Live, from: number, my: number, again = false) {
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
    await tts!.speak(herLines(rest, voice, clampRate(s.rate)))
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
    // A hiccup in the speech service: the same line once more, in the same voice.
    if (!again && err?.code === 'upstream_error') {
      await new Promise((res) => setTimeout(res, 500))
      if (my !== gen || r.paused) return my === gen ? playSilent(r, r.index, my) : undefined
      return playClaude(r, r.index, my, true)
    }
    // Rate limits, a second failure, a busy microphone: carry on silently from where she was, so nothing is lost.
    set({ voiceNote: quiet(err?.code) })
    set({ emote: { text: err?.code === 'rate_limited' ? '(I need a breather. Reading on silently.)' : '(My voice cut out. Reading on silently.)', at: Date.now() } })
    playSilent(r, Math.min(r.index + 1, r.lines.length), my)
  }
}
/** Claude's onLine, routed to the reading under way (line numbers count from the call's first line). */
let claudeLine: ((n: number) => void) | null = null

async function playDevice(r: Live, from: number, my: number) {
  r.mode = 'device'
  if (state.voice !== 'claude') locked = 'device'
  tts?.stop().catch(() => {})
  const s = getSettings()
  const tongues = [...new Set(r.lines.map((l) => tongueOf(l.text)))]
  const voices: Partial<Record<Tongue, SpeechSynthesisVoice | null>> = {}
  for (const t of tongues) voices[t] = await deviceVoiceFor(s.girl, t)
  if (my !== gen) return
  // A language this device has no female voice for: the captions carry the whole reading.
  if (tongues.some((t) => !voices[t])) return playSilent(r, from, my)
  speechSynthesis.cancel()
  const next = (i: number) => {
    if (my !== gen) return
    if (i >= r.lines.length) return endReading(r, 'done')
    const text = r.lines[i].text
    const u = new SpeechSynthesisUtterance(text)
    const voice = voices[tongueOf(text)]!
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
  if (audible && state.voiceAvailable) releaseMic()
  void (async () => {
    // Before she has ever spoken, wait (briefly) until we know which voice she has, so the first words aren't in a
    // different voice from the rest. After that, never wait.
    if (audible && !locked && (state.voice === 'loading' || retrying)) await Promise.race([settled, new Promise((res) => setTimeout(res, 1200))])
    if (my !== gen) return
    if (!lines.length) return endReading(r, 'done')
    // Arabic can be read by the device's own Arabic voice, if you prefer how it sounds.
    const ownArabic = getSettings().arabicVoice === 'device' && lines.some((l) => isArabic(l.text)) && hasArabicDeviceVoice()
    if (audible && state.voice === 'claude' && tts && ownArabic) void playDevice(r, 0, my)
    else if (audible && state.voice === 'claude' && tts) void playClaude(r, 0, my)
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
  if ((live && live.kind === 'long') || dictating()) return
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

let arabicMic = true
/** What the microphone should listen for: Arabic in an Arabic course, else your browser's own language. */
export const micLanguage = (): string | undefined => (stageArabic() && arabicMic ? 'ar' : undefined)
/** Dictation turned Arabic down here: later starts use the browser's language. */
export const noArabicMic = () => {
  arabicMic = false
}

/** Dictation is one for the whole app: every box shares it, and the words go only to the box whose mic was pressed. */
interface MicNow {
  d: Dictation | null | undefined
  state: string
  partial: string
  owner: object | null
  /** Words still coming from a listen that another box started: not for this owner. */
  deaf: boolean
  denied: boolean
  note: string
}
let mic: MicNow = { d: undefined, state: 'idle', partial: '', owner: null, deaf: false, denied: false, note: '' }
const micSubs = new Set<() => void>()
const setMic = (p: Partial<MicNow>) => {
  mic = { ...mic, ...p }
  micSubs.forEach((f) => f())
}
const micWords = new Map<object, { partial?: (t: string) => void; final: (t: string) => void }>()

function micProblem(code: string | undefined, language?: string): string {
  switch (code) {
    case undefined:
    case 'stopped':
    case 'viewer_stopped':
      return ''
    case 'unavailable':
      return language ? 'The mic can’t listen in that language here. Try the other one, or type.' : 'The mic isn’t available for your account here. You can type instead.'
    case 'not_granted':
      return 'The mic is off for this app. Turn dictation back on in the app’s Permissions menu, or type.'
    case 'dismissed':
      return 'Allow the microphone when it asks, then tap the mic again.'
    case 'rate_limited':
      return 'The mic is busy just now. Try again in a moment.'
    case 'hidden':
      return 'The mic stopped when you left this window. Tap it to carry on.'
    case 'time_limit':
      return 'The mic stopped after an hour. Tap it to carry on.'
    default:
      return 'The mic cut out. Tap it to try again.'
  }
}

let micAsked = false
function loadMic() {
  if (micAsked) return
  micAsked = true
  void getDictation().then((d) => {
    if (d) {
      d.onPartial(({ text }) => {
        if (!mic.owner || mic.deaf) return
        setMic({ partial: text })
        micWords.get(mic.owner)?.partial?.(text)
      })
      d.onFinal(({ text }) => {
        if (!mic.owner || mic.deaf) return
        setMic({ partial: '' })
        micWords.get(mic.owner)?.final(text)
      })
      d.onState(({ state: st, reason }) => {
        const idle = st === 'idle'
        // The end of another box's listen says nothing about this one.
        const mine = !!mic.owner && !mic.deaf
        setMic({ state: st, ...(st === 'listening' ? { denied: false } : {}), ...(idle ? { deaf: false, partial: '' } : {}), ...(idle && mine && micProblem(reason) && reason !== 'unavailable' ? { note: micProblem(reason) } : {}) })
      })
    }
    setMic({ d: d ?? null })
  })
}

/** Stop dictating into whichever box has the mic (an answer is being handed in, or she is about to talk). */
export function releaseMic() {
  if (!mic.owner) return
  const on = mic.state !== 'idle'
  setMic({ owner: null, partial: '', deaf: on })
  if (on) void mic.d?.stop().catch(() => {})
}
/** You are talking into a box: she stays quiet, or the mic would write down what she says. */
const dictating = () => !!mic.owner && mic.state !== 'idle'

export interface BoxMic extends Mic {
  /** There is certainly no microphone here (not just "not known yet"). */
  missing: boolean
  /** It said no before. Pressing it again is worth a try: they may have turned it back on since. */
  refused: boolean
  /** Why it stopped or won't start, for the student. */
  note: string
  start: (language?: string) => void
  stop: () => void
}

/** Dictation: `onFinal` gets each settled phrase to append to the text box, `onPartial` the live guess before it. */
export function useMic(onFinal: (text: string) => void, onPartial?: (text: string) => void): BoxMic {
  const [me] = useState<object>(() => ({}))
  const now = useSyncExternalStore(
    (f) => {
      micSubs.add(f)
      return () => micSubs.delete(f)
    },
    () => mic,
  )
  useEffect(() => {
    micWords.set(me, { final: onFinal, partial: onPartial })
  })
  useEffect(() => {
    loadMic()
    return () => {
      if (mic.owner === me) releaseMic()
      micWords.delete(me)
    }
  }, [me])

  const mine = now.owner === me
  const listening = mine && !now.deaf && now.state === 'listening'
  const stop = () => {
    // The last words are still on their way, so this box keeps the mic until they are in.
    if (mic.owner === me) void mic.d?.stop().catch(() => {})
  }
  const start = (language?: string) => {
    const d = mic.d
    if (!d) return
    stopSpeaking()
    const busy = mic.state !== 'idle'
    if (busy) void d.stop().catch(() => {})
    setMic({ owner: me, deaf: busy, partial: '', note: '' })
    // start() must run straight from the click
    d.start(language ? { language } : undefined).catch((e: { code?: string }) => {
      if (e?.code === 'unavailable' && language === 'ar') noArabicMic()
      if (mic.owner !== me) return
      setMic({ note: micProblem(e?.code ?? 'upstream_error', language), ...(e?.code === 'not_granted' || (e?.code === 'unavailable' && !language) ? { denied: true } : {}) })
    })
  }
  const toggle = () => {
    if (listening) return stop()
    const language = micLanguage()
    start(language)
  }
  return { available: !!now.d && !now.denied, missing: now.d === null, refused: !!now.d && now.denied, listening, partial: mine ? now.partial : '', note: mine ? now.note : '', toggle, start, stop }
}
