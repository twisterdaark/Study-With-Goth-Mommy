// The "New course" composer in the home card, and the bigger "New course" window (see useCreateCourse.ts).
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ACCEPT, formatBytes } from '../lib/files'
import { LangSelect } from '../components/LangPick'
import { type Create, SUGGESTIONS } from './useCreateCourse'

// ---------- small pieces ----------

export function MicIcon({ on, size = 16 }: { on?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function UploadIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M14 3.5V8h4.5M9 13.5h6M9 16.5h4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function SendIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function PlusIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function FileGlyph({ name }: { name: string }) {
  const e = name.split('.').pop()?.toLowerCase() ?? ''
  const label = ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(e) ? 'IMG' : e.slice(0, 4).toUpperCase() || 'FILE'
  return (
    <span className="hc-file-kind" aria-hidden>
      {label}
    </span>
  )
}

function FileChips({ c }: { c: Create }) {
  if (!c.files.length) return null
  return (
    <div className="hc-files">
      {c.files.map((f, i) => (
        <span key={`${f.name}-${f.size}`} className="hc-file">
          <FileGlyph name={f.name} />
          <span className="clamp1">{f.name}</span>
          <span className="muted">{formatBytes(f.size)}</span>
          <button type="button" className="chip-x" aria-label={`Remove ${f.name}`} disabled={c.job.busy} onClick={() => c.removeFile(i)}>
            ×
          </button>
        </span>
      ))}
    </div>
  )
}

function Listening({ c }: { c: Create }) {
  if (!c.mic.listening) return null
  return (
    <p className="listening hc-listening">
      <span className="rec-dot" /> Listening… {c.mic.partial && <em>{c.mic.partial}</em>}
    </p>
  )
}

/** A textarea that grows with what you type, up to `max` px. */
function useGrow(text: string, max: () => number, min = 0) {
  const area = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(min, Math.min(el.scrollHeight + 2, max()))}px`
  }, [text, max, min])
  return area
}

const placeholder = (c: Create, plain: string) =>
  c.mic.listening ? 'Speak, and your words appear here…' : c.files.length ? 'Anything I should know? e.g. “Midterm covers weeks 1-6” (optional)' : plain

const onEnter = (submit: () => void) => (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
    e.preventDefault()
    submit()
  }
}

const cardMax = () => Math.max(120, window.innerHeight * 0.35)

/** The box in the "New course" card: what you type, Record and Upload at the bottom left, send at the bottom right. */
export function CardComposer({ c }: { c: Create }) {
  const [drag, setDrag] = useState(false)
  const area = useGrow(c.text, cardMax)
  const picker = useRef<HTMLInputElement>(null)
  return (
    <form
      className={`hc ${drag ? 'over' : ''} ${c.job.busy ? 'busy' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        c.submit()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        c.addFiles(e.dataTransfer.files)
        area.current?.focus()
      }}
    >
      <textarea
        ref={area}
        className="hc-input"
        rows={1}
        value={c.text}
        disabled={c.job.busy}
        aria-label="What do you want to learn?"
        placeholder={placeholder(c, 'A topic, a class, an exam, or paste your notes…')}
        onChange={(e) => c.setText(e.target.value)}
        onKeyDown={onEnter(c.submit)}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault()
            c.addFiles(e.clipboardData.files)
          }
        }}
      />
      <FileChips c={c} />
      <Listening c={c} />
      <div className="hc-tools">
        {c.mic.available && (
          <button
            type="button"
            className={`hc-tool ${c.mic.listening ? 'on' : ''}`}
            aria-pressed={c.mic.listening}
            title={c.mic.listening ? 'Stop listening' : 'Say it instead of typing'}
            onClick={c.mic.toggle}
            disabled={c.job.busy}
          >
            <MicIcon on={c.mic.listening} />
            {c.mic.listening ? 'Stop' : 'Record'}
          </button>
        )}
        <button type="button" className="hc-tool" title="Add slides, PDFs, notes or photos" onClick={() => picker.current?.click()} disabled={c.job.busy}>
          <UploadIcon />
          Upload
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            c.addFiles(e.target.files)
            e.target.value = ''
            area.current?.focus()
          }}
        />
        <LangSelect value={c.lang} onPick={c.setLang} disabled={c.job.busy} />
        <span className="grow hc-hint">{drag ? 'Drop to add' : ''}</span>
        <button type="submit" className="hc-send" disabled={!c.ready} aria-label="Build my course" title="Build my course (Enter)" data-sfx="sparkle">
          <SendIcon />
        </button>
      </div>
    </form>
  )
}

// ---------- the window ----------

/**
 * A window over the dimmed, blurred room: a close button at the top right, Escape closes it, the page behind
 * doesn't scroll, and focus goes back where it was when it closes.
 */
export function Sheet({ label, onClose, children, className = '' }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  const [out, setOut] = useState(false)
  const latest = useRef(onClose)
  useLayoutEffect(() => {
    latest.current = onClose
  })
  const closing = useRef(false)
  const shut = useCallback(() => {
    if (closing.current) return
    closing.current = true
    setOut(true)
    window.setTimeout(() => latest.current(), 220)
  }, [])
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const html = document.documentElement
    const prev = html.style.overflow
    html.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') shut()
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      html.style.overflow = prev
      back?.focus?.()
    }
  }, [shut])
  return createPortal(
    <div className={`sheet-scrim ${out ? 'out' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && shut()}>
      <div className={`sheet ${className}`} role="dialog" aria-modal="true" aria-label={label} onMouseDown={(e) => e.target === e.currentTarget && shut()}>
        <button type="button" className="sheet-x" onClick={shut} aria-label="Close" title="Close (Esc)" data-sfx="soft">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        {children}
      </div>
    </div>,
    document.body,
  )
}

const modalMax = () => Math.max(140, window.innerHeight * 0.3)

/** "New course": ideas to start from, other ways to start, and a wide bar to type in at the bottom. */
export function NewCourseModal({ c, lead, onClose }: { c: Create; lead: string; onClose: () => void }) {
  const [more, setMore] = useState(false)
  const [drag, setDrag] = useState(false)
  const area = useGrow(c.text, modalMax, 24)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const t = window.setTimeout(() => area.current?.focus(), 60)
    return () => window.clearTimeout(t)
  }, [area])
  const send = () => {
    if (c.submit()) onClose()
  }
  const pick = () => picker.current?.click()
  return (
    <Sheet label="New course" onClose={onClose} className="nm">
      <div
        className={`nm-body ${drag ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          c.addFiles(e.dataTransfer.files)
          area.current?.focus()
        }}
      >
        <div className="nm-top">
          <h2 className="nm-title">New course</h2>
          <p className="nm-lead">{lead}</p>
          <div className="nm-chips" aria-label="Ideas">
            {SUGGESTIONS.map((s, i) => (
              <button
                key={s.text}
                type="button"
                className="nm-chip"
                style={{ animationDelay: `${0.08 + i * 0.05}s` }}
                disabled={c.job.busy}
                data-sfx="soft"
                onClick={() => {
                  if (s.upload) return pick()
                  c.setText(s.text)
                  area.current?.focus()
                }}
              >
                <span aria-hidden>{s.upload ? '⇪' : '✦'}</span>
                <span>{s.text}</span>
              </button>
            ))}
          </div>
          <button type="button" className="nm-more" aria-expanded={more} onClick={() => setMore(!more)} data-sfx="soft">
            Other ways to start <span className={`nm-caret ${more ? 'up' : ''}`}>▾</span>
          </button>
          <div className={`nm-ways ${more ? 'open' : ''}`} aria-hidden={!more}>
            <div className="nm-ways-in">
              <button type="button" className="nm-way" tabIndex={more ? 0 : -1} onClick={pick} disabled={c.job.busy}>
                <UploadIcon size={18} />
                <span>
                  <strong>Upload your materials</strong>
                  <small>Slides, PDFs, Word, notes or photos of the board. Drop them anywhere here.</small>
                </span>
              </button>
              <button
                type="button"
                className="nm-way"
                tabIndex={more ? 0 : -1}
                onClick={() => {
                  area.current?.focus()
                }}
                disabled={c.job.busy}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path d="M8 4.5h8a1.5 1.5 0 0 1 1.5 1.5v14l-5.5-3-5.5 3V6A1.5 1.5 0 0 1 8 4.5z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                </svg>
                <span>
                  <strong>Paste your notes</strong>
                  <small>Long text or notes with line breaks become the course’s reading.</small>
                </span>
              </button>
              {c.mic.available && (
                <button type="button" className={`nm-way ${c.mic.listening ? 'on' : ''}`} tabIndex={more ? 0 : -1} onClick={c.mic.toggle} disabled={c.job.busy}>
                  <MicIcon size={18} on={c.mic.listening} />
                  <span>
                    <strong>{c.mic.listening ? 'Stop listening' : 'Say it out loud'}</strong>
                    <small>Tell me what your class is about and I’ll write it down.</small>
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        <form
          className={`nm-bar-wrap ${c.job.busy ? 'busy' : ''}`}
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <FileChips c={c} />
          <Listening c={c} />
          <div className="nm-lang">
            <LangSelect value={c.lang} onPick={c.setLang} disabled={c.job.busy} />
          </div>
          <div className="nm-bar">
            <button type="button" className="nm-icon" onClick={pick} aria-label="Add files" title="Add slides, PDFs, notes or photos" disabled={c.job.busy}>
              <PlusIcon />
            </button>
            <textarea
              ref={area}
              className="nm-input"
              rows={1}
              value={c.text}
              disabled={c.job.busy}
              aria-label="What do you want to learn?"
              placeholder={placeholder(c, 'What do you want to learn? Paste notes, add slides or photos')}
              onChange={(e) => c.setText(e.target.value)}
              onKeyDown={onEnter(send)}
              onPaste={(e) => {
                if (e.clipboardData.files.length) {
                  e.preventDefault()
                  c.addFiles(e.clipboardData.files)
                }
              }}
            />
            {c.mic.available && (
              <button
                type="button"
                className={`nm-icon ${c.mic.listening ? 'on' : ''}`}
                onClick={c.mic.toggle}
                aria-pressed={c.mic.listening}
                aria-label={c.mic.listening ? 'Stop listening' : 'Record'}
                title={c.mic.listening ? 'Stop listening' : 'Say it instead of typing'}
                disabled={c.job.busy}
              >
                <MicIcon size={18} on={c.mic.listening} />
              </button>
            )}
            <button type="submit" className="nm-send" disabled={!c.ready} aria-label="Build my course" title="Build my course (Enter)" data-sfx="sparkle">
              <SendIcon />
            </button>
            <input
              ref={picker}
              type="file"
              multiple
              accept={ACCEPT}
              hidden
              onChange={(e) => {
                c.addFiles(e.target.files)
                e.target.value = ''
                area.current?.focus()
              }}
            />
          </div>
          <p className="nm-note">Your files stay private. You can delete them from the course’s Materials tab.</p>
        </form>
      </div>
    </Sheet>
  )
}
