import { useSyncExternalStore } from 'react'
import { GIRLS, isGirl, isVoice, type GirlId, type Voice } from './girls'
import { type ArtId, READY } from './art'
export type { GirlId, Voice } from './girls'

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Persona = 'goth' | 'plain'

export type Tier = 'default' | 'complex'

export interface Settings {
  /** Inside Claude: which model family answers ("complex" thinks harder and uses more of your plan). */
  modelTier: Tier
  /** Which girl tutors you. */
  girl: GirlId
  /** Names you gave each girl (empty: her own name). */
  names: Partial<Record<GirlId, string>>
  /** Each girl's speaking voice (female voices only). */
  voices: Partial<Record<GirlId, Voice>>
  /** Whether she speaks at all. */
  muted: boolean
  rate: number
  apiKey: string
  model: string
  effort: Effort
  /** "plain": a plain tutor, in looks and in how she talks. */
  persona: Persona
  /** Name the tutor uses for the student. */
  studentName: string
  /** Use the device's own speech voice when Claude's voice isn't offered in this window. */
  deviceVoice: boolean
  /** A device voice you picked yourself ('' = she picks a female one). */
  deviceVoiceName: string
  /** Little "Mm~", "Hmm..." sounds from Mommy around her replies. */
  murmurs: boolean
  /** Interface click and hover sounds, and their volume (0-1). */
  uiSounds: boolean
  sfxVolume: number
  /** Background sounds of the chosen study area. */
  ambience: boolean
  ambienceVolume: number
  /** Everything the app plays itself (effects, room, study sounds, the device voice). */
  masterVolume: number
  /** Her voice when it is the device's own voice (Claude plays its voice itself). */
  voiceVolume: number
  /** Background sound to help you focus, and its volume. */
  noise: NoiseId
  noiseVolume: number
  /** Which study area is shown behind everything. */
  scene: SceneId
  /** Let Mommy move (breathing, swaying). Off keeps her still apart from blinking and talking. */
  animateMommy: boolean
  /** Board lessons: start teaching as soon as a lesson opens. */
  autoTeach: boolean
  /** Board lessons: stop after each part until you say you're ready. */
  pauseParts: boolean
  /** Board lessons: show what she says under the board. */
  captions: boolean
  /** Board lessons: how the board looks, and how big her writing is. */
  boardStyle: BoardStyle
  boardSize: 's' | 'm' | 'l'
  /** Board lessons: how the lesson screen is laid out. */
  hud: HudId
  /** Board lessons: make the next lesson's board while you study this one. */
  prepareNext: boolean
  /** What Start / Continue opens: the full board lesson (~10 min) or its quick summary (~2 min). */
  lessonMode: LessonMode
  /** How long her answers are (ask box, Tutor chat, calls, written feedback and model answers). */
  answerLength: AnswerLength
  /** The language she teaches in, for courses that don't pick their own (lib/lang.ts). */
  teachLang: TeachLang
  /** Which forms she uses for you in Arabic. */
  arabicYou: 'm' | 'f'
  /** Who reads Arabic aloud when Claude's voice is on: Claude, or the device's own female Arabic voice. */
  arabicVoice: 'claude' | 'device'
}

/** auto: the language the materials (or topic) are in. arz: spoken Egyptian Arabic, written in standard Arabic. */
export type TeachLang = 'auto' | 'en' | 'ar' | 'arz'

export type LessonMode = 'full' | 'summary'
export type AnswerLength = 'short' | 'normal' | 'detailed'
export const ANSWER_LENGTHS: { id: AnswerLength; label: string; note: string }[] = [
  { id: 'short', label: 'Short', note: 'A few sentences, one idea' },
  { id: 'normal', label: 'Normal', note: 'A short paragraph or two' },
  { id: 'detailed', label: 'Detailed', note: 'Full explanations' },
]

/** classroom: board on the left, her on the right with captions (like a video lesson). focus: the board fills the
 *  screen, her face in a corner and subtitles over the board. face: her up close, the board beside her. */
export type HudId = 'classroom' | 'focus' | 'face'

export type BoardStyle = 'chalk' | 'white' | 'neon' | 'paper' | 'rose' | 'velvet'

export type SceneId = 'library' | 'cathedral' | 'attic' | 'graveyard' | 'parlour' | 'beach'
export type NoiseId = 'off' | 'rain' | 'storm' | 'ocean' | 'stream' | 'fire' | 'forest' | 'wind' | 'lofi' | 'brown' | 'pink' | 'white' | 'fan'

export const MODELS: { id: string; label: string; note: string }[] = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Best quality (default)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'About half the cost, still strong' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Cheapest, fine for quick quizzes' },
]

const KEY = 'swgm.settings'

const DEFAULTS: Settings = {
  modelTier: 'default',
  girl: 'goth',
  names: {},
  voices: {},
  muted: false,
  rate: 0.95,
  apiKey: '',
  model: 'claude-opus-5-5',
  effort: 'medium',
  persona: 'goth',
  studentName: '',
  deviceVoice: false,
  deviceVoiceName: '',
  murmurs: true,
  uiSounds: true,
  sfxVolume: 0.6,
  ambience: false,
  ambienceVolume: 0.5,
  masterVolume: 1,
  voiceVolume: 1,
  noise: 'off',
  noiseVolume: 0.5,
  scene: 'library',
  animateMommy: true,
  autoTeach: true,
  pauseParts: true,
  captions: true,
  boardStyle: 'chalk',
  boardSize: 'm',
  hud: 'classroom',
  prepareNext: true,
  lessonMode: 'full',
  answerLength: 'short',
  teachLang: 'auto',
  arabicYou: 'm',
  arabicVoice: 'claude',
}

/** Brings settings saved by older versions up to date (the old single `voice` could be a male voice). */
/** Claude's voice speaks at 0.7x to 1.5x; anything outside that makes it refuse to speak at all. */
export const RATE_MIN = 0.7
export const RATE_MAX = 1.5
export const clampRate = (r: number) => (Number.isFinite(r) ? Math.min(RATE_MAX, Math.max(RATE_MIN, r)) : 0.95)

function migrate(raw: Record<string, unknown>): Partial<Settings> {
  const out = { ...raw } as Record<string, unknown>
  if (out.rate !== undefined) out.rate = clampRate(Number(out.rate))
  if ('voice' in out) {
    const v = out.voice
    delete out.voice
    if (isVoice(v)) out.voices = { ...(out.voices as object), goth: v }
  }
  const voices = { ...((out.voices as Record<string, unknown>) ?? {}) }
  for (const k of Object.keys(voices)) if (!isGirl(k) || !isVoice(voices[k])) delete voices[k]
  if (out.voices !== undefined || Object.keys(voices).length) out.voices = voices
  if (out.girl !== undefined && !isGirl(out.girl)) delete out.girl
  // A girl whose drawing isn't finished yet can't be picked: Mommy teaches until she's ready.
  if (isGirl(out.girl) && !READY[out.girl as ArtId]) delete out.girl
  if (out.lessonMode !== undefined && out.lessonMode !== 'full' && out.lessonMode !== 'summary') delete out.lessonMode
  if (out.answerLength !== undefined && !ANSWER_LENGTHS.some((a) => a.id === out.answerLength)) delete out.answerLength
  if (out.teachLang !== undefined && !['auto', 'en', 'ar', 'arz'].includes(out.teachLang as string)) delete out.teachLang
  if (out.arabicYou !== undefined && out.arabicYou !== 'm' && out.arabicYou !== 'f') delete out.arabicYou
  return out as Partial<Settings>
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULTS, ...migrate(JSON.parse(raw)) } : { ...DEFAULTS }
  } catch {
    return { ...DEFAULTS }
  }
}

// Loaded after everything load() uses (clampRate above): reading it any earlier threw inside load(), which quietly
// fell back to the defaults, so every saved setting (your tutor included) was lost on each reload.
let current: Settings = load()
const listeners = new Set<() => void>()

/** The voice the current girl speaks with: always one of Claude's female voices. */
export function voiceOf(s: Settings, girl: GirlId = s.girl): Voice {
  const v = s.voices[girl]
  return isVoice(v) ? v : GIRLS[girl].voice
}
/** What she's called: your name for her, or her own. */
export function nameOf(s: Settings, girl: GirlId = s.girl): string {
  return (s.names[girl] ?? '').trim() || GIRLS[girl].name
}

export function getSettings(): Settings {
  return current
}

/** Settings picked before the cloud copy arrived: that older copy must not undo them. */
const early = new Set<string>()
let cloudRead = false

export function saveSettings(patch: Partial<Settings>) {
  if (!cloudRead) for (const k of Object.keys(patch)) early.add(k)
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* storage can be off inside some frames; the cloud copy still saves */
  }
  listeners.forEach((l) => l())
  settingsChanged?.(current)
}

/** Set by the sync layer so settings follow you between devices. */
let settingsChanged: ((s: Settings) => void) | null = null
export function onSettingsChange(cb: (s: Settings) => void) {
  settingsChanged = cb
}
/** Applies settings pulled from the cloud copy without echoing them back. Whatever you picked while it was loading
 *  stays; true when there is something like that to send up. */
export function applyRemoteSettings(remote: Partial<Settings>): boolean {
  const { apiKey: _ignored, ...rest } = migrate(remote as Record<string, unknown>)
  void _ignored
  const behind = early.size > 0
  for (const k of early) delete (rest as Record<string, unknown>)[k]
  early.clear()
  cloudRead = true
  current = { ...current, ...rest }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l())
  return behind
}

/** Hear about every settings change (yours or the cloud's). Returns an unsubscribe. */
export function subscribeSettings(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}
