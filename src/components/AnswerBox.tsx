// The box for a written answer: type it, or press the mic and say it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { caretOf, edited, finish, hear, settle, type Spot, spotAt, textOf } from '../lib/dictate'
import { stageArabic } from '../lib/lang'
import { releaseMic, useMic } from '../lib/voice'
import { MicIcon } from '../pages/HomeCreate'
import './answerbox.css'

interface Props {
  value: string
  onChange: (text: string) => void
  essay: boolean
  /** The question is in Arabic. */
  arabic: boolean
  locked: boolean
}

const browserArabic = () => (navigator.languages ?? [navigator.language]).some((l) => /^ar\b/i.test(l))

export function AnswerBox({ value, onChange, essay, arabic, locked }: Props) {
  const box = useRef<HTMLTextAreaElement>(null)
  /** Where the words go, while you talk. */
  const spot = useRef<Spot | null>(null)
  /** You have put the caret somewhere yourself (else words go at the end). */
  const placed = useRef(false)
  /** Put the caret here once the new text is in the box. */
  const caret = useRef<number | null>(null)
  /** Each spoken phrase: the text before and after it, and where it went in. */
  const [said, setSaid] = useState<{ from: string; to: string; at: number }[]>([])
  const [lang, setLang] = useState<'ar' | 'en'>(arabic ? 'ar' : 'en')
  // The mic listens for one language at a time. With no Arabic around, it uses the browser's own.
  const [twoWay] = useState(() => arabic || stageArabic() || browserArabic())

  const put = (s: Spot) => {
    const text = textOf(s)
    spot.current = s
    if (text === value) return
    caret.current = caretOf(s)
    onChange(text)
  }
  const mic = useMic(
    (words) => {
      const s = spot.current ?? spotAt(value)
      const next = settle(s, words)
      if (!s.skip) {
        const step = { from: s.before + s.after, to: textOf(next), at: s.before.length }
        setSaid((all) => [...all.slice(-19), step])
      }
      put(next)
    },
    (guess) => guess.trim() && put(hear(spot.current ?? spotAt(value), guess)),
  )

  useLayoutEffect(() => {
    const el = box.current
    if (!el || caret.current == null) return
    const c = caret.current
    caret.current = null
    if (document.activeElement === el) el.setSelectionRange(c, c)
    if (c >= el.value.length - 1) el.scrollTop = el.scrollHeight
  }, [value])

  // Marked, or the model answer is showing: stop listening.
  const { listening } = mic
  useEffect(() => {
    if (locked && listening) releaseMic()
  }, [locked, listening])
  // A guess that never settled stays as it is.
  useEffect(() => {
    if (!listening && spot.current?.pending) spot.current = finish(spot.current)
  }, [listening])

  const start = (l: 'ar' | 'en') => {
    const el = box.current
    spot.current = spotAt(value, el && placed.current ? el.selectionEnd : undefined)
    mic.start(twoWay ? l : undefined)
  }
  const last = said[said.length - 1]
  const canUndo = !!last && last.to === value

  return (
    <div className={`abox ${listening ? 'on' : ''}`}>
      <textarea
        ref={box}
        className="answer"
        dir={value ? 'auto' : arabic ? 'rtl' : undefined}
        rows={essay ? 12 : 4}
        placeholder={listening ? 'Speak, and your words appear here…' : essay ? 'Write your essay…' : 'Your answer…'}
        value={value}
        readOnly={locked}
        onSelect={(e) => {
          const el = e.currentTarget
          if (document.activeElement !== el) return
          placed.current = true
          // Moving the caret between phrases moves where the next one goes.
          const s = spot.current
          if (s && !s.pending && !s.skip && el.value === textOf(s)) spot.current = spotAt(el.value, el.selectionEnd)
        }}
        onChange={(e) => {
          const { value: text, selectionEnd } = e.target
          placed.current = true
          if (spot.current) spot.current = edited(spot.current, text, selectionEnd)
          onChange(text)
        }}
      />
      {!locked && (mic.available || mic.refused) && (
        <div className="abox-tools">
          <button type="button" className={`secondary abox-mic ${listening ? 'on' : ''}`} aria-pressed={listening} onClick={() => (listening ? mic.stop() : start(lang))}>
            <MicIcon size={18} on={listening} />
            {listening ? 'Stop' : value.trim() ? 'Keep talking' : 'Say my answer'}
          </button>
          {twoWay && (
            <div className="abox-lang" role="group" aria-label="Language you speak">
              {(['en', 'ar'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  className="ghost tiny"
                  aria-pressed={lang === l}
                  onClick={() => {
                    if (l === lang) return
                    setLang(l)
                    if (listening) start(l)
                  }}
                >
                  {l === 'ar' ? 'عربي' : 'English'}
                </button>
              ))}
            </div>
          )}
          {canUndo && (
            <button
              type="button"
              className="ghost tiny"
              onClick={() => {
                setSaid((all) => all.slice(0, -1))
                put(spotAt(last.from, last.at))
              }}
            >
              Undo last phrase
            </button>
          )}
          {listening && (
            <p className="small listening" role="status">
              <span className="rec-dot" /> Listening. Say “{lang === 'ar' && twoWay ? 'فقرة جديدة' : 'new paragraph'}” to start one.
            </p>
          )}
        </div>
      )}
      {!locked && mic.note && !listening && (
        <p className="small abox-note" role="status">
          {mic.note}
        </p>
      )}
      {!locked && mic.missing && (
        <p className="muted small abox-note">To say your answer, use the mic on your keyboard, or open the app in Chrome, Edge or the main window of the Claude desktop app.</p>
      )}
    </div>
  )
}
