// The board lesson player: she teaches the lesson one part at a time, writing and drawing on the board as she talks,
// stops for your answers to her questions and after each part, and answers anything you ask (or circle) on the way.
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { chatStream, type ChatTurn, lessonQuestion } from '../../lib/ai'
import { boardFor, itemText, lineId, parseLineId, parts, stepMs } from '../../lib/board'
import { createAttempt } from '../../lib/attempts'
import { rewardEvent, unlockedBoards } from '../../lib/rewards'
import { db, type Lesson } from '../../lib/db'
import { line } from '../../lib/lines'
import { useMedia } from '../../lib/motion'
import { BUST } from '../../lib/rigs'
import { type BoardStyle, getSettings, type HudId, nameOf, saveSettings, useSettings } from '../../lib/settings'
import { sfx } from '../../lib/sfx'
import { type Mood, read, type Reading, type ReadingLine, readingProgress, setLiveRate, setMood, speakable, toLines, useCompanion, useMic } from '../../lib/voice'
import type { CourseData } from '../../pages/CourseLayout'
import { Arch, Emote, FACE, MuteButton } from '../Companion'
import { ConfirmButton } from '../Confirm'
import { Markdown } from '../Markdown'
import { MommyRig } from '../MommyRig'
import { Toggle } from '../Toggle'
import { CallMode, callTurn, type MicStart, PhoneIcon, placeCall } from '../CallMode'
import { BoardView } from './BoardView'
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

const SPEEDS = [0.75, 0.95, 1.15, 1.35, 1.6]
const speedLabel = (r: number) => `${Math.round((r / 0.95) * 10) / 10}x`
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

export function BoardLesson({
  data,
  lesson,
  onNotes,
  onRedo,
  next,
}: {
  data: CourseData
  lesson: Lesson
  onNotes: () => void
  onRedo: () => void
  next?: Lesson
}) {
  const s = useSettings()
  const me = nameOf(s)
  const wide = useMedia('(min-width: 1080px)')
  const nav = useNavigate()
  const ps = useMemo(() => parts(lesson.board!, data.questions.filter((q) => q.lessonId === lesson.id)), [lesson.board, lesson.id, data.questions])

  const start = useMemo<Pos>(() => {
    const at = lesson.boardAt
    if (!at || !ps[at.part]) return { part: 0, step: 0 }
    return { part: at.part, step: Math.min(at.step, ps[at.part].steps.length - 1) }
    // only where we start
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [pos, setPos] = useState<Pos>(start)
  const [upto, setUpto] = useState(start.step - 1)
  const [status, setStatus] = useState<Status>('ready')
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [pencil, setPencil] = useState(false)
  const [circled, setCircled] = useState<string[]>([])
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [qa, setQa] = useState<ChatTurn[]>([])
  const [menu, setMenu] = useState(false)
  const [cap, setCap] = useState({ text: '', said: 0, frac: 0 })

  const answersRef = useRef(answers)
  const posRef = useRef(pos)
  posRef.current = pos
  const reading = useRef<Reading | null>(null)
  const capLines = useRef<ReadingLine[]>([])
  const token = useRef(0)
  const saved = useRef(start.part)
  const ctrl = useRef<AbortController | null>(null)

  const save = (p: Pos | null) => {
    void db.lessons.update(lesson.id, { boardAt: p })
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
    setPencil(false)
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
      void db.lessons.update(lesson.id, { completedAt: lesson.completedAt ?? Date.now(), boardAt: null })
      speak([{ id: 'end', text: line('lessonDone') }], undefined, 'proud')
      rewardEvent('lesson', { id: lesson.id, title: lesson.title, voice: 'emote' })
      return
    }
    saved.current = p + 1
    save({ part: p + 1, step: 0 })
    if (!getSettings().pauseParts) return play(p + 1, 0)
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
    rewardEvent('answer', { right: ok, source: 'board', terms: lesson.keyTerms, voice: 'emote' })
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
  const speed = () => {
    const i = SPEEDS.findIndex((x) => x > s.rate + 0.01)
    const r = SPEEDS[i < 0 ? 0 : i]
    saveSettings({ rate: r })
    setLiveRate(r)
  }

  const keys = useRef({ toggle, stepBack, stepFwd, partBack, partFwd })
  keys.current = { toggle, stepBack, stepFwd, partBack, partFwd }
  useEffect(() => {
    let spaceDown = false
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || t?.closest('input, textarea, select, [contenteditable="true"], .ls-menu')) return
      const k = keys.current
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

  // Get the next lesson's board ready in the background, a little while into this one.
  useEffect(() => {
    if (!next || next.board || !getSettings().prepareNext) return
    const nextUnit = data.units.find((u) => u.id === next.unitId)
    if (!nextUnit) return
    const t = window.setTimeout(() => {
      void boardFor(data, nextUnit, next, { signal: new AbortController().signal, onProgress: () => {} }).catch(() => {})
    }, 20000)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.id])

  // Start teaching as soon as the lesson opens; stop when you leave.
  useEffect(() => {
    const t = getSettings().autoTeach ? window.setTimeout(() => play(start.part, start.step), 450) : 0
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
      let n = Math.min(l.text.length, Math.max(0, pr.chars))
      const sp = l.text.indexOf(' ', n)
      n = n === 0 ? 0 : sp < 0 ? l.text.length : sp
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
      setCap((c) => (c.text === l.text && c.said === n && c.frac === frac ? c : { text: l.text, said: n, frac }))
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
    setPencil(false)
    setInput('')
    sfx.send()
    setMood('thinking')
    const { part: p } = posRef.current
    const st = ps[p]?.steps[Math.max(0, upto)]
    const board = (ps[p]?.steps ?? []).filter((x) => x.step <= upto).flatMap((x) => x.items.map(itemText))
    const userText = lessonQuestion({ lesson: lesson.title, part: ps[p]?.title ?? '', board, said: st?.say ?? '', circled, question: q })
    setAnswer({ q, text: '', busy: true, error: '' })
    setCircled([])
    try {
      const reply = await chatStream(data.course, data.materials, [...qa, { role: 'user', text: userText }], (full) => setAnswer((a) => a && { ...a, text: full }), c.signal)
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
    setPencil(false)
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
    return lessonQuestion({ lesson: lesson.title, part: ps[p]?.title ?? '', board, said: st?.say ?? '', circled, question: q })
  }
  const usePencil = () => {
    if (!pencil) {
      if (status === 'playing') pause()
      setPencil(true)
      sfx.toggle(true)
    } else {
      setPencil(false)
      sfx.toggle(false)
    }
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
  const her = (big: boolean) =>
    big ? (
      <Arch className="ls-arch" />
    ) : (
      <div className="ls-face">
        <MommyRig rig={BUST} view={FACE} label={`${me} (tap her)`} />
        <Emote className="mini" />
      </div>
    )

  const caption = s.captions && cap.text && status !== 'asking' && (
    <p className="caption" aria-live="polite">
      <span className="said">{cap.text.slice(0, cap.said)}</span>
      {cap.text.slice(cap.said)}
    </p>
  )

  const hint =
    status === 'question' ? 'Pick an answer on the board.' : status === 'paused' ? 'Paused. Press play when you’re ready.' : status === 'ready' && !fresh ? 'Press play to pick up where you left off.' : ''

  const overlay: ReactNode =
    status === 'ready' ? (
      <div className="board-over center">
        <button className="big-play" onClick={() => play(pos.part, pos.step)} aria-label="Start the lesson">
          <span aria-hidden>▶</span>
        </button>
        <p>{fresh ? `${me} is ready to teach you “${lesson.title}”` : `Pick up at part ${pos.part + 1}: ${part?.title}`}</p>
        <button className="ghost small" onClick={onNotes}>
          Just show me the notes
        </button>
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
            Lesson complete
          </p>
          <div className="row wrap center-x">
            {next && (
              <button onClick={() => nav(`/c/${data.course.id}/lesson/${next.id}`)} data-sfx="page">
                Next lesson ›
              </button>
            )}
            <PracticeButton data={data} lesson={lesson} />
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
      pencil={pencil}
      onCircle={setCircled}
      clearKey={`${pos.part}`}
      subtitle={subtitle}
      corner={s.hud === 'focus' ? her(false) : undefined}
    >
      {overlay}
    </BoardView>
  )

  const bar = (
    <div className="ls-bar">
      <div className="segs" role="group" aria-label="Parts">
        {ps.map((pt, i) => (
          <button key={i} className={`seg ${i === pos.part ? 'on' : ''} ${partDone(i) ? 'done' : ''}`} onClick={() => play(i, 0)} title={`Part ${i + 1}: ${pt.title}`} data-sfx="soft">
            <span className="seg-fill" style={{ transform: `scaleX(${partFill(i)})` }} />
            {partDone(i) && <span className="seg-tick">✓</span>}
          </button>
        ))}
      </div>
      <div className="ctrls">
        <span className="time">
          {clock(elapsed)} / {clock(total)}
        </span>
        <span className="grow" />
        <button className="icon-btn speed" onClick={speed} title="Speed">
          {speedLabel(s.rate)}
        </button>
        <button className="icon-btn" onClick={stepBack} title="Back a step (←)" aria-label="Back a step">
          <Icon d="M11 6 5 12l6 6M19 6l-6 6 6 6" />
        </button>
        <button className="icon-btn play" onClick={toggle} title="Play / pause (Space)" aria-label={status === 'playing' ? 'Pause' : 'Play'} disabled={status === 'question'}>
          {status === 'playing' ? <Icon d="M8 5v14M16 5v14" /> : <Icon d="M7 4.5v15L19.5 12z" fill />}
        </button>
        <button className="icon-btn" onClick={stepFwd} title="Next step (→)" aria-label="Next step">
          <Icon d="m13 6 6 6-6 6M5 6l6 6-6 6" />
        </button>
        <MuteButton compact />
        <button className={`icon-btn ${menu ? 'on' : ''}`} onClick={() => setMenu((m) => !m)} title="Lesson settings" aria-expanded={menu}>
          <Icon d="M5 12h.01M12 12h.01M19 12h.01" bold />
        </button>
      </div>
      <p className="keys muted small">Space play/pause · ← → step · , . part</p>
      {menu && <Menu onClose={() => setMenu(false)} onNotes={onNotes} onRedo={onRedo} lesson={lesson} />}
    </div>
  )

  const askBox = (
    <div className="ls-ask">
      {answer && (
        <div className="answer card">
          <p className="you">
            <b>You:</b> {answer.q}
          </p>
          {answer.text ? <Markdown>{answer.text}</Markdown> : <p className="muted">{answer.error ? '' : `${me} is thinking…`}</p>}
          {answer.error && <p className="error small">{answer.error}</p>}
          {!answer.busy && (
            <div className="row wrap">
              <button onClick={() => play(pos.part, pos.step)}>Continue the lesson ▶</button>
              <button className="ghost" onClick={() => setAnswer(null)}>
                Close
              </button>
            </div>
          )}
        </div>
      )}
      {circled.length > 0 && (
        <div className="circled">
          <span>
            ✎ You circled: “{circled[0].slice(0, 70)}
            {circled[0].length > 70 ? '…' : ''}”{circled.length > 1 ? ` and ${circled.length - 1} more` : ''}
          </span>
          <button className="ghost small" onClick={() => setCircled([])} aria-label="Forget what I circled">
            ×
          </button>
        </div>
      )}
      <form className="ask-row" onSubmit={submit}>
        <button type="button" className={`icon-btn ${pencil ? 'on' : ''}`} onClick={usePencil} title="Draw on the board, then ask about it" aria-pressed={pencil}>
          <Icon d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" />
        </button>
        <input
          value={mic.listening && mic.partial ? `${input} ${mic.partial}` : input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={pencil ? 'Circle something on the board, then ask…' : circled.length ? 'Ask about what you circled…' : 'Ask me anything…'}
          aria-label={`Ask ${me}`}
        />
        {mic.available && (
          <button type="button" className={`icon-btn ${mic.listening && !call ? 'on rec' : ''}`} onClick={mic.toggle} title={mic.listening ? 'Stop listening' : 'Talk to her'}>
            <Icon d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4" />
          </button>
        )}
        <button type="button" className="icon-btn call-start" onClick={startCall} title={`Call ${me}: talk it through out loud`} aria-label={`Call ${me}`}>
          <PhoneIcon size={20} />
        </button>
        <button type="submit" className="icon-btn send" disabled={!input.trim() || !!answer?.busy} title="Send" data-sfx-off>
          <Icon d="M4 12 20 4l-6 16-3-7z" />
        </button>
      </form>
      {call && (
        <CallMode
          course={data.course}
          materials={data.materials}
          started={call}
          history={qa}
          lesson
          topic={`${lesson.title}${part ? ` · Part ${pos.part + 1}` : ''}`}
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
      <div className="ask-chips">
        <button className="ask-chip" onClick={() => play(pos.part, pos.step)} disabled={!part}>
          Say that again
        </button>
        <button className="ask-chip" onClick={() => void ask('Explain that last bit again, more simply.')}>
          Simpler, please
        </button>
        <button className="ask-chip" onClick={() => void ask('Give me another real-life example of this.')}>
          Another example
        </button>
        <button className="ask-chip" onClick={() => void ask('Ask me one quick question about this part, then wait for my answer.')}>
          Quiz me
        </button>
      </div>
    </div>
  )

  const tutor = (big: boolean) => (
    <div className="ls-tutor">
      {her(big)}
      <div className="ls-say">
        <span className="ls-name">
          {me}
          <Speaking />
        </span>
        {caption || <p className="caption muted">{hint || (status === 'asking' ? 'Answering you below…' : '…')}</p>}
        {hint && caption && <p className="hint small">{hint}</p>}
      </div>
    </div>
  )

  const hud = s.hud
  return (
    <div className={`lesson-stage hud-${hud} ${wide ? 'wide' : 'narrow'} board-${s.boardStyle} size-${s.boardSize}`}>
      {hud === 'focus' ? (
        <>
          <div className="ls-main">
            {board}
            {bar}
          </div>
          <div className="ls-side">
            {askBox}
          </div>
        </>
      ) : hud === 'face' ? (
        <>
          <div className="ls-side">
            {tutor(true)}
            {wide && askBox}
          </div>
          <div className="ls-main">
            {board}
            {bar}
            {!wide && askBox}
          </div>
        </>
      ) : (
        <>
          <div className="ls-main">
            {board}
            {wide && bar}
          </div>
          <div className="ls-side">
            {tutor(wide)}
            {!wide && bar}
            {askBox}
          </div>
        </>
      )}
    </div>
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

function Icon({ d, fill, bold }: { d: string; fill?: boolean; bold?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden className="ico">
      <path d={d} fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={bold ? 3.2 : 1.9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function PracticeButton({ data, lesson }: { data: CourseData; lesson: Lesson }) {
  const nav = useNavigate()
  const qs = data.questions.filter((q) => q.lessonId === lesson.id)
  if (!qs.length) return null
  return (
    <button
      className="secondary"
      onClick={async () => {
        const id = await createAttempt(data.course.id, 'practice', `Practice: ${lesson.title}`, qs.map((q) => q.id))
        nav(`/c/${data.course.id}/attempt/${id}`)
      }}
    >
      Practise {qs.length} questions
    </button>
  )
}

/** How lessons look and run: layout, board, writing size, pauses, captions. In the lesson's menu and in Settings. */
export function LessonLook() {
  const s = useSettings()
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
        {[...BOARDS, ...unlockedBoards()].map((b) => (
          <button key={b.id} className={`swatch sw-${b.id} ${s.boardStyle === b.id ? 'on' : ''}`} onClick={() => saveSettings({ boardStyle: b.id })} aria-pressed={s.boardStyle === b.id}>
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
      <Toggle checked={s.pauseParts} onChange={(v) => saveSettings({ pauseParts: v })} label="Stop after each part" note="She waits for you before the next part." />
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

/** The lesson's own menu. */
function Menu({ onClose, onNotes, onRedo, lesson }: { onClose: () => void; onNotes: () => void; onRedo: () => void; lesson: Lesson }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('[aria-expanded]')) onClose()
    }
    window.addEventListener('pointerdown', h)
    return () => window.removeEventListener('pointerdown', h)
  }, [onClose])
  return (
    <div className="ls-menu card" ref={ref}>
      <LessonLook />
      <div className="row wrap menu-actions">
        <button className="secondary small" onClick={onNotes}>
          Read the notes instead
        </button>
        {!lesson.completedAt ? (
          <button className="secondary small" onClick={() => db.lessons.update(lesson.id, { completedAt: Date.now() })}>
            Mark as studied
          </button>
        ) : (
          <button className="ghost small" onClick={() => db.lessons.update(lesson.id, { completedAt: null })}>
            Studied ✓ (undo)
          </button>
        )}
        <ConfirmButton className="ghost small" ask="Make this board lesson again from scratch?" onConfirm={onRedo}>
          Redo this lesson
        </ConfirmButton>
      </div>
    </div>
  )
}

/** A little picture of each layout. */
export function HudThumb({ id }: { id: HudId }) {
  return (
    <svg viewBox="0 0 60 40" className="hud-thumb" aria-hidden>
      <rect x="0.5" y="0.5" width="59" height="39" rx="4" className="t-bg" />
      {id === 'classroom' && (
        <>
          <rect x="4" y="4" width="34" height="24" rx="2" className="t-board" />
          <circle cx="48" cy="12" r="6" className="t-her" />
          <rect x="41" y="21" width="15" height="3" rx="1.5" className="t-cap" />
          <rect x="41" y="26" width="12" height="2" rx="1" className="t-cap dim" />
          <rect x="4" y="32" width="52" height="4" rx="2" className="t-bar" />
        </>
      )}
      {id === 'focus' && (
        <>
          <rect x="4" y="4" width="52" height="26" rx="2" className="t-board" />
          <circle cx="50" cy="10" r="4" className="t-her" />
          <rect x="14" y="24" width="32" height="3" rx="1.5" className="t-cap" />
          <rect x="4" y="33" width="52" height="3" rx="1.5" className="t-bar" />
        </>
      )}
      {id === 'face' && (
        <>
          <rect x="4" y="4" width="22" height="32" rx="8" className="t-arch" />
          <circle cx="15" cy="16" r="7" className="t-her" />
          <rect x="30" y="4" width="26" height="24" rx="2" className="t-board" />
          <rect x="30" y="32" width="26" height="4" rx="2" className="t-bar" />
        </>
      )}
    </svg>
  )
}
