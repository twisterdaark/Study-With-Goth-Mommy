import { useSyncExternalStore } from 'react'

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Persona = 'goth' | 'plain'

export type Tier = 'default' | 'complex'
export type Voice = 'buttery' | 'airy' | 'glassy' | 'rounded'

export interface Settings {
  /** Inside Claude: which model family answers ("complex" thinks harder and uses more of your plan). */
  modelTier: Tier
  /** Mommy's speaking voice and whether she speaks at all. */
  voice: Voice
  muted: boolean
  rate: number
  apiKey: string
  model: string
  effort: Effort
  persona: Persona
  /** Name the tutor uses for the student. */
  studentName: string
}

export const MODELS: { id: string; label: string; note: string }[] = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Best quality (default)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'About half the cost, still strong' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Cheapest, fine for quick quizzes' },
]

const KEY = 'swgm.settings'

const DEFAULTS: Settings = {
  modelTier: 'default',
  voice: 'buttery',
  muted: false,
  rate: 0.95,
  apiKey: '',
  model: 'claude-opus-5-5',
  effort: 'medium',
  persona: 'goth',
  studentName: '',
}

let current: Settings = load()
const listeners = new Set<() => void>()

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS }
  } catch {
    return { ...DEFAULTS }
  }
}

export function getSettings(): Settings {
  return current
}

export function saveSettings(patch: Partial<Settings>) {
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
/** Applies settings pulled from the cloud copy without echoing them back. */
export function applyRemoteSettings(remote: Partial<Settings>) {
  const { apiKey: _ignored, ...rest } = remote
  void _ignored
  current = { ...current, ...rest }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l())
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
