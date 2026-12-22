// The board lesson player: she teaches the lesson one part at a time, writing and drawing on the board as she talks,
// stops for your answers to her questions and after each part, and answers anything you ask (or circle) on the way.
import { dropMathSigns } from '../../lib/money'
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { chatStream, type ChatTurn, GO_DEEPER, lessonQuestion } from '../../lib/ai'
import { itemText, lineId, parseLineId, parts, stepMs } from '../../lib/board'
import { finishTrack, saveTrackAt, saveTrackNotes, setTrackDone, type Track } from '../../lib/summary'
import type { QuizScope } from '../../lib/crosslink'
import { rewardEvent, unlockedBoards, usableBoard, useRewards } from '../../lib/rewards'
import type { MyNote } from '../../lib/db'
import { line } from '../../lib/lines'
import { useMedia } from '../../lib/motion'
import { dirOf } from '../../lib/lang'
import { ANSWER_LENGTHS, type AnswerLength, type BoardStyle, getSettings, type HudId, nameOf, saveSettings, useSettings } from '../../lib/settings'
import { sfx } from '../../lib/sfx'
import { type Mood, read, type Reading, type ReadingLine, readingProgress, setLiveRate, setMood, speakable, toLines, useCompanion, useMic } from '../../lib/voice'
import type { RigView } from '../MommyRig'
import type { CourseData } from '../../pages/CourseLayout'
import { Emote, FACE, MuteButton } from '../Companion'
import { ConfirmButton } from '../Confirm'
import { Markdown } from '../Markdown'
import { MommyRig } from '../MommyRig'
import { Toggle } from '../Toggle'
import { CallMode, callTurn, type MicStart, PhoneIcon, placeCall } from '../CallMode'
import { QuizMeButton, useLessonBack } from '../QuizLinks'
import { TeachBackLink } from '../TeachBackLink'
import { BoardView, type Tool } from './BoardView'
import './board.css'

type Status = 'ready' | 'playing' | 'paused' | 'question' | 'partEnd' | 'done' | 'asking'
interface Pos {
  part: number
  step: number
}
interface Answer {
  q: string
  text: string
  busy: boolean
  error: string
}

// Claude's voice takes 0.7x to 1.5x.
const SPEEDS = [0.75, 0.95, 1.15, 1.3, 1.5]
/** Her head and shoulders for the lesson (picture pixels); the bottom fades out into the room. */
const BUST_VIEW: RigView = { x: 0, y: 64, w: 1024, h: 800 }
const HINTS_KEY = 'swgm.lessonKeyHints'
type Pop = 'menu' | 'speed' | 'keys' | null
const speedLabel = (r: number) => `${Math.round((r / 0.95) * 10) / 10}x`
/** Board text without its markdown marks, for showing what you circled. */
const plain = (t: string) => dropMathSigns(t).replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim()
const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const HUDS: { id: HudId; label: string; note: string }[] = [
  { id: 'classroom', label: 'Classroom', note: 'Board on the left, her on the right with captions' },
  { id: 'focus', label: 'Board focus', note: 'The board fills the screen, subtitles on it' },
  { id: 'face', label: 'Face to face', note: 'Her up close, the board beside her' },
]
export const BOARDS: { id: BoardStyle; label: string }[] = [
  { id: 'chalk', label: 'Chalkboard' },
  { id: 'white', label: 'Whiteboard' },
  { id: 'neon', label: 'Night glass' },
  { id: 'paper', label: 'Notebook' },
]

/** Somewhere the player links to: the lesson before or after, or the next unit's summary. */
export interface PlayerLink {
  title: string
  to: string
}

export function BoardLesson({
  data,
  track,
  onNotes,
  onRedo,
  next,
  prev,
  nextLabel = 'Next lesson',
  modeSwitch,
  prepareNext,
  doneExtra,
  backTo,
}: {
  data: CourseData
  /** What she teaches: a full lesson, a lesson's quick summary or a unit's summary. */
  track: Track
  /** Opens the lesson's written notes (lessons only). */
  onNotes?: () => void
  onRedo: () => void
  next?: PlayerLink
  prev?: PlayerLink
  nextLabel?: string
  /** The Full lesson / Summary switch in the top bar (lessons only). */
  modeSwitch?: ReactNode
  /** Gets the next lesson ready in the background, a little while into this one. */
  prepareNext?: () => Promise<void>
  /** More buttons on the "done" card. */
  doneExtra?: ReactNode
  /** Where the back pill goes, when not the course (or the quiz you came from). */
  backTo?: { name: string; to: string }
}) {
  const s = useSettings()
  const me = nameOf(s)
  const wide = useMedia('(min-width: 900px)')
  const companion = useCompanion()
  const nav = useNavigate()
  // Full lessons ask at least two checks a part (topped up from the bank); summaries keep their one or two.
  const ps = useMemo(
    () => parts(track.board, track.kind === 'full' ? data.questions.filter((q) => q.lessonId === track.id) : undefined),
    [track.board, track.id, track.kind, data.questions],
  )
  const summary = track.kind !== 'full'
  const solving = track.kind === 'solve'
  const what = track.kind === 'unit' ? 'Unit summary' : track.kind === 'quick' ? 'Summary' : solving ? 'Solution' : 'Lesson'
  // "Quiz me on this": the lesson (full or summary) or the whole unit.
  const quizScope = useMemo<QuizScope | null>(() => {
    if (track.kind === 'unit') {
      const unit = data.units.find((u) => u.id === track.id)
      return unit ? { kind: 'unit', unit } : null
    }
    const lesson = data.lessons.find((l) => l.id === track.id)
    return lesson ? { kind: 'lesson', lesson } : null
  }, [track.kind, track.id, data.units, data.lessons])
  // Back to the quiz you came from ("Learn this"), else to the course.
  const tripBack = useLessonBack(data, track.kind === 'unit' || solving ? undefined : track.id)
  const back = backTo ?? tripBack
  const askedAbout =
    track.kind === 'unit' ? `${track.title} (unit summary)` : track.kind === 'quick' ? `${track.title} (quick summary)` : solving ? `${track.title} (a problem you're solving for me)` : track.title

  const start = useMemo<Pos>(() => {
    const at = track.at
    if (!at || !ps[at.part]) return { part: 0, step: 0 }
    return { part: at.part, step: Math.min(at.step, ps[at.part].steps.length - 1) }
    // only where we start
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [pos, setPos] = useState<Pos>(start)
  const [upto, setUpto] = useState(start.step - 1)
  const [status, setStatus] = useState<Status>('ready')
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [tool, setTool] = useState<Tool>('off')
  const pencil = tool !== 'off'
  const [myNotes, setMyNotesState] = useState<MyNote[]>(() => track.notes)
  const setMyNotes = (n: MyNote[]) => {
    setMyNotesState(n)
    void saveTrackNotes(track, n)
  }
  const [circled, setCircled] = useState<string[]>([])
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [qa, setQa] = useState<ChatTurn[]>([])
  const [pop, setPop] = useState<Pop>(null)
  const [keyHints, setKeyHints] = useState(() => {
    try {
      return localStorage.getItem(HINTS_KEY) !== 'off'
    } catch {
      return true
    }
  })
  const [cap, setCap] = useState({ text: '', said: 0, frac: 0 })
  /** No voice is playing (muted, not offered in this window, or it failed): the captions carry the lesson. */
  const [silent, setSilent] = useState(false)

  const statusRef = useRef(status)
  statusRef.current = status
  const answersRef = useRef(answers)
  const posRef = useRef(pos)
  posRef.current = pos
  const reading = useRef<Reading | null>(null)
  const capLines = useRef<ReadingLine[]>([])
  const token = useRef(0)
  const saved = useRef(start.part)
  const ctrl = useRef<AbortController | null>(null)

  const save = (p: Pos | null) => {
    // Moving on in a lesson counts as being in it, so "carry on where you left off" weighs it against an open quiz.
    void saveTrackAt(track, p)
  }

  /** Say some lines; the captions follow along. */
  const speak = (lines: ReadingLine[], onLine?: (id: string) => void, mood: Mood = 'speaking') => {
    capLines.current = lines
    setCap({ text: lines[0]?.text ?? '', said: 0, frac: 0 })
    const r = read(lines, {
      mood,
      kind: 'long',
      onLine: (id) => {
        const l = lines.find((x) => x.id === id)
        if (l) setCap({ text: l.text, said: 0, frac: 0 })
        onLine?.(id)
      },
    })
    reading.current = r
    return r
  }

  /** Teach from step `st` of part `p` until her next question or the end of the part. */
  const play = (p: number, st: number) => {
    const part = ps[p]
    if (!part) return
    st = Math.max(0, Math.min(st, part.steps.length - 1))
    ctrl.current?.abort()
    const my = ++token.current
    let end = st
    while (end < part.steps.length - 1 && !(part.steps[end].question && answersRef.current[`${p}.${end}`] === undefined)) end++
    const lines = part.steps.slice(st, end + 1).flatMap((x) => x.lines.map((t, j) => ({ id: lineId(p, x.step, j), text: t })))
    setPos({ part: p, step: st })
    setUpto(st)
    setStatus('playing')
    setAnswer(null)
    if (saved.current !== p) {
      saved.current = p
      save({ part: p, step: 0 })
    }
    const r = speak(lines, (id) => {
      const x = parseLineId(id)
      if (!x || my !== token.current) return
      setPos({ part: x.p, step: x.s })
      setUpto((u) => Math.max(u, x.s))
    })
    void r.done.then((e) => {
      if (my !== token.current) return
      if (e === 'blocked') return setStatus('ready')
      if (e === 'stopped') return
      setCap((c) => ({ ...c, said: c.text.length, frac: 1 }))
      setPos({ part: p, step: end })
      setUpto((u) => Math.max(u, end))
      if (part.steps[end].question && answersRef.current[`${p}.${end}`] === undefined) {
        setStatus('question')
        setMood('tease')
        return
      }
      after(p, end)
    })
  }

  const after = (p: number, st: number) => {
    if (st + 1 < ps[p].steps.length) play(p, st + 1)
    else endPart(p)
  }

  const endPart = (p: number) => {
    ++token.current
    setPos({ part: p, step: ps[p].steps.length - 1 })
    setUpto(ps[p].steps.length - 1)
    if (p >= ps.length - 1) {
      setStatus('done')
      sfx.success()
      saved.current = -1
      void finishTrack(track)
      speak([{ id: 'end', text: line('lessonDone') }], undefined, 'proud')
      rewardEvent('lesson', { id: summary ? `${track.kind}:${track.id}` : track.id, title: track.title, voice: 'emote' })
      return
    }
    saved.current = p + 1
    save({ part: p + 1, step: 0 })
    // A summary is a couple of minutes: it flows on between parts (a full lesson waits, if you asked it to).
    if (summary || !getSettings().pauseParts) return play(p + 1, 0)
    setStatus('partEnd')
    sfx.sparkle()
    speak([{ id: 'pd', text: line('partDone') }], undefined, 'happy')
  }

  const onAnswer = (st: number, choice: number) => {
    const p = posRef.current.part
    const q = ps[p]?.steps[st]?.question
    if (!q || answersRef.current[`${p}.${st}`] !== undefined) return
    answersRef.current = { ...answersRef.current, [`${p}.${st}`]: choice }
    setAnswers(answersRef.current)
    const ok = choice === q.answer
    if (ok) sfx.right()
    else sfx.wrong()
    const my = ++token.current
    setStatus('playing')
    const text = [line(ok ? 'boardRight' : 'boardWrong'), q.explain].filter(Boolean).join(' ')
    const r = speak(
      toLines(speakable(text)).map((t, j) => ({ id: `a${j}`, text: t })),
      undefined,
      ok ? 'happy' : 'gentle',
    )
    rewardEvent('answer', { right: ok, source: 'board', terms: track.keyTerms, voice: 'emote' })
    void r.done.then((e) => {
      if (my === token.current && e !== 'stopped') after(p, st)
    })
  }

  // ---- controls ----
  const pause = () => {
    if (status !== 'playing') return
    reading.current?.pause()
    setStatus('paused')
    save(posRef.current)
  }
  const toggle = () => {
    const { part: p, step: st } = posRef.current
    if (status === 'playing') return pause()
    if (status === 'paused') {
      if (reading.current && !reading.current.isPaused()) return play(p, st)
      reading.current?.resume()
      return setStatus('playing')
    }
    if (status === 'ready') return play(p, st)
    if (status === 'partEnd') return play(p + 1, 0)
    if (status === 'done') return play(0, 0)
    if (status === 'asking') return play(p, st)
  }
  const stepBack = () => {
    const { part: p, step: st } = posRef.current
    if (status === 'partEnd' || status === 'done') return play(p, st)
    if (st > 0) play(p, st - 1)
    else if (p > 0) play(p - 1, 0)
  }
  const stepFwd = () => {
    const { part: p, step: st } = posRef.current
    if (status === 'partEnd') return play(p + 1, 0)
    if (status === 'done') return
    if (st + 1 < ps[p].steps.length) play(p, st + 1)
    else endPart(p)
  }
  const partBack = () => {
    const { part: p, step: st } = posRef.current
    play(st > 0 || p === 0 || status === 'partEnd' ? p : p - 1, 0)
  }
  const partFwd = () => {
    const { part: p } = posRef.current
    if (p + 1 < ps.length) play(p + 1, 0)
  }
  const setSpeed = (r: number) => {
    saveSettings({ rate: r })
    setLiveRate(r)
  }
  const openPop = (p: Pop) => setPop((o) => (o === p ? null : p))
  const keyHintsOn = (on: boolean) => {
    setKeyHints(on)
    try {
      if (on) localStorage.removeItem(HINTS_KEY)
      else localStorage.setItem(HINTS_KEY, 'off')
    } catch {
      // private mode: remembered for this visit only
    }
  }
  const hideKeyHints = () => keyHintsOn(false)
  const showKeyHints = () => keyHintsOn(true)

  const keys = useRef({ toggle, stepBack, stepFwd, partBack, partFwd, openPop })
  keys.current = { toggle, stepBack, stepFwd, partBack, partFwd, openPop }
  useEffect(() => {
    let spaceDown = false
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const k = keys.current
      if (e.key === 'Escape') return k.openPop(null)
      if (e.ctrlKey || e.metaKey || e.altKey || t?.closest('input, textarea, select, [contenteditable="true"], .ls-menu')) return
      if (e.key === '?') {
        e.preventDefault()
        return k.openPop('keys')
      }
      if (e.key === ' ') {
        // Space is play/pause even when a lesson button has focus (but other buttons on the page keep their Space).
        if (t?.closest('button, a') && !t.closest('.lesson-stage')) return
        e.preventDefault()
        if (e.repeat) return
        spaceDown = true
        k.toggle()
      } else if (e.key === 'ArrowLeft') k.stepBack()
      else if (e.key === 'ArrowRight') k.stepFwd()
      else if (e.key === ',') k.partBack()
      else if (e.key === '.') k.partFwd()
    }
    // Stop the focused button from also being clicked when Space comes back up.
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ' && spaceDown) {
        spaceDown = false
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', h)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', h)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // Get the next lesson ready in the background, a little while into this one (sooner in a short summary).
  useEffect(() => {
    if (!prepareNext || !getSettings().prepareNext) return
    const t = window.setTimeout(() => void prepareNext().catch(() => {}), summary ? 8000 : 20000)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.to])

  // Start teaching as soon as the lesson opens; stop when you leave.
  useEffect(() => {
    // (Not if you've already done something else, like asking her a question, in that moment.)
    const t = getSettings().autoTeach ? window.setTimeout(() => statusRef.current === 'ready' && play(start.part, start.step), 450) : 0
    return () => {
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(
    () => () => {
      token.current++
      ctrl.current?.abort()
      reading.current?.stop()
      if (saved.current >= 0) save(posRef.current)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Keep your place saved as she goes (not only when you leave), so a closed tab still picks up where you were.
  useEffect(() => {
    if (saved.current < 0) return
    const t = window.setTimeout(() => {
      if (saved.current >= 0) save(posRef.current)
    }, 900)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos.part, pos.step])

  // Captions: light up the words as she says them.
  useEffect(() => {
    const t = window.setInterval(() => {
      const pr = readingProgress()
      if (!pr) return
      const l = capLines.current.find((x) => x.id === pr.id)
      if (!l) return
      const word = (k: number) => {
        const sp = l.text.indexOf(' ', k)
        return k === 0 ? 0 : sp < 0 ? l.text.length : sp
      }
      // The clock moves with time; the words light up only as her voice says them (none before she's heard, the
      // whole line at once when no voice is playing at all).
      const n = word(Math.min(l.text.length, Math.max(0, pr.chars)))
      const lit = pr.mode === 'silent' ? l.text.length : pr.heard ? n : 0
      setSilent(pr.mode === 'silent')
      // how far into the current step, for the clock and the progress bar
      const id = parseLineId(pr.id)
      let frac = 0
      if (id) {
        const st = ps[id.p]?.steps[id.s]
        if (st) {
          const total = st.lines.reduce((a, b) => a + b.length, 0) || 1
          const before = st.lines.slice(0, id.j).reduce((a, b) => a + b.length, 0)
          frac = Math.min(1, (before + n) / total)
        }
      }
      setCap((c) => (c.text === l.text && c.said === lit && c.frac === frac ? c : { text: l.text, said: lit, frac }))
    }, 110)
    return () => window.clearInterval(t)
  }, [ps])

  // ---- asking her ----
  const [input, setInput] = useState('')
  // A call with her takes the mic: while it's on, what you say goes to the call, not into this box.
  const [call, setCall] = useState<MicStart | null>(null)
  const onCall = useRef(false)
  onCall.current = !!call
  const callLast = useRef<{ q: string; text: string } | null>(null)
  const mic = useMic((t) => !onCall.current && setInput((v) => (v.trim() ? `${v.trimEnd()} ${t}` : t)))
  const ask = async (question: string) => {
    const q = question.trim()
    if (!q || answer?.busy) return
    ++token.current
    reading.current?.stop()
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    setStatus('asking')
    setTool('off')
    setInput('')
    sfx.send()
    setMood('thinking')
    const { part: p } = posRef.current
    const st = ps[p]?.steps[Math.max(0, upto)]
    const board = (ps[p]?.steps ?? []).filter((x) => x.step <= upto).flatMap((x) => x.items.map(itemText))
    const userText = lessonQuestion({ lesson: askedAbout, part: ps[p]?.title ?? '', board, said: st?.say ?? '', circled, question: q })
    setAnswer({ q, text: '', busy: true, error: '' })
    setCircled([])
    try {
      const reply = await chatStream(
        data.course,
        data.materials,
        [...qa, { role: 'user', text: userText }],
        (full) => setAnswer((a) => a && { ...a, text: full }),
        c.signal,
        undefined,
        'board',
      )
      if (c.signal.aborted) return
      setQa((h): ChatTurn[] => [...h, { role: 'user' as const, text: userText }, { role: 'assistant' as const, text: reply }].slice(-12))
      setAnswer((a) => a && { ...a, text: reply, busy: false })
      sfx.receive()
      speak(
        toLines(speakable(reply)).map((t, j) => ({ id: `q${j}`, text: t })),
        undefined,
        'gentle',
      )
    } catch (e) {
      if (c.signal.aborted) return
      setAnswer((a) => a && { ...a, busy: false, error: e instanceof Error ? e.message : String(e) })
      setMood('sad')
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void ask(input)
  }
  /** Call her: the lesson pauses (it picks up from this step afterwards), and the mic starts from this click. */
  const startCall = () => {
    const started = placeCall()
    ++token.current
    reading.current?.stop()
    ctrl.current?.abort()
    setTool('off')
    setAnswer(null)
    setStatus('asking')
    callLast.current = null
    setCall(started)
  }
  const callFrame = (q: string, first: boolean) => {
    if (!first) return callTurn(q)
    const { part: p } = posRef.current
    const st = ps[p]?.steps[Math.max(0, upto)]
    const board = (ps[p]?.steps ?? []).filter((x) => x.step <= upto).flatMap((x) => x.items.map(itemText))
    return lessonQuestion({ lesson: askedAbout, part: ps[p]?.title ?? '', board, said: st?.say ?? '', circled, question: q })
  }
  /** The pen doesn't stop her: she keeps teaching while you draw. */
  const usePencil = () => {
    setTool(pencil ? 'off' : 'pen')
    sfx.toggle(!pencil)
  }
  const useNote = () => {
    setTool(tool === 'note' ? 'off' : 'note')
    sfx.toggle(tool !== 'note')
  }
  const pickTool = (t: Tool) => {
    setTool(t)
    sfx.toggle(t !== 'off')
  }

  // ---- clock and progress ----
  const ms = useMemo(() => ps.map((pt) => pt.steps.map(stepMs)), [ps, s.rate]) // eslint-disable-line react-hooks/exhaustive-deps
  const total = ms.flat().reduce((a, b) => a + b, 0)
  const partDone = (i: number) => i < pos.part || (i === pos.part && (status === 'partEnd' || status === 'done'))
  const partFill = (i: number) => {
    if (partDone(i)) return 1
    if (i !== pos.part) return 0
    const steps = ms[i]
    const all = steps.reduce((a, b) => a + b, 0) || 1
    const before = steps.slice(0, pos.step).reduce((a, b) => a + b, 0)
    const now = status === 'ready' && upto < pos.step ? 0 : (steps[pos.step] ?? 0) * (status === 'question' ? 1 : cap.frac)
    return Math.min(1, (before + now) / all)
  }
  const elapsed = ms.reduce((n, steps, i) => n + steps.reduce((a, b) => a + b, 0) * partFill(i), 0)

  const part = ps[pos.part]
  const fresh = upto < 0 && pos.part === 0 && pos.step === 0

  // ---- pieces ----
  const playing = status === 'playing'
  const herBig = wide || s.hud === 'face'
  const face = (
    <div className={`ls-face ${companion.speaking ? 'speaking' : ''}`}>
      <MommyRig rig="bust" view={FACE} label={`${me} (tap her)`} />
      <Emote className="mini" />
    </div>
  )
  const bust = (
    <div className={`lp-bust mood-${companion.mood} ${companion.speaking ? 'speaking' : ''}`}>
      <span className="lp-bust-glow" aria-hidden />
      <MommyRig rig="bust" view={BUST_VIEW} label={`${me} (tap her)`} />
      <Emote />
    </div>
  )

  // Say so when she can't be heard, instead of pretending: the captions carry the lesson then.
  const voiceOff = silent && status === 'playing' && !s.muted
  const hint =
    status === 'question'
      ? 'Pick an answer on the board.'
      : status === 'paused'
        ? 'Paused. Press play when you’re ready.'
        : status === 'ready' && !fresh
          ? 'Press play to pick up where you left off.'
          : voiceOff
            ? `🔇 Her voice isn’t playing. ${companion.voiceNote || 'Captions only for now.'}`
            : ''
  const showCap = !!(s.captions && cap.text && status !== 'asking')

  // The caption box on phones is a few lines tall: keep the word she's on in view.
  const capRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = capRef.current
    const mark = box?.querySelector<HTMLElement>('.said-end')
    if (!box || !mark || box.scrollHeight <= box.clientHeight + 2) return
    const target = Math.max(0, mark.offsetTop - box.clientHeight * 0.45)
    if (Math.abs(target - box.scrollTop) > 6) box.scrollTo({ top: target, behavior: 'smooth' })
  }, [cap.said, cap.text])

  const captionBox =
    wide && s.hud !== 'face' && !showCap && !hint ? null : (
      <div className={`lp-cap ${showCap ? '' : 'idle'}`} dir={showCap ? dirOf(cap.text) : undefined} ref={capRef} aria-live="polite">
        {showCap ? (
          <p className="caption">
            <span className="said">{cap.text.slice(0, cap.said)}</span>
            <span className="said-end" />
            {cap.text.slice(cap.said)}
          </p>
        ) : !hint ? (
          <p className="caption muted">
            {status === 'asking' ? `${me} is answering you…` : companion.speaking ? `${me} is talking…` : '…'}
            <Speaking />
          </p>
        ) : null}
        {hint && <p className="lp-hint">{hint}</p>}
      </div>
    )

  const overlay: ReactNode =
    status === 'ready' ? (
      <div className="board-over center">
        <button className="big-play" onClick={() => play(pos.part, pos.step)} aria-label="Start the lesson">
          <Icon d="M7 4.5v15L19.5 12z" fill size={34} />
        </button>
        <p>
          {fresh
            ? track.kind === 'unit'
              ? `${me} is ready to sum up “${track.title}” for you`
              : solving
              ? `${me} is ready to solve “${track.title}” with you`
              : `${me} is ready to ${summary ? 'sum up' : 'teach you'} “${track.title}”`
            : `Pick up at part ${pos.part + 1}: ${part?.title}`}
        </p>
        {onNotes && (
          <button className="ghost small" onClick={onNotes}>
            Just show me the notes
          </button>
        )}
      </div>
    ) : status === 'partEnd' ? (
      <div className="board-over bottom">
        <div className="over-card">
          <p className="over-title">
            <span className="tick" aria-hidden>
              ✓
            </span>{' '}
            Part {pos.part + 1} done
          </p>
          <p className="muted small">Next up: {ps[pos.part + 1]?.title}</p>
          <div className="row wrap center-x">
            <button onClick={() => play(pos.part + 1, 0)}>Continue ▶</button>
            <button className="secondary" onClick={() => play(pos.part, 0)}>
              ↺ Replay this part
            </button>
            <button className="secondary" onClick={usePencil}>
              ✎ Ask about it
            </button>
          </div>
        </div>
      </div>
    ) : status === 'done' ? (
      <div className="board-over bottom">
        <div className="over-card">
          <p className="over-title">
            <span className="tick" aria-hidden>
              ✓
            </span>{' '}
            {what} complete
          </p>
          {next && <p className="muted small">Up next: {next.title}</p>}
          <div className="row wrap center-x">
            {next && (
              <button onClick={() => nav(next.to)} data-sfx="page">
                {nextLabel} ›
              </button>
            )}
            {doneExtra}
            <PracticeButton data={data} scope={quizScope} />
            <TeachBackLink courseId={data.course.id} scope={quizScope} />
            <button className="secondary" onClick={() => play(0, 0)}>
              ↺ From the top
            </button>
          </div>
        </div>
      </div>
    ) : null

  const subtitle =
    s.hud === 'focus' && status !== 'asking' && ((s.captions && cap.text) || hint) ? (
      <div className="board-sub">
        {s.captions && cap.text && (
          <>
            <span className="said">{cap.text.slice(0, cap.said)}</span>
            {cap.text.slice(cap.said)}
          </>
        )}
        {hint && <span className="sub-hint">{hint}</span>}
      </div>
    ) : null

  const board = (
    <BoardView
      part={part}
      partNo={pos.part}
      parts={ps.length}
      upto={upto}
      answers={answers}
      onAnswer={onAnswer}
      tool={tool}
      onTool={pickTool}
      onCircle={setCircled}
      notes={myNotes}
      onNotes={setMyNotes}
      clearKey={`${pos.part}`}
      subtitle={subtitle}
      corner={s.hud === 'focus' ? face : undefined}
    >
      {overlay}
    </BoardView>
  )

  // ---- the top bar: back to the course, the parts, the clock ----
  const partMs = ms.map((steps) => steps.reduce((a, b) => a + b, 0) || 1)
  const top = (
    <header className="lp-top">
      <BackPill name={back.name} to={back.to} />
      {modeSwitch ? (
        <div className="lp-mode">{modeSwitch}</div>
      ) : (
        summary && (
          <span className="lp-mode lp-kind" title={track.title}>
            <b>{what}</b>
            {track.kind === 'unit' && <span>{track.title}</span>}
          </span>
        )
      )}
      <div className="lp-prog" role="group" aria-label="Parts of the lesson">
        {ps.map((pt, i) => (
          <button
            key={i}
            className={`lp-seg ${i === pos.part ? 'on' : ''} ${partDone(i) ? 'done' : ''}`}
            style={{ flexGrow: partMs[i] }}
            onClick={() => play(i, 0)}
            title={`Part ${i + 1}: ${pt.title}`}
            aria-label={`Part ${i + 1}: ${pt.title}${partDone(i) ? ' (done)' : ''}`}
            aria-current={i === pos.part ? 'step' : undefined}
            data-sfx="soft"
          >
            <span className="lp-track">
              <span className="lp-fill" style={{ transform: `scaleX(${partFill(i)})` }} />
            </span>
            {partDone(i) && (
              <span className="lp-tick" aria-hidden>
                <Icon d="m6.5 12.5 3.5 3.5 7.5-8" bold size={10} />
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="lp-time">
        <button className="lp-ib" onClick={stepBack} title="Back a step (←)" aria-label="Back a step">
          <Icon d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" size={17} />
        </button>
        <span className="lp-clock">
          {clock(elapsed)} <span aria-hidden>/</span> {clock(total)}
        </span>
        <button className="lp-ib" onClick={stepFwd} title="Forward a step (→)" aria-label="Forward a step">
          <Icon d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5" size={17} />
        </button>
      </div>
    </header>
  )

  // ---- asking her ----
  const answerBox = answer && (
    <div className="lp-answer card">
      <p className="you">
        <b>You:</b> {answer.q}
      </p>
      {answer.text ? <Markdown>{answer.text}</Markdown> : <p className="muted">{answer.error ? '' : `${me} is thinking…`}</p>}
      {answer.error && <p className="error small">{answer.error}</p>}
      {!answer.busy && (
        <div className="row wrap">
          <button onClick={() => play(pos.part, pos.step)}>Continue the lesson ▶</button>
          {!answer.error && answer.text && (
            <button className="secondary" onClick={() => void ask(GO_DEEPER)} title="A fuller answer, this once">
              Go deeper
            </button>
          )}
          <button className="ghost" onClick={() => setAnswer(null)}>
            Close
          </button>
        </div>
      )}
    </div>
  )

  // Chips keep the focus in the box, so they stay open while you pick one.
  const keep = (e: React.MouseEvent) => e.preventDefault()
  const askBox = (
    <div className="lp-ask">
      <div className="ask-pop">
        {circled.length > 0 && (
          <div className="circled">
            <span>
              ✎ You circled: “{plain(circled[0]).slice(0, 70)}
              {plain(circled[0]).length > 70 ? '…' : ''}”{circled.length > 1 ? ` and ${circled.length - 1} more` : ''}
            </span>
            <button className="ghost small" onClick={() => setCircled([])} aria-label="Forget what I circled">
              ×
            </button>
          </div>
        )}
        <div className="ask-chips">
          <button className="ask-chip" onMouseDown={keep} onClick={() => play(pos.part, pos.step)} disabled={!part}>
            Say that again
          </button>
          <button className="ask-chip" onMouseDown={keep} onClick={() => void ask('Explain that last bit again, more simply.')}>
            Simpler, please
          </button>
          <button className="ask-chip" onMouseDown={keep} onClick={() => void ask('Give me another real-life example of this.')}>
            Another example
          </button>
          <button className="ask-chip" onMouseDown={keep} onClick={() => void ask('Ask me one quick question about this part, then wait for my answer.')}>
            Quiz me
          </button>
        </div>
      </div>
      <form className={`ask-row ${input.trim() ? 'has-text' : ''}`} onSubmit={submit}>
        <button type="button" className={`lp-ib pen ${pencil ? 'on' : ''}`} onClick={usePencil} title="Draw on the board, then ask about it" aria-pressed={pencil}>
          <Icon d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" size={19} />
        </button>
        <button type="button" className={`lp-ib note ${tool === 'note' ? 'on' : ''}`} onClick={useNote} title="Leave yourself a sticky note on the board" aria-pressed={tool === 'note'}>
          <Icon d="M5 4h14v11l-5 5H5zM14 20v-5h5" size={19} />
        </button>
        <input
          value={mic.listening && mic.partial ? `${input} ${mic.partial}` : input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={tool === 'pen' ? 'Circle something on the board…' : tool === 'note' ? 'Tap the board where your note goes…' : circled.length ? 'Ask about what you circled…' : 'Ask me anything'}
          aria-label={`Ask ${me}`}
        />
        {mic.available && (
          <button type="button" className={`lp-ib ${mic.listening && !call ? 'on rec' : ''}`} onClick={mic.toggle} title={mic.listening ? 'Stop listening' : 'Talk to her'}>
            <Icon d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4" size={19} />
          </button>
        )}
        <button type="button" className="lp-ib call-start" onClick={startCall} title={`Call ${me}: talk it through out loud`} aria-label={`Call ${me}`}>
          <PhoneIcon size={19} />
        </button>
        <button type="submit" className="lp-ib send" disabled={!input.trim() || !!answer?.busy} title="Send" aria-label="Send" data-sfx-off>
          <Icon d="M12 19V5M6 11l6-6 6 6" size={19} bold />
        </button>
      </form>
      {call && (
        <CallMode
          course={data.course}
          materials={data.materials}
          started={call}
          history={qa}
          lesson
          topic={`${track.title}${part ? ` · Part ${pos.part + 1}` : ''}`}
          frame={callFrame}
          onTurn={(q, sent, reply) => {
            callLast.current = { q, text: reply }
            setCircled([])
            setQa((h): ChatTurn[] => [...h, { role: 'user' as const, text: sent }, { role: 'assistant' as const, text: reply }].slice(-12))
          }}
          after={{ label: 'Continue the lesson ▶', run: () => play(posRef.current.part, posRef.current.step) }}
          onClose={(continued) => {
            setCall(null)
            if (continued) return
            // Still paused: the last thing she said stays up, with "Continue the lesson" under it.
            const last = callLast.current
            if (last) setAnswer({ q: last.q, text: last.text, busy: false, error: '' })
            else setStatus('ready')
          }}
        />
      )}
    </div>
  )

  // ---- keys and controls ----
  const hints = wide && keyHints && (
    <div className="lp-keys" aria-label="Keyboard shortcuts">
      <kbd>Space</kbd>
      <span>play</span>
      <kbd>←</kbd>
      <kbd>→</kbd>
      <span>step</span>
      <kbd>,</kbd>
      <kbd>.</kbd>
      <span>part</span>
      <button className="lp-k-all" onClick={() => openPop('keys')} aria-expanded={pop === 'keys'}>
        <kbd>?</kbd>
        <span>all keys</span>
      </button>
      <button className="lp-k-x" onClick={hideKeyHints} title="Hide these hints" aria-label="Hide the key hints">
        ×
      </button>
    </div>
  )

  const controls = (
    <div className="lp-ctrl">
      <div className="lp-ctrl-l">
        <button className={`lp-speed ${pop === 'speed' ? 'on' : ''}`} onClick={() => openPop('speed')} title="Speed" aria-expanded={pop === 'speed'} aria-haspopup="menu">
          {speedLabel(s.rate)}
          <Icon d="m6 9 6 6 6-6" size={15} />
        </button>
        {pop === 'speed' && (
          <Popover className="lp-speeds" onClose={() => setPop(null)}>
            <p className="menu-h">Her speed</p>
            {SPEEDS.map((r) => (
              <button
                key={r}
                className={`lp-speed-opt ${Math.abs(r - s.rate) < 0.01 ? 'on' : ''}`}
                onClick={() => {
                  setSpeed(r)
                  setPop(null)
                }}
                aria-pressed={Math.abs(r - s.rate) < 0.01}
              >
                {speedLabel(r)}
              </button>
            ))}
          </Popover>
        )}
      </div>
      <div className="lp-ctrl-c">
        <button className="lp-ib skip" onClick={partBack} title="Previous part (,)" aria-label="Previous part">
          <Icon d="M18 5v14L8 12zM6 5v14" fill size={20} />
        </button>
        <button className={`lp-play ${playing ? 'is-playing' : ''}`} onClick={toggle} title="Play / pause (Space)" aria-label={playing ? 'Pause' : 'Play'} disabled={status === 'question'}>
          {playing ? <Icon d="M9 5.5v13M15 5.5v13" bold size={22} /> : <Icon d="M8 5v14l11-7z" fill size={22} />}
        </button>
        <button className="lp-ib skip" onClick={partFwd} title="Next part (.)" aria-label="Next part" disabled={pos.part + 1 >= ps.length}>
          <Icon d="M6 5v14l10-7zM18 5v14" fill size={20} />
        </button>
      </div>
      <div className="lp-ctrl-r">
        <button className={`lp-ib menu-btn ${pop === 'menu' ? 'on' : ''}`} onClick={() => openPop('menu')} title="Lesson settings" aria-label="Lesson settings" aria-expanded={pop === 'menu'}>
          <Icon d="M4 7h16M4 12h16M4 17h16" size={21} />
        </button>
      </div>
      {pop === 'menu' && (
        <Menu
          onClose={() => setPop(null)}
          onNotes={onNotes}
          onRedo={onRedo}
          onKeys={() => setPop('keys')}
          track={track}
          data={data}
          quizScope={quizScope}
          prev={prev}
          next={next}
        />
      )}
      {pop === 'keys' && <KeysSheet onClose={() => setPop(null)} hidden={!keyHints} onShow={showKeyHints} />}
    </div>
  )

  const hud = s.hud
  return (
    <div
      className={`lesson-stage hud-${hud} ${wide ? 'wide' : 'narrow'} board-${usableBoard(s.boardStyle)} size-${s.boardSize} st-${status} ${answer ? 'has-answer' : ''} ${modeSwitch || summary ? 'has-mode' : ''} kind-${track.kind}`}
    >
      {top}
      <div className="lp-board">{board}</div>
      {hud !== 'focus' && <div className="lp-her">{herBig ? bust : face}</div>}
      {hud !== 'focus' && captionBox}
      {answerBox}
      {askBox}
      {hints}
      {controls}
    </div>
  )
}

/** "‹ Course name": back to the course's units. */
export function BackPill({ name, to }: { name: string; to: string }) {
  return (
    <Link className="lp-back" to={to} data-sfx="page" title={`Back to ${name}`}>
      <Icon d="m15 6-6 6 6 6" size={16} bold />
      <span>{name}</span>
    </Link>
  )
}

/** A small card that floats above the controls and closes when you click anywhere else. */
function Popover({ className, onClose, children }: { className: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('[aria-expanded]')) onClose()
    }
    window.addEventListener('pointerdown', h)
    return () => window.removeEventListener('pointerdown', h)
  }, [onClose])
  return (
    <div className={`lp-popover card ${className}`} ref={ref}>
      {children}
    </div>
  )
}

const KEYS: [string[], string][] = [
  [['Space'], 'Play or pause'],
  [['←', '→'], 'Back or forward a step'],
  [[',', '.'], 'Previous or next part'],
  [['?'], 'Show these keys'],
  [['Esc'], 'Close a menu'],
]
function KeysSheet({ onClose, hidden, onShow }: { onClose: () => void; hidden: boolean; onShow: () => void }) {
  return (
    <Popover className="lp-keysheet" onClose={onClose}>
      <p className="menu-h">Keyboard</p>
      <dl>
        {KEYS.map(([ks, what]) => (
          <div key={what}>
            <dt>
              {ks.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      {hidden && (
        <button className="ghost small" onClick={onShow}>
          Show the key hints again
        </button>
      )}
    </Popover>
  )
}

function Speaking() {
  const c = useCompanion()
  return c.speaking ? (
    <span className="ls-wave" aria-label="speaking">
      <i />
      <i />
      <i />
    </span>
  ) : null
}

function Icon({ d, fill, bold, size = 20 }: { d: string; fill?: boolean; bold?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="ico">
      <path d={d} fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={bold ? 2.6 : 1.9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** "Quiz me on this": a short quiz on this lesson or unit (bank questions, or new ones written for it). */
function PracticeButton({ data, scope, className }: { data: CourseData; scope: QuizScope | null; className?: string }) {
  return scope ? <QuizMeButton data={data} scope={scope} className={className} /> : null
}

/** How lessons look and run: layout, board, writing size, pauses, captions. In the lesson's menu and in Settings. */
export function LessonLook() {
  const s = useSettings()
  // board looks unlocked with the girl you study with
  const her = useRewards()
  return (
    <>
      <p className="menu-h">Layout</p>
      <div className="hud-pick">
        {HUDS.map((h) => (
          <button key={h.id} className={`hud-opt ${s.hud === h.id ? 'on' : ''}`} onClick={() => saveSettings({ hud: h.id })} aria-pressed={s.hud === h.id} title={h.note}>
            <HudThumb id={h.id} />
            <span>{h.label}</span>
          </button>
        ))}
      </div>
      <p className="menu-h">Board</p>
      <div className="seg-pick">
        {[...BOARDS, ...unlockedBoards(her)].map((b) => (
          <button key={b.id} className={`swatch sw-${b.id} ${usableBoard(s.boardStyle, her) === b.id ? 'on' : ''}`} onClick={() => saveSettings({ boardStyle: b.id })} aria-pressed={usableBoard(s.boardStyle, her) === b.id}>
            {b.label}
          </button>
        ))}
      </div>
      <p className="menu-h">Writing size</p>
      <div className="seg-pick">
        {(['s', 'm', 'l'] as const).map((z) => (
          <button key={z} className={`swatch ${s.boardSize === z ? 'on' : ''}`} onClick={() => saveSettings({ boardSize: z })} aria-pressed={s.boardSize === z}>
            {{ s: 'Small', m: 'Medium', l: 'Large' }[z]}
          </button>
        ))}
      </div>
      <Toggle checked={s.pauseParts} onChange={(v) => saveSettings({ pauseParts: v })} label="Stop after each part" note="In full lessons she waits for you before the next part. Summaries flow straight on." />
      <Toggle checked={s.autoTeach} onChange={(v) => saveSettings({ autoTeach: v })} label="Start teaching when a lesson opens" />
      <Toggle checked={s.captions} onChange={(v) => saveSettings({ captions: v })} label="Captions" />
      <Toggle
        checked={s.prepareNext}
        onChange={(v) => saveSettings({ prepareNext: v })}
        label="Get the next lesson ready while I study"
        note="So it starts straight away. Uses a little of your Claude usage ahead of time."
      />
    </>
  )
}

/** The lesson's own menu (≡): how it looks and runs, her voice, the notes, and this lesson's place in the course. */
function Menu({
  onClose,
  onNotes,
  onRedo,
  onKeys,
  track,
  data,
  quizScope,
  prev,
  next,
}: {
  data: CourseData
  quizScope: QuizScope | null
  onClose: () => void
  onNotes?: () => void
  onRedo: () => void
  onKeys: () => void
  track: Track
  prev?: PlayerLink
  next?: PlayerLink
}) {
  const wide = useMedia('(min-width: 900px)')
  return (
    <Popover className="ls-menu" onClose={onClose}>
      <div className="menu-actions">
        {onNotes && (
          <button className="secondary small" onClick={onNotes}>
            <Icon d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5" size={16} />
            Notes
          </button>
        )}
        {!track.doneAt ? (
          <button className="secondary small" onClick={() => void setTrackDone(track, true)}>
            ✓ {track.kind === 'full' ? 'Mark as studied' : track.kind === 'solve' ? 'Mark as done' : 'Mark summary as done'}
          </button>
        ) : (
          <button className="ghost small" onClick={() => void setTrackDone(track, false)}>
            {track.kind === 'full' ? 'Studied' : track.kind === 'solve' ? 'Done' : 'Summary done'} ✓ (undo)
          </button>
        )}
        <PracticeButton data={data} scope={quizScope} className="secondary small" />
        <TeachBackLink courseId={data.course.id} scope={quizScope} className="secondary small" />
        <MuteButton />
        {wide && (
          <button className="ghost small" onClick={onKeys}>
            Keyboard keys
          </button>
        )}
      </div>
      <LessonLook />
      <AnswerLengthPick />
      {(prev || next) && (
        <div className="menu-lessons">
          {prev ? (
            <Link className="btn ghost small" to={prev.to} data-sfx="page" title={prev.title}>
              ‹ <span>{prev.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link className="btn ghost small" to={next.to} data-sfx="page" title={next.title}>
              <span>{next.title}</span> ›
            </Link>
          )}
        </div>
      )}
      <div className="row wrap menu-foot">
        <ConfirmButton className="ghost small" ask={track.kind === 'full' ? 'Make this board lesson again from scratch?' : track.kind === 'solve' ? 'Solve this problem again from scratch?' : 'Make this summary again from scratch?'} onConfirm={onRedo}>
          ↺ {track.kind === 'solve' ? 'Solve it again' : `Redo this ${track.kind === 'full' ? 'lesson' : 'summary'}`}
        </ConfirmButton>
      </div>
    </Popover>
  )
}

/** A little picture of each layout. */
export function HudThumb({ id }: { id: HudId }) {
  return (
    <svg viewBox="0 0 60 40" className="hud-thumb" aria-hidden>
      <rect x="0.5" y="0.5" width="59" height="39" rx="4" className="t-bg" />
      <rect x="20" y="3" width="20" height="1.6" rx="0.8" className="t-prog" />
      {id === 'classroom' && (
        <>
          <rect x="3" y="7" width="31" height="30" rx="5" className="t-board" />
          <circle cx="47" cy="13" r="5.5" className="t-her" />
          <rect x="39" y="21" width="16" height="2.2" rx="1.1" className="t-cap" />
          <rect x="39" y="24.5" width="11" height="2" rx="1" className="t-cap dim" />
          <rect x="39" y="30" width="16" height="2.4" rx="1.2" className="t-ask" />
          <circle cx="47" cy="35.5" r="1.8" className="t-bar" />
        </>
      )}
      {id === 'focus' && (
        <>
          <rect x="3" y="7" width="54" height="22" rx="5" className="t-board" />
          <circle cx="51" cy="12" r="3.5" className="t-her" />
          <rect x="16" y="24" width="28" height="2.2" rx="1.1" className="t-cap" />
          <rect x="16" y="31" width="28" height="2.4" rx="1.2" className="t-ask" />
          <circle cx="30" cy="35.8" r="1.8" className="t-bar" />
        </>
      )}
      {id === 'face' && (
        <>
          <circle cx="13" cy="15" r="7.5" className="t-her" />
          <rect x="5" y="25" width="16" height="2.2" rx="1.1" className="t-cap" />
          <rect x="5" y="30" width="16" height="2.4" rx="1.2" className="t-ask" />
          <circle cx="13" cy="35.5" r="1.8" className="t-bar" />
          <rect x="25" y="7" width="32" height="30" rx="5" className="t-board" />
        </>
      )}
    </svg>
  )
}

/** "Her answers: Short / Normal / Detailed": how long she answers you everywhere (in Settings, the lesson menu and the
 *  Tutor chat). */
export function AnswerLengthPick({ title = 'Her answers', compact = false }: { title?: string; compact?: boolean }) {
  const s = useSettings()
  const pick = (a: AnswerLength) => saveSettings({ answerLength: a })
  return (
    <div className={`answer-pick ${compact ? 'compact' : ''}`}>
      <p className="menu-h">{title}</p>
      <div className="seg-pick" role="radiogroup" aria-label={title}>
        {ANSWER_LENGTHS.map((a) => (
          <button
            key={a.id}
            role="radio"
            className={`swatch ${s.answerLength === a.id ? 'on' : ''}`}
            onClick={() => pick(a.id)}
            aria-checked={s.answerLength === a.id}
            title={a.note}
            data-sfx="toggle"
          >
            {a.label}
          </button>
        ))}
      </div>
      {!compact && <p className="muted small answer-note">{ANSWER_LENGTHS.find((a) => a.id === s.answerLength)?.note}.</p>}
    </div>
  )
}
