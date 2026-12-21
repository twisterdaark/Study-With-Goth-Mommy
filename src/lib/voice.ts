import { useEffect, useState, useSyncExternalStore } from 'react'
import { getDictation, inClaude, type Tts, useAgain } from './claude'
import { getSettings, saveSettings } from './settings'

// ---------- Mommy's speech bubble, voice and lip-sync ----------

export type Mood = 'idle' | 'speaking' | 'thinking' | 'proud' | 'gentle' | 'happy' | 'tease' | 'surprised' | 'sad'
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
let tts: Tts | null = null
/** The viewer turned reading aloud off for this app: no voice of any kind until they allow it again. */
let denied = false
function deny() {
  denied = true
  set({ voice: 'none', speaking: false, deviceVoiceAvailable: false, voiceNote: 'Reading aloud is turned off for this app in its Permissions menu.' })
}
async function loadTts() {
  const t = await useAgain<Tts>('tts')
  if (t && t !== tts) {
    tts = t
    t.onState(({ state: st, reason }) => {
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
    set({ voice: 'claude', voiceNote: '' })
  } else if (!t && !denied) {
    const device = typeof speechSynthesis !== 'undefined'
    set({
      voice: device && getSettings().deviceVoice ? 'device' : 'none',
      deviceVoiceAvailable: device,
      voiceNote: inClaude
        ? "Claude's voice isn't offered in this window. It works in Chrome or Edge at claude.ai, and in the main window of an up-to-date Claude desktop app (not a popped-out window)."
        : "Claude's voice only works when the app is opened inside Claude.",
    })
  }
}
void loadTts()
// Ask once more after the first click: some windows only offer the voice after the page has been used.
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    () => {
      if (state.voice !== 'claude') void loadTts()
    },
    { once: true, capture: true },
  )
}

// --- the device's own voice (only when the viewer turns it on) ---
let devVoice: SpeechSynthesisVoice | null = null
function pickDeviceVoice() {
  if (typeof speechSynthesis === 'undefined') return null
  const vs = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'))
  const pref = [/aria/i, /jenny/i, /sonia/i, /libby/i, /hazel/i, /zira/i, /samantha/i, /female/i, /susan/i, /google uk english female/i]
  for (const re of pref) {
    const v = vs.find((x) => re.test(x.name))
    if (v) return v
  }
  return vs[0] ?? null
}
if (typeof speechSynthesis !== 'undefined') {
  devVoice = pickDeviceVoice()
  speechSynthesis.addEventListener?.('voiceschanged', () => {
    devVoice = pickDeviceVoice()
  })
}
/** Turn the device-voice fallback on or off (only used when Claude's voice isn't offered). */
export function setDeviceVoice(on: boolean) {
  saveSettings({ deviceVoice: on })
  if (state.voice === 'claude' || denied) return
  set({ voice: on && state.deviceVoiceAvailable ? 'device' : 'none' })
}

function speakDevice(lines: string[]): Promise<void> {
  const s = getSettings()
  speechSynthesis.cancel()
  return new Promise((resolve) => {
    let i = 0
    const next = () => {
      if (i >= lines.length) {
        set({ speaking: false, mood: state.mood === 'speaking' ? 'idle' : state.mood })
        resolve()
        return
      }
      const u = new SpeechSynthesisUtterance(lines[i])
      if (devVoice) u.voice = devVoice
      u.pitch = 0.82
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
        set({ speaking: false })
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
const MURMURS = {
  thinking: ['Hmm…', 'Mm, let me see.', 'Hmm, let me think, darling.', 'One moment, sweetheart.'],
  pleased: ['Mm-hmm.', 'Ooh, lovely.', 'Mmm, good.', 'Ahh, there we go.'],
  tease: ['Hehe.', 'Ara ara.', 'Mm, hehe.', 'Oh my.'],
  comfort: ['Shh, shh.', 'Aww, darling.', 'Mm, come here.'],
  greet: ['Hello, darling.', 'Welcome back, sweetheart.', 'There you are.'],
  poke: ['Hm? Yes, darling?', 'Ah! Hehe, focus, sweetheart.', 'Mm? Need something?', 'Ara ara, so restless.', 'Hehe, that tickles.', 'Eyes on your notes, darling.'],
  reading: ['Mm, let me read this to you.', 'Come, listen.', 'Settle in, darling.'],
}
export type MurmurKind = keyof typeof MURMURS
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/** Show a short reaction above her head and, if her voice is on, say it. */
export function murmur(kind: MurmurKind, mood?: Mood, opts: { speak?: boolean } = {}) {
  const text = pick(MURMURS[kind])
  set({ emote: { text, at: Date.now() }, ...(mood ? { mood } : {}) })
  const s = getSettings()
  if (opts.speak === false || !s.murmurs || s.muted || state.speaking || !state.voiceAvailable) return
  void voiceOut([text])
}

/** She reacts when you click or tap her. */
export function poke(where: 'head' | 'body' | 'hand') {
  const moods: Mood[] = where === 'head' ? ['happy', 'tease'] : where === 'hand' ? ['happy'] : ['tease', 'surprised', 'happy']
  set({ pokes: state.pokes + 1 })
  murmur('poke', pick(moods))
}

async function voiceOut(lines: string[], gap = false) {
  const s = getSettings()
  lip.lines = lines
  lip.line = 0
  lip.ms = 0
  lip.stamp = 0
  lip.start = performance.now()
  lip.rate = s.rate
  if (state.voice === 'claude' && tts) {
    try {
      await tts.speak(
        lines.map((l, i) => ({ text: l, voice: s.voice, rate: s.rate, language: 'en', id: String(i), gapBeforeMs: gap && i === 1 ? 250 : undefined })),
      )
    } catch (e) {
      const code = (e as { code?: string })?.code
      // The viewer said no to reading aloud: respect that and don't speak another way.
      if (code === 'not_granted') deny()
    }
  } else if (state.voice === 'device') {
    await speakDevice(lines)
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
  const pre = opts.murmur && s.murmurs && Math.random() < 0.6 ? [pick(MURMURS[opts.murmur])] : []
  if (pre.length) set({ emote: { text: pre[0], at: Date.now() } })
  await voiceOut([...pre, ...lines], pre.length > 0)
}

export function stopSpeaking() {
  tts?.stop().catch(() => {})
  if (typeof speechSynthesis !== 'undefined' && state.voice === 'device') speechSynthesis.cancel()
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
