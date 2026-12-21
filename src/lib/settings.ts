import { useSyncExternalStore } from 'react'

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Persona = 'goth' | 'plain'

export interface Settings {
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
  localStorage.setItem(KEY, JSON.stringify(current))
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
