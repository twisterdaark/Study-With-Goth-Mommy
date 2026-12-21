import { useEffect, useState, useSyncExternalStore } from 'react'
import { getDictation, inClaude, type Tts, useAgain } from './claude'
import { GIRLS, type GirlId } from './girls'
import { line, type LineKey } from './lines'
import { getSettings, saveSettings, voiceOf } from './settings'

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
const lip = { lines: [] as string[], line: 0, ms: 0, stamp: 0, start: 0, rate: 1, devText: '', devChar: -1 }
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
    const speaking = st !== 'idle'
    set({ speaking, mood: speaking ? (state.mood === 'idle' ? 'speaking' : state.mood) : state.mood === 'speaking' ? 'idle' : state.mood })
    if (!speaking && reason === 'not_granted') deny()
    else if (!speaking && reason === 'unavailable') set({ voiceNote: "Claude's voice isn't available just now." })
  })
  t.onLine?.(({ line }) => {
    lip.line = line
    lip.ms = 0
    lip.stamp = performance.now()
  })
  t.onPosition?.(({ ms, line }) => {
    lip.line = line
    lip.ms = ms
    lip.stamp = performance.now()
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

let gen = 0
async function speakDevice(lines: string[], my: number): Promise<void> {
  const s = getSettings()
  const voice = await deviceVoiceFor(s.girl)
  if (!voice || my !== gen) return
  speechSynthesis.cancel()
  return new Promise((resolve) => {
    let i = 0
    const next = () => {
      if (my !== gen) return resolve()
      if (i >= lines.length) {
        set({ speaking: false, mood: state.mood === 'speaking' ? 'idle' : state.mood })
        resolve()
        return
      }
      const u = new SpeechSynthesisUtterance(lines[i])
      u.voice = voice
      u.lang = voice.lang
      u.pitch = GIRLS[s.girl].pitch
      u.volume = Math.max(0, Math.min(1, s.voiceVolume * s.masterVolume))
      u.rate = Math.max(0.6, Math.min(1.4, s.rate * 0.95))
      lip.devText = lines[i]
      lip.devChar = 0
      lip.stamp = performance.now()
      lip.rate = u.rate
      u.onboundary = (e) => {
        lip.devChar = e.charIndex
        lip.stamp = performance.now()
      }
      u.onend = () => {
        i++
        next()
      }
      u.onerror = () => {
        if (my === gen) set({ speaking: false })
        resolve()
      }
      speechSynthesis.speak(u)
    }
    set({ speaking: true })
    next()
  })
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

/** Paragraph-sized lines under the 2,000-character limit of one spoken line. */
function toLines(text: string): string[] {
  const out: string[] = []
  for (const para of text.split(/\n\s*\n/)) {
    let p = para.replace(/\s+/g, ' ').trim()
    while (p.length > 1800) {
      const cut = p.lastIndexOf('. ', 1800)
      const at = cut > 400 ? cut + 1 : 1800
      out.push(p.slice(0, at))
      p = p.slice(at).trim()
    }
    if (p) out.push(p)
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
  if (opts.speak === false || !s.murmurs || s.muted || (state.speaking && speakingKind === 'long') || !state.voiceAvailable) return
  // Taps in quick succession: the words still pop up, but she only says one every second or so.
  const now = performance.now()
  if (now - lastShort < 900) return
  lastShort = now
  void voiceOut([text], false, 'short')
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

let speakingKind: 'short' | 'long' | null = null
async function voiceOut(lines: string[], gap = false, kind: 'short' | 'long' = 'long') {
  const my = ++gen
  speakingKind = kind
  // Before she has ever spoken, wait (briefly) until we know which voice she has, so the first words aren't in a
  // different voice from the rest. After that, never wait.
  if (!locked && (state.voice === 'loading' || retrying)) await Promise.race([settled, new Promise((r) => setTimeout(r, 1200))])
  if (my !== gen || denied) return
  const s = getSettings()
  lip.lines = lines
  lip.line = 0
  lip.ms = 0
  lip.stamp = 0
  lip.start = performance.now()
  lip.rate = s.rate
  if (state.voice === 'claude' && tts) {
    locked = 'claude'
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
    const voice = voiceOf(s)
    try {
      await tts.speak(
        lines.map((l, i) => ({ text: l, voice, rate: s.rate, language: 'en', id: String(i), gapBeforeMs: gap && i === 1 ? 250 : undefined })),
      )
    } catch (e) {
      const code = (e as { code?: string })?.code
      // The viewer said no to reading aloud: respect that and don't speak another way.
      if (code === 'not_granted') deny()
    }
  } else if (state.voice === 'device') {
    locked = 'device'
    tts?.stop().catch(() => {})
    await speakDevice(lines, my)
  }
}

/**
 * Show a line in Mommy's speech bubble and, unless muted, say it.
 * `force` speaks even when muted (a Play button). `murmur` may start with a little "Mm~" of hers.
 */
export async function say(text: string, opts: { mood?: Mood; speak?: boolean; force?: boolean; murmur?: MurmurKind } = {}) {
  set({ line: text, mood: opts.mood ?? 'gentle' })
  const s = getSettings()
  if (opts.speak === false || !state.voiceAvailable || (s.muted && !opts.force)) return
  const lines = toLines(speakable(text))
  if (!lines.length) return
  const pre = opts.murmur && s.murmurs && Math.random() < 0.6 ? [line(MURMUR_LINE[opts.murmur])] : []
  if (pre.length) set({ emote: { text: pre[0], at: Date.now() } })
  await voiceOut([...pre, ...lines], pre.length > 0)
}

export function stopSpeaking() {
  gen++
  stopAll()
  set({ speaking: false })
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
  void tts?.setRate?.(r)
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
