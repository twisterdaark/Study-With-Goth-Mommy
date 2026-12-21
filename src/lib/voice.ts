import { useEffect, useState, useSyncExternalStore } from 'react'
import { getDictation, getTts, type Tts } from './claude'
import { getSettings, saveSettings } from './settings'

// ---------- Mommy's speech bubble + voice ----------

export type Mood = 'idle' | 'speaking' | 'thinking' | 'proud' | 'gentle'
interface Companion {
  line: string
  mood: Mood
  speaking: boolean
  voiceAvailable: boolean
}
let state: Companion = { line: '', mood: 'idle', speaking: false, voiceAvailable: false }
const subs = new Set<() => void>()
const set = (p: Partial<Companion>) => {
  state = { ...state, ...p }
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

let tts: Tts | null = null
getTts().then((t) => {
  tts = t
  if (!t) return
  set({ voiceAvailable: true })
  t.onState(({ state: st }) => set({ speaking: st === 'speaking', mood: st === 'speaking' ? 'speaking' : state.mood === 'speaking' ? 'idle' : state.mood }))
})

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
  return out
}

/** Show a line in Mommy's speech bubble and, unless muted, say it. `force` speaks even when muted (a Play button). */
export async function say(text: string, opts: { mood?: Mood; speak?: boolean; force?: boolean } = {}) {
  set({ line: text, mood: opts.mood ?? 'gentle' })
  const s = getSettings()
  if (opts.speak === false || !tts || (s.muted && !opts.force)) return
  const lines = toLines(speakable(text))
  if (!lines.length) return
  try {
    await tts.speak(lines.map((l) => ({ text: l, voice: s.voice, rate: s.rate })))
  } catch {
    /* stopped, busy or not allowed: the text stays on screen */
  }
}

export function stopSpeaking() {
  tts?.stop()
}

export function setMuted(m: boolean) {
  saveSettings({ muted: m })
  if (m) tts?.stop()
}

export function setMood(mood: Mood) {
  set({ mood })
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
    tts?.stop()
    // start() must run straight from the click
    d.start().catch((e: { code?: string }) => {
      if (e?.code === 'not_granted') setDenied(true)
    })
  }
  return { available: !!d && !denied, listening, partial, toggle }
}
