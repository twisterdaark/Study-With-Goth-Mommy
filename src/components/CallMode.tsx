// Call mode: a hands-free voice call with her, like a phone call. You talk, she thinks, she answers out loud with
// captions, and then she listens again, round and round until you hang up. You can mute your mic, type instead, or
// tap her to cut in.
import { dropMathSigns } from '../lib/money'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { chatStream, type ChatTurn } from '../lib/ai'
import { createEar, type Ear } from '../lib/callEar'
import { type Dictation, getDictation, inClaude } from '../lib/claude'
import type { Course, Material } from '../lib/db'
import { dirOf, stageArabic } from '../lib/lang'
import { fill, fillArabic } from '../lib/lines'
import { useMedia } from '../lib/motion'
import { nameOf, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { releaseMic, micLanguage, mouthNow, noArabicMic, read, type Reading, type ReadingLine, readingProgress, setMood, speakable, stopSpeaking, toLines, useCompanion } from '../lib/voice'
import { MuteButton } from './Companion'
import { MommyRig } from './MommyRig'
import './CallMode.css'

// ---------- the microphone ----------
// The dictation capability is fetched ahead of time, so the call button can start it straight from the click
// (it refuses to start once anything has been awaited).
let dict: Dictation | null | undefined
void getDictation().then((d) => (dict = d))

/** What starting the mic said: null when it is listening, or the error code ('unready' if the call came too soon). */
export type MicStart = Promise<string | null>
const startMic = (): MicStart => {
  if (!dict) return Promise.resolve(dict === null ? 'unavailable' : 'unready')
  // A box you were dictating into doesn't get the call's words.
  releaseMic()
  const language = micLanguage()
  return dict.start(language ? { language } : undefined).then(
    () => null,
    (e: { code?: string }) => {
      if (e?.code !== 'unavailable' || !language) return e?.code ?? 'upstream_error'
      noArabicMic()
      return 'no_arabic'
    },
  )
}

/** Call this straight from the click that opens a call: the microphone may only start from a click. */
export function placeCall(): MicStart {
  stopSpeaking()
  return startMic()
}

type Phase = 'connecting' | 'greeting' | 'listening' | 'thinking' | 'speaking' | 'tap' | 'muted' | 'typing' | 'ended'

const LABEL: Record<Phase, string> = {
  connecting: 'Connecting…',
  greeting: 'Speaking…',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  tap: 'Tap to talk',
  muted: 'Your mic is muted',
  typing: 'Type to her',
  ended: 'Call ended',
}

/** How each thing you say reaches her, so she answers like it's a call. */
export function callTurn(said: string): string {
  return `(We're on a voice call: I'm talking and you're answering out loud. Plain spoken words, no lists, tables, headings or written-out formulas. Ask me something back when it helps.)\n\n${said}`
}

const GREET = ['Hey, {you}. I’m listening.', 'Mm, there you are, {you}. Talk to me.', 'Hi, {you}. What’s on your mind?']
const GREET_LESSON = ['Hey, {you}. I’ve paused the lesson. What’s on your mind?', 'Lesson’s on hold, {you}. Ask me anything.']
const GREET_AR = ['أهلًا يا {you}. أنا هنا وأسمعك.', 'أهلًا يا {you}. ما السؤال؟']
const GREET_LESSON_AR = ['أوقفت الدرس يا {you}. ما السؤال؟']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms))

function micNote(code: string): string {
  switch (code) {
    case 'unavailable':
      return inClaude
        ? 'Talking isn’t available in this window. It works in Chrome or Edge at claude.ai and in the main window of the Claude desktop app. You can type, and she’ll still answer out loud.'
        : 'Talking to her needs the app opened inside Claude. You can type, and she’ll still answer out loud.'
    case 'no_arabic':
      return 'The microphone can’t listen in Arabic here. Tap to talk in your browser’s language, or type in Arabic, and she’ll still answer out loud.'
    case 'not_granted':
      return 'The microphone is off for this app. Turn dictation back on in the app’s Permissions menu, or type, and she’ll still answer out loud.'
    case 'dismissed':
      return 'Allow the microphone when it asks, and she can hear you.'
    case 'rate_limited':
      return 'The microphone is busy just now. Tap to try again.'
    case 'hidden':
      return 'The call went quiet while the window was hidden. Tap to talk again.'
    case 'time_limit':
      return 'That was a long one! Tap to keep talking.'
    case 'no_gesture':
      return 'Tap once to keep talking. Your mic then stays on for the rest of the call (she still won’t hear herself).'
    case 'unready':
    case 'stopped':
      return ''
    default:
      return 'The microphone cut out. Tap to try again.'
  }
}

export interface CallProps {
  course: Course
  materials: Material[]
  /** What starting the mic from the call button said (see placeCall). */
  started: MicStart
  /** Earlier talk she should remember: the chat so far, or what you asked in this lesson. */
  history?: ChatTurn[]
  /** Shown under her name, like the lesson's title. */
  topic?: string
  /** True when the call comes from a lesson (she greets you with that). */
  lesson?: boolean
  /** Wraps what you said before it goes to her (the lesson's context on the first question). */
  frame?: (said: string, first: boolean) => string
  /** Each finished exchange: what you said, what was sent, and her reply. */
  onTurn?: (said: string, sent: string, reply: string) => void
  /** Offered on the "call ended" card, like "Continue the lesson". */
  after?: { label: string; run: () => void }
  /** The call is over and has faded out (`continued`: they picked the "after" action). */
  onClose: (continued: boolean) => void
}

export function CallMode({ course, materials, started, history = [], topic, lesson, frame, onTurn, after, onClose }: CallProps) {
  const s = useSettings()
  const me = nameOf(s)
  const wide = useMedia('(min-width: 640px)')
  const [phase, setPhaseState] = useState<Phase>('connecting')
  const [secs, setSecs] = useState(0)
  const [, setTick] = useState(0)
  const [you, setYou] = useState('')
  const [reply, setReply] = useState('')
  const [lines, setLines] = useState<ReadingLine[]>([])
  const [cap, setCap] = useState({ index: 0, said: 0 })
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [micOff, setMicOff] = useState(false)
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const [closing, setClosing] = useState(false)
  const [turns, setTurns] = useState(0)

  // The loop runs on refs: replies and readings finish long after the render that started them.
  const phaseRef = useRef<Phase>('connecting')
  const setPhase = (p: Phase) => {
    phaseRef.current = p
    setPhaseState(p)
  }
  const turn = useRef(0)
  const hist = useRef<ChatTurn[]>(seed(history))
  const asked = useRef(0)
  const ctrl = useRef<AbortController | null>(null)
  const reading = useRef<Reading | null>(null)
  const capLines = useRef<ReadingLine[]>([])
  /** The mic is on (or starting), and whether we want it on: a late "stopped" from an old stop must not leave her deaf. */
  const micLive = useRef(false)
  const micWanted = useRef(false)
  const micOffRef = useRef(false)
  const typingRef = useRef(false)
  /** The mic needs a tap before it can start again. */
  const needTap = useRef(false)
  /** The mic can't be restarted without a tap here, so it stays on for the call and her turns are simply not heard. */
  const holdOpen = useRef(false)
  const ended = useRef(false)
  const t0 = useRef(0)
  const ear = useRef<Ear | null>(null)
  const lives = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const talk = useRef<HTMLDivElement>(null)

  const stopReading = () => {
    reading.current?.stop()
    reading.current = null
  }
  const stopMic = () => {
    micWanted.current = false
    void dict?.stop().catch(() => {})
  }
  /** Start the mic now. Inside a click this counts as the click that started it. */
  const startMicNow = (my: number) => {
    micWanted.current = true
    void startMic().then((err) => {
      if (!err) return
      micWanted.current = false
      if (my === turn.current && !ended.current) micTrouble(err)
    })
  }

  /** Hand the line back to you: she listens (or waits for your typing). `tap` is true inside a click. */
  const listen = (tap = false) => {
    const my = ++turn.current
    if (ended.current) return
    if (typingRef.current || dict === null) return setPhase('typing')
    if (micOffRef.current) return setPhase('muted')
    if (needTap.current && !tap) return setPhase('tap')
    needTap.current = false
    setMood('idle')
    ear.current?.open()
    setPhase('listening')
    if (micWanted.current && micLive.current) return
    ear.current?.reset()
    // Straight from here, with nothing awaited first, so a click still counts as the click that started it.
    startMicNow(my)
  }

  const micTrouble = (code: string) => {
    ear.current?.close()
    // This window wants a click for every start: one tap now, then the mic stays on for the rest of the call.
    if (code === 'no_gesture') holdOpen.current = true
    const msg = micNote(code)
    if (code === 'unavailable' || code === 'not_granted') {
      setNote(msg)
      typingRef.current = true
      setTyping(true)
      if (phaseRef.current === 'listening' || phaseRef.current === 'tap') setPhase('typing')
      return
    }
    setNote(msg)
    needTap.current = true
    if (phaseRef.current === 'listening') setPhase('tap')
  }

  /** Send what you said, and speak her answer. */
  const send = async (said: string) => {
    const q = said.trim()
    if (!q || ended.current) return
    const my = ++turn.current
    ear.current?.close()
    // She doesn't listen while she thinks and talks (so she never hears herself).
    if (!holdOpen.current) stopMic()
    stopReading()
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    setYou(q)
    setReply('')
    setLines([])
    setError('')
    setNote('')
    setPhase('thinking')
    setMood('thinking')
    sfx.send()
    const sent = frame ? frame(q, asked.current === 0) : callTurn(q)
    try {
      const full = await chatStream(course, materials, [...hist.current, { role: 'user', text: sent }], (t) => my === turn.current && setReply(t), c.signal, undefined, 'call')
      if (my !== turn.current || c.signal.aborted) return
      asked.current++
      setTurns(asked.current)
      hist.current = [...hist.current, { role: 'user' as const, text: sent }, { role: 'assistant' as const, text: full }].slice(-12)
      onTurn?.(q, sent, full)
      setReply(full)
      speak(full, my, 'gentle')
    } catch (e) {
      if (my !== turn.current || c.signal.aborted) return
      setError(`${e instanceof Error ? e.message : String(e)} Say that again?`)
      setMood('sad')
      listen()
    }
  }

  /** Say `words` with captions, then hand the line back. */
  const speak = (words: string, my: number, mood: 'gentle' | 'happy', silent = false) => {
    const ls = toLines(speakable(words)).map((t, i) => ({ id: `call${my}.${i}`, text: t }))
    if (!ls.length) return listen()
    capLines.current = ls
    setLines(ls)
    setCap({ index: 0, said: 0 })
    if (phaseRef.current !== 'greeting') setPhase('speaking')
    const r = read(ls, { mood, kind: 'long', silent, onLine: (_, i) => setCap({ index: i, said: 0 }) })
    reading.current = r
    void r.done.then((e) => {
      if (my !== turn.current || ended.current) return
      // The browser wanted a tap before she could be heard: carry on with captions only.
      if (e === 'blocked') return speak(words, my, mood, true)
      setCap({ index: ls.length - 1, said: ls[ls.length - 1].text.length })
      listen()
    })
  }

  // ---- your controls (all of them clicks, so each may start the mic) ----
  const interrupt = () => {
    if (ended.current) return
    const p = phaseRef.current
    if (p === 'tap') return tapToTalk()
    if (p !== 'speaking' && p !== 'greeting' && p !== 'thinking') return
    ++turn.current
    ctrl.current?.abort()
    stopReading()
    setMood('idle')
    setNote('')
    if (p === 'thinking') setReply('')
    listen(true)
    if (typingRef.current) input.current?.focus()
  }
  const toggleMic = () => {
    if (ended.current) return
    if (!micOffRef.current) {
      micOffRef.current = true
      setMicOff(true)
      ear.current?.close()
      stopMic()
      sfx.toggle(false)
      if (phaseRef.current === 'listening' || phaseRef.current === 'tap') setPhase('muted')
      return
    }
    micOffRef.current = false
    setMicOff(false)
    setNote('')
    sfx.toggle(true)
    typingRef.current = false
    setTyping(false)
    const p = phaseRef.current
    if (p === 'muted' || p === 'tap' || p === 'typing') listen(true)
    // While she talks, a mic that must stay on is started now, while there's a click to start it with.
    else if (holdOpen.current && !micLive.current) {
      needTap.current = false
      startMicNow(turn.current)
    }
  }
  const typeInstead = () => {
    if (ended.current) return
    if (!typingRef.current) {
      typingRef.current = true
      setTyping(true)
      ear.current?.close()
      stopMic()
      sfx.soft()
      const p = phaseRef.current
      if (p === 'listening' || p === 'tap' || p === 'muted') setPhase('typing')
      window.setTimeout(() => input.current?.focus(), 60)
      return
    }
    if (dict === null) return
    sfx.soft()
    typingRef.current = false
    setTyping(false)
    setNote('')
    micOffRef.current = false
    setMicOff(false)
    if (phaseRef.current === 'typing') listen(true)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    setText('')
    void send(t)
  }
  const tapToTalk = () => {
    setNote('')
    micOffRef.current = false
    setMicOff(false)
    listen(true)
  }
  const hangUp = () => {
    if (ended.current) return
    ended.current = true
    ++turn.current
    ctrl.current?.abort()
    stopReading()
    ear.current?.close()
    stopMic()
    sfx.hangup()
    setMood('idle')
    setPhase('ended')
  }
  const close = (continued = false) => {
    if (!ended.current) hangUp()
    setClosing(true)
    window.setTimeout(() => onClose(continued), 320)
  }
  const keys = useRef({ hangUp, close })
  keys.current = { hangUp, close }

  // ---- the call itself: ring, connect, greet, listen ----
  useEffect(() => {
    let dead = false
    ended.current = false
    const life = ++lives.current
    const e = createEar({
      onChange: () => setTick((n) => n + 1),
      onTurn: (t) => void send(t),
    })
    ear.current = e
    const unsubs: (() => void)[] = []
    const hook = (d: Dictation) => {
      const on = <T,>(fn: (cb: (x: T) => void) => unknown, cb: (x: T) => void) => {
        const off = fn(cb)
        if (typeof off === 'function') unsubs.push(off as () => void)
      }
      on<{ text: string }>(d.onPartial.bind(d), ({ text }) => e.partialIn(text))
      on<{ text: string }>(d.onFinal.bind(d), ({ text }) => e.finalIn(text))
      on<{ state: string; reason?: string }>(d.onState.bind(d), ({ state, reason }) => {
        micLive.current = state === 'starting' || state === 'listening'
        if (state !== 'idle' || dead || ended.current || !micWanted.current) return
        const listening = phaseRef.current === 'listening'
        // A late "stopped" from an earlier stop, after we asked for it again: ask once more.
        if (!reason || reason === 'stopped') {
          if (listening) startMicNow(turn.current)
          return
        }
        // It stopped on its own: the viewer's own Stop is a mute; anything else needs a tap to come back.
        micWanted.current = false
        // Arabic isn't offered to this mic: startMic's own answer says so, and the next tap uses another language.
        if (reason === 'unavailable' && micLanguage()) return
        if (reason === 'viewer_stopped') {
          micOffRef.current = true
          setMicOff(true)
          ear.current?.close()
          if (listening) setPhase('muted')
        } else if (listening) micTrouble(reason)
        else needTap.current = true
      })
    }
    sfx.ring()
    const began = performance.now()
    void (async () => {
      let err = await started
      if (dict === undefined) dict = await getDictation()
      if (dead) return
      if (dict) hook(dict)
      if (!err) micWanted.current = true
      // The call came before the mic was ready to start from the click: one tap starts it.
      if (err === 'unready') {
        err = dict ? null : 'unavailable'
        needTap.current = !!dict
      }
      // Let it ring for a moment, like a real call.
      await wait(Math.max(0, 1500 - (performance.now() - began)))
      if (dead || ended.current) return
      sfx.connect()
      t0.current = Date.now()
      if (err) micTrouble(err)
      setPhase('greeting')
      // She can hear you from the first word after her hello (and not her own hello).
      e.close()
      speak(stageArabic() ? fillArabic(pick(lesson ? GREET_LESSON_AR : GREET_AR)) : fill(pick(lesson ? GREET_LESSON : GREET)), ++turn.current, 'happy')
    })()
    return () => {
      dead = true
      ended.current = true
      ++turn.current
      unsubs.forEach((f) => f())
      e.dispose()
      ctrl.current?.abort()
      reading.current?.stop()
      // Not when React only re-runs the effect (development): the mic the click started must stay on.
      window.setTimeout(() => {
        if (lives.current === life) void dict?.stop().catch(() => {})
      })
    }
    // once per call
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The call timer.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (t0.current && !ended.current) setSecs(Math.floor((Date.now() - t0.current) / 1000))
    }, 500)
    return () => window.clearInterval(t)
  }, [])

  // Captions: light up the words as she says them.
  useEffect(() => {
    const t = window.setInterval(() => {
      const pr = readingProgress()
      if (!pr) return
      const i = capLines.current.findIndex((x) => x.id === pr.id)
      if (i < 0) return
      const l = capLines.current[i]
      // Words light up only as her voice says them; with no voice at all, the whole line just shows.
      let n = pr.mode === 'silent' ? l.text.length : pr.heard ? Math.min(l.text.length, Math.max(0, pr.chars)) : 0
      const sp = l.text.indexOf(' ', n)
      n = n === 0 ? 0 : sp < 0 ? l.text.length : sp
      setCap((c) => (c.index === i && c.said === n ? c : { index: i, said: n }))
    }, 110)
    return () => window.clearInterval(t)
  }, [])

  // A dialog: it takes the keyboard (the lesson's shortcuts stay quiet), Escape hangs up and then closes.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (ended.current) keys.current.close()
        else keys.current.hangUp()
      }
      e.stopPropagation()
    }
    window.addEventListener('keydown', h, true)
    const was = document.activeElement as HTMLElement | null
    // Focus the dialog itself, not End: a habit of pressing Space for play/pause mustn't hang up.
    root.current?.focus({ preventScroll: true })
    // The page behind can't be clicked or tabbed into while the call is up.
    const page = document.getElementById('root')
    page?.setAttribute('inert', '')
    return () => {
      window.removeEventListener('keydown', h, true)
      page?.removeAttribute('inert')
      was?.focus?.({ preventScroll: true })
    }
  }, [])

  const ph = phase
  const heard = ear.current?.heard() ?? ''
  const partial = ear.current?.partial() ?? ''

  // Keep the newest words in view.
  useEffect(() => {
    const el = talk.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [you, lines, cap.index, reply, note, error, heard, partial, ph])
  const live = ph === 'listening' && (heard || partial)
  const quiet = ph === 'listening' && !live
  const herTurn = ph === 'greeting' || ph === 'speaking' || ph === 'thinking'

  const captions =
    ph === 'thinking' ? (
      reply ? (
        <p className="call-cap drafting" dir={dirOf(reply)}>{dropMathSigns(reply).replace(/[#*_`>]/g, '')}</p>
      ) : (
        <p className="call-cap waiting" aria-label={`${me} is thinking`}>
          <i />
          <i />
          <i />
        </p>
      )
    ) : lines.length ? (
      <p className="call-cap" aria-live="polite" dir={dirOf(lines.map((l) => l.text).join(' '))}>
        {lines.map((l, i) => (
          <span key={l.id} className={i < cap.index ? 'said' : i > cap.index ? 'later' : ''}>
            {i === cap.index ? (
              <>
                <span className="said">{l.text.slice(0, cap.said)}</span>
                {l.text.slice(cap.said)}
              </>
            ) : (
              l.text
            )}{' '}
          </span>
        ))}
      </p>
    ) : null

  return createPortal(
    <div className={`call-scrim ${closing ? 'out' : ''} ${wide ? 'wide' : 'narrow'}`} onPointerDown={(e) => e.target === e.currentTarget && ended.current && close()}>
      <div ref={root} className={`call ph-${ph}`} role="dialog" aria-modal="true" aria-label={`Call with ${me}`} tabIndex={-1}>
        <header className="call-top">
          <span className="call-live">
            <span className="call-dot" aria-hidden />
            {ph === 'connecting' ? 'Calling' : ph === 'ended' ? 'Ended' : 'On a call'}
          </span>
          <span className="call-time" aria-label="Call time">
            {clock(secs)}
          </span>
          <span className="grow" />
          <MuteButton compact />
        </header>

        <div className="call-her">
          <CallFace phase={ph} label={me} onTap={interrupt} />
          <p className="call-name">{me}</p>
          {topic && <p className="call-topic">{topic}</p>}
          <p className="call-state" aria-live="polite">
            {ph === 'connecting' ? `Calling ${me}…` : ph === 'ended' ? `Call ended · ${clock(secs)}` : LABEL[ph]}
          </p>
        </div>

        <div ref={talk} className={`call-talk ${ph === 'ended' ? 'over' : ''}`}>
          {you && !live && <YouSaid text={you} />}
          {captions && <div className="call-said">{captions}</div>}
          {live && <YouSaid text={heard} partial={partial} live />}
          {ph !== 'ended' && error && <p className="call-note bad">{error}</p>}
          {ph !== 'ended' && note && <p className="call-note">{note}</p>}
          {ph === 'ended' && (
            <div className="call-over">
              <p className="call-over-title">{turns ? `You talked about ${turns === 1 ? 'one thing' : `${turns} things`}.` : 'Short and sweet.'}</p>
              <div className="row wrap center-x">
                {after && (
                  <button
                    onClick={() => {
                      after.run()
                      close(true)
                    }}
                  >
                    {after.label}
                  </button>
                )}
                <button className={after ? 'secondary' : ''} onClick={() => close()}>
                  Close
                </button>
              </div>
            </div>
          )}
        </div>

        {ph !== 'ended' && (
          <div className="call-foot">
            <div className="call-mid">
              {ph === 'listening' && <Wave active={!!live} />}
              {quiet && <p className="call-hint">Go ahead, she’s listening</p>}
              {herTurn && (
                <button className="call-cut" onClick={interrupt}>
                  <Icon d="M7 11V6.5a1.5 1.5 0 0 1 3 0V11M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.8-2.4L4 15a1.5 1.5 0 0 1 2.3-1.9L7 14" />
                  Interrupt
                </button>
              )}
              {ph === 'tap' && (
                <button className="call-tap-talk" onClick={tapToTalk}>
                  <Icon d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4" />
                  Tap to talk
                </button>
              )}
              {typing && (
                <form className="call-type" onSubmit={submit}>
                  <input ref={input} autoFocus={wide} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Say something to ${me}…`} aria-label={`Type to ${me}`} />
                  <button type="submit" className="icon-btn send" disabled={!text.trim() || ph === 'thinking'} aria-label="Send" data-sfx-off>
                    <Icon d="M4 12 20 4l-6 16-3-7z" />
                  </button>
                </form>
              )}
            </div>
            <div className="call-buttons">
              {/* No dictation here at all: typing is the only way, so only End is left. */}
              {dict !== null && (
                <CallButton label={micOff ? 'Unmute' : 'Mute'} on={micOff} onClick={toggleMic} disabled={typing}>
                  {micOff ? (
                    <Icon d="M9 9v3a3 3 0 0 0 5.1 2.1M15 10V6a3 3 0 0 0-5.7-1.3M6 11a6 6 0 0 0 9.6 4.8M18 11a6 6 0 0 1-.4 2.1M12 17v4M4 4l16 16" />
                  ) : (
                    <Icon d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4" />
                  )}
                </CallButton>
              )}
              <CallButton label="End" className="call-end" onClick={hangUp}>
                <PhoneIcon down />
              </CallButton>
              {dict !== null && (
                <CallButton label={typing ? 'Talk' : 'Type'} on={typing} onClick={typeInstead}>
                  {typing ? (
                    <Icon d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4" />
                  ) : (
                    <Icon d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5zM7 10h.01M11 10h.01M15 10h.01M7 14h10" />
                  )}
                </CallButton>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

/** What you said (or are saying: the live guess is shown in italics until it settles). */
function YouSaid({ text, partial, live }: { text: string; partial?: string; live?: boolean }) {
  return (
    <div className={`call-you ${live ? 'live' : ''}`}>
      <span className="call-who">You</span>
      <p>
        {text}
        {partial && <em>{text ? ` ${partial}` : partial}</em>}
      </p>
    </div>
  )
}

/** Earlier talk, newest last, starting with something you said (so it alternates you / her). */
function seed(h: ChatTurn[]): ChatTurn[] {
  let out = h.slice(-10)
  while (out.length && out[0].role !== 'user') out = out.slice(1)
  return out
}

/** Her portrait in a ring: it ripples while she listens, glows with her voice while she talks, spins while she thinks. */
function CallFace({ phase, label, onTap }: { phase: Phase; label: string; onTap: () => void }) {
  const c = useCompanion()
  const ref = useRef<HTMLDivElement>(null)
  const talking = phase === 'speaking' || phase === 'greeting'
  useEffect(() => {
    if (!talking) {
      ref.current?.style.setProperty('--talk', '0')
      return
    }
    let raf = 0
    let v = 0
    const f = () => {
      // follow her mouth, softened, so the glow breathes with her words
      const m = c.speaking ? mouthNow().open : 0.35 + 0.25 * Math.sin(performance.now() / 160)
      v += (m - v) * 0.25
      ref.current?.style.setProperty('--talk', v.toFixed(3))
      raf = requestAnimationFrame(f)
    }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [talking, c.speaking])
  return (
    <div ref={ref} className={`call-face mood-${c.mood}`}>
      <span className="call-ring r1" aria-hidden />
      <span className="call-ring r2" aria-hidden />
      <span className="call-ring r3" aria-hidden />
      <span className="call-halo" aria-hidden />
      <span className="call-spin" aria-hidden />
      <div className="call-photo">
        <MommyRig rig="bust" view={PORTRAIT} label={label} />
      </div>
      <button type="button" className="call-poke" onClick={onTap} aria-label={talking || phase === 'thinking' ? `Interrupt ${label}` : label} data-sfx="soft" />
    </div>
  )
}
/** Her head and shoulders, for the round call portrait. */
const PORTRAIT = { x: 192, y: 88, w: 620, h: 620 }

/** Your voice: bars that dance while words are coming in. */
function Wave({ active }: { active: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const level = useRef(0)
  useEffect(() => {
    let raf = 0
    const bars = Array.from(ref.current?.children ?? []) as HTMLElement[]
    const f = () => {
      const t = performance.now() / 1000
      level.current += ((active ? 1 : 0.12) - level.current) * 0.08
      bars.forEach((b, i) => {
        const wob = 0.5 + 0.5 * Math.sin(t * (5 + (i % 5)) + i * 1.7) * Math.sin(t * 2.3 + i)
        b.style.transform = `scaleY(${(0.12 + level.current * (0.25 + 0.75 * Math.abs(wob))).toFixed(3)})`
      })
      raf = requestAnimationFrame(f)
    }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [active])
  return (
    <div className={`call-wave ${active ? 'on' : ''}`} ref={ref} aria-hidden>
      {Array.from({ length: 24 }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  )
}

function CallButton({ label, on, className = '', disabled, onClick, children }: { label: string; on?: boolean; className?: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <div className="call-btn-wrap">
      <button type="button" className={`call-btn ${on ? 'on' : ''} ${className}`} onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={on} data-sfx-off>
        {children}
      </button>
      <span aria-hidden>{label}</span>
    </div>
  )
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden className="ico">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** A phone handset (tipped down to hang up). */
export function PhoneIcon({ down, size = 22 }: { down?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="ico" style={down ? { transform: 'rotate(135deg)' } : undefined}>
      <path
        d="M6.6 3.5h2.6l1.4 4.1-1.9 1.3a12 12 0 0 0 6.4 6.4l1.3-1.9 4.1 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"
        fill={down ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
    </svg>
  )
}
