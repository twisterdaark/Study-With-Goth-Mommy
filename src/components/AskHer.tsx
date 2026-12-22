// The "Ask her" box: under every quiz question, and beside her on every other page.
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { GO_DEEPER } from '../lib/ai'
import { askHer, type AskStage, clearFront, pageSubject, questionSubject, setFront, stopAsking, type Subject, useFront, useThread, watch } from '../lib/ask'
import { type AnswerRecord, db, type Question } from '../lib/db'
import { dirOf } from '../lib/lang'
import { nameOf, useSettings } from '../lib/settings'
import { say, useCompanion, useMic } from '../lib/voice'
import { MicIcon } from '../pages/HomeCreate'
import { Markdown } from './Markdown'
import './ask.css'

export function AskIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.2L7 20.4v-3.9H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9.8 8.7a2.3 2.3 0 1 1 3.1 2.2c-.6.2-.9.6-.9 1.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="14" r="1" fill="currentColor" />
    </svg>
  )
}

/** Several boxes can be on screen; what you dictate goes only to the one whose mic you pressed. */
let micBox = ''

function AskInput({ subject, placeholder, focus }: { subject: Subject; placeholder: string; focus?: boolean }) {
  const t = useThread(subject)
  const id = useId()
  const [input, setInput] = useState('')
  const mic = useMic((x) => micBox === id && setInput((v) => (v.trim() ? `${v.trimEnd()} ${x}` : x)))
  const listening = mic.listening && micBox === id
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focus) ref.current?.focus({ preventScroll: true })
  }, [focus])
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!input.trim() || t.busy) return
    if (listening) mic.toggle()
    setInput('')
    // A question that failed goes back in the box, unless you have already typed another.
    void askHer(subject, input).then((ok) => !ok && setInput((v) => v || input))
  }
  return (
    <form className="ask-line" onSubmit={send}>
      <input
        ref={ref}
        value={input}
        dir={input ? 'auto' : undefined}
        placeholder={listening ? mic.partial || 'Listening…' : placeholder}
        aria-label={placeholder}
        onChange={(e) => setInput(e.target.value)}
      />
      {mic.available && (
        <button
          type="button"
          className={`ask-ib ${listening ? 'on' : ''}`}
          aria-label={listening ? 'Stop listening' : 'Talk instead of typing'}
          title={listening ? 'Stop listening' : 'Talk instead of typing'}
          aria-pressed={listening}
          onClick={() => {
            micBox = id
            mic.toggle()
          }}
        >
          <MicIcon size={18} on={listening} />
        </button>
      )}
      {t.busy ? (
        <button type="button" className="ask-ib" aria-label="Stop" title="Stop" onClick={() => stopAsking(subject.key)}>
          ■
        </button>
      ) : (
        <button type="submit" className="ask-ib go" aria-label="Ask" title="Ask" disabled={!input.trim()}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path d="M12 19V5.5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </form>
  )
}

function Chips({ subject }: { subject: Subject }) {
  const t = useThread(subject)
  return subject.chips.map((c) => (
    <button key={c.label} type="button" className="ask-chip2" dir={dirOf(c.label)} disabled={!!t.busy} onClick={() => void askHer(subject, c.ask)}>
      {c.label}
    </button>
  ))
}

/**
 * Asking about one quiz question. `quick` shows the one-tap questions straight away (while you are on that question);
 * otherwise a single button opens them (lists of questions).
 */
export function AskQuestion({ question, answer, stage, quick }: { question: Question; answer: AnswerRecord; stage: AskStage; quick?: boolean }) {
  const me = nameOf(useSettings())
  const voice = useCompanion().voiceAvailable
  const subject = questionSubject(question, answer, stage)
  const { key, context } = subject
  const t = useThread(subject)
  const [open, setOpen] = useState(false)
  const talking = t.turns.length > 0 || !!t.busy || !!t.error
  const shown = open || talking
  useEffect(() => watch(key), [key])
  // The box beside her asks about this question too, while it is the one in front of you.
  useEffect(() => {
    if (!quick) return
    setFront(questionSubject(question, answer, stage))
    // the subject is settled by its key and context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quick, key, context])
  useEffect(() => (quick ? () => clearFront(key) : undefined), [quick, key])

  return (
    <section className={`ask-q ${shown ? 'open' : ''}`} aria-label={`Ask ${me} about this question`}>
      {talking && (
        <div className="ask-thread" aria-live="polite">
          {t.turns.map((m, i) => (
            <div key={i} className={`ask-m ${m.role}`} dir={dirOf(m.text)}>
              <Markdown>{m.text}</Markdown>
              {m.role === 'assistant' && i === t.turns.length - 1 && !t.busy && (
                <div className="row bubble-acts">
                  {voice && (
                    <button type="button" className="ghost tiny" onClick={() => void say(m.text, { force: true, mood: 'speaking' })}>
                      ▶ Say it
                    </button>
                  )}
                  {stage === 'checked' && (
                    <button type="button" className="ghost tiny go-deeper" onClick={() => void askHer(subject, GO_DEEPER)}>
                      Go deeper ›
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {t.busy && (
            <>
              <div className="ask-m user" dir={dirOf(t.busy.q)}>
                <Markdown>{t.busy.q}</Markdown>
              </div>
              <div className="ask-m assistant" dir={dirOf(t.busy.text)}>
                {t.busy.text ? <Markdown>{t.busy.text}</Markdown> : <span className="muted">Let me think…</span>}
              </div>
            </>
          )}
          {t.error && <p className="notice error">{t.error}</p>}
        </div>
      )}
      <div className="ask-row2">
        {!shown && (
          <button type="button" className="secondary small ask-open" onClick={() => setOpen(true)}>
            <AskIcon size={16} /> <span>Ask {me}</span>
          </button>
        )}
        {(quick || shown) && <Chips subject={subject} />}
      </div>
      {shown && <AskInput key={key} subject={subject} focus={open} placeholder={stage === 'answering' ? 'Ask for help with this one…' : stage === 'exam' ? 'What isn’t clear?' : 'Still have a question?'} />}
      {stage === 'exam' && shown && <p className="muted small ask-note">This is a mock exam, so she’ll only make the wording clear. Ask her anything once you submit.</p>}
    </section>
  )
}

/** Makes something on the page (a flashcard) what the ask box beside her is about. */
export function useAskFront(subject: Subject | null) {
  const key = subject?.key ?? ''
  useEffect(() => {
    if (subject) setFront(subject)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, subject?.context])
  useEffect(() => (key ? () => clearFront(key) : undefined), [key])
}

/** Beside her on every page: about the question or card in front of you, else the course, else anything. Her answer is what she says. */
export function AskBeside() {
  const me = nameOf(useSettings())
  const loc = useLocation()
  const front = useFront()
  const courseId = /^\/c\/([^/]+)/.exec(loc.pathname)?.[1] ?? ''
  const course = useLiveQuery(async () => (courseId ? ((await db.courses.get(courseId)) ?? null) : null), [courseId])
  const subject = front ?? pageSubject(course ?? null)
  const t = useThread(subject)
  useEffect(() => watch(subject.key), [subject.key])
  // The Ask page is the whole chat already.
  if (course === undefined || /\/tutor$/.test(loc.pathname)) return null
  return (
    <section className="ask-side" aria-label={`Ask ${me}`}>
      {t.error && <p className="notice error">{t.error}</p>}
      {t.busy && <p className="muted small ask-note">{me} is thinking…</p>}
      <AskInput key={subject.key} subject={subject} placeholder={`Ask about ${subject.about}…`} />
      {(!front || t.turns.length > 0) && (
        <div className="ask-row2">
          {!front && t.turns.length === 0 && <Chips subject={subject} />}
          {t.turns.length > 0 && !t.busy && (!front || front.open) && (
            <button type="button" className="ask-chip2" onClick={() => void askHer(subject, GO_DEEPER)}>
              Go deeper
            </button>
          )}
          {subject.saved && t.turns.length > 0 && (
            <Link className="ask-chip2" to={`/c/${courseId}/tutor`}>
              Open the whole chat
            </Link>
          )}
        </div>
      )}
    </section>
  )
}
