// The Claude artifact runtime. When the app is opened as a Claude artifact, `window.claude.use(name)` gives the page
// Claude itself (`sample`, billed to the viewer's own Claude plan), a voice (`tts`), the microphone (`dictation`),
// and a private per-user store (`db`). Anywhere else (GitHub Pages, local dev) it is absent and the app falls back
// to an Anthropic API key from Settings.

export interface SampleError {
  code: string
  message: string
  text?: string
  reason?: string
}
export interface SampleOptions {
  onText?: (u: { text: string; delta: string }) => void
  signal?: AbortSignal
  images?: Blob[]
  modelTier?: 'quick' | 'default' | 'complex'
  cache?: boolean
}
export interface SampleFn {
  (input: string | { role: 'user' | 'assistant'; content: string }[], opts?: SampleOptions): Promise<{ text: string; truncated: boolean }>
  json<T = unknown>(input: string | { role: 'user' | 'assistant'; content: string }[], opts?: SampleOptions): Promise<T>
  limits(): Promise<{ maxPromptBytes: number; images?: { maxCount: number; maxInputBytes: number; mediaTypes: string[] } }>
}
export interface TtsLine {
  text: string
  voice?: string
  rate?: number
  language?: string
  gapBeforeMs?: number
  id?: string
}
export interface Tts {
  speak(text: string | TtsLine[], opts?: { voice?: string; rate?: number; language?: string }): Promise<{ playedMs: number }>
  stop(): Promise<void>
  onState(cb: (s: { state: string; reason?: string }) => void): () => void
  onLine?(cb: (e: { line: number; id?: string }) => void): () => void
  onPosition?(cb: (e: { ms: number; line: number; id?: string }) => void): () => void
  setRate?(r: number): Promise<void>
  pause?(): Promise<void>
  resume?(): Promise<void>
}
export interface Dictation {
  start(opts?: { language?: string }): Promise<void>
  stop(): Promise<void>
  onPartial(cb: (e: { text: string }) => void): void
  onFinal(cb: (e: { text: string }) => void): void
  onState(cb: (e: { state: string; reason?: string }) => void): void
}
export interface DocSnap {
  id: string
  exists: boolean
  data(): Record<string, unknown> | undefined
  metadata: { fromCache: boolean }
}
export interface QuerySnap {
  docs: DocSnap[]
  size: number
  metadata: { fromCache: boolean }
}
export interface Query {
  where(field: string, op: string, value: unknown): Query
  orderBy(field: string, dir?: 'asc' | 'desc'): Query
  limit(n: number): Query
  get(): Promise<QuerySnap>
}
export interface DocRef {
  get(): Promise<DocSnap>
  set(data: Record<string, unknown>): Promise<void>
  delete(): Promise<void>
}
export interface CollectionRef extends Query {
  doc(id: string): DocRef
}
export interface Db {
  doc(path: string): DocRef
  collection(path: string): CollectionRef
}
interface User {
  id(): Promise<string | null>
}

interface ClaudeRuntime {
  use(name: 'sample'): Promise<SampleFn | null>
  use(name: 'tts'): Promise<Tts | null>
  use(name: 'dictation'): Promise<Dictation | null>
  use(name: 'db'): Promise<Db | null>
  use(name: 'user'): Promise<User | null>
}

declare global {
  interface Window {
    claude?: ClaudeRuntime
  }
}

/** True when the page runs inside Claude (window.claude exists before any script runs there). */
export const inClaude = typeof window !== 'undefined' && !!window.claude

const cache = new Map<string, Promise<unknown>>()
export function use<T>(name: string): Promise<T | null> {
  if (!inClaude) return Promise.resolve(null)
  if (!cache.has(name))
    cache.set(
      name,
      (window.claude!.use as (n: string) => Promise<unknown>)(name).catch(() => null),
    )
  return cache.get(name) as Promise<T | null>
}

/** Like `use`, but asks again if an earlier ask came back empty (a capability can light up after a reload of the frame). */
export function useAgain<T>(name: string): Promise<T | null> {
  if (!inClaude) return Promise.resolve(null)
  const prev = cache.get(name) as Promise<T | null> | undefined
  if (!prev) return use<T>(name)
  return prev.then((v) => {
    if (v) return v
    cache.delete(name)
    return use<T>(name)
  })
}

export const getSample = () => use<SampleFn>('sample')
export const getTts = () => use<Tts>('tts')
export const getDictation = () => use<Dictation>('dictation')
export const getDb = () => use<Db>('db')
export async function getUserId(): Promise<string | null> {
  const u = await use<User>('user')
  try {
    return u ? await u.id() : null
  } catch {
    return null
  }
}
