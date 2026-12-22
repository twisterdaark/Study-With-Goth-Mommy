import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { CallMode, type MicStart, PhoneIcon, placeCall } from '../components/CallMode'
import { MuteButton } from '../components/Companion'
import { Markdown } from '../components/Markdown'
import { chatStream, GO_DEEPER } from '../lib/ai'
import { AnswerLengthPick } from '../components/board/BoardLesson'
import { db, uid } from '../lib/db'
import { ACCEPT, base64ToBlob, fileToMaterial, fileToText, isImageFile, pdfToImages } from '../lib/files'
import { useLine } from '../lib/lines'
import { nameOf, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { murmur, say, setMood, stopSpeaking, useCompanion, useMic } from '../lib/voice'
import { useCourse } from './CourseLayout'
import { ConfirmButton } from '../components/Confirm'
import { SolveEntry } from './Solve'

const STARTERS = [
  'Explain the hardest idea in this course like I’m new to it.',
  'What is most likely to be on the exam?',
  'Make me a one-page cheat sheet.',
  'Quiz me, one question at a time.',
]

/** Longest document text inlined into one chat message. */
const DOC_LIMIT = 60_000

interface Attachment {
  id: string
  name: string
  image?: Blob
  preview?: string
  text?: string
}

export function Tutor() {
  const emptyLine = useLine('tutorEmpty')
  const { course, materials } = useCourse()
  const companion = useCompanion()
  const history = useLiveQuery(() => db.chats.where({ courseId: course.id }).sortBy('createdAt'), [course.id]) ?? []
  const [input, setInput] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [reading, setReading] = useState(false)
  const [streaming, setStreaming] = useState<string | null>(null)
  const [error, setError] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const me = nameOf(useSettings())
  // A call with her takes the mic: while it's on, what you say goes to the call, not into the box.
  const [call, setCall] = useState<MicStart | null>(null)
  const onCall = useRef(false)
  onCall.current = !!call
  const mic = useMic((t) => !onCall.current && setInput((v) => (v.trim() ? `${v.trimEnd()} ${t}` : t)))

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [history.length, streaming])

  useEffect(
    () => () => {
      files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview))
    },
    // only on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const attach = async (list: FileList | File[]) => {
    setReading(true)
    setError('')
    const out: Attachment[] = []
    for (const f of Array.from(list)) {
      try {
        if (isImageFile(f)) {
          const m = await fileToMaterial(f, '')
          const blob = base64ToBlob(m.data, m.mediaType)
          out.push({ id: uid(), name: f.name, image: blob, preview: URL.createObjectURL(blob) })
        } else {
          const t = (await fileToText(f)) ?? ''
          if (!t.trim() && /\.pdf$/i.test(f.name)) {
            // A scan, or Arabic whose letters can't be read from the file: she looks at its first pages instead.
            for (const [i, blob] of (await pdfToImages(await f.arrayBuffer(), 5)).entries())
              out.push({ id: uid(), name: `${f.name} · page ${i + 1}`, image: blob, preview: URL.createObjectURL(blob) })
            continue
          }
          if (!t.trim()) throw new Error(`${f.name}: no text could be read from this file.`)
          out.push({ id: uid(), name: f.name, text: t.length > DOC_LIMIT ? `${t.slice(0, DOC_LIMIT)}\n[... cut here, the file is longer ...]` : t })
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    }
    setFiles((v) => [...v, ...out])
    setReading(false)
  }

  const send = async (text: string) => {
    if ((!text.trim() && !files.length) || streaming != null) return
    if (mic.listening) mic.toggle()
    stopSpeaking()
    setError('')
    const docs = files.filter((f) => f.text)
    const images = files.filter((f) => f.image).map((f) => f.image as Blob)
    const shown = text.trim() || (images.length ? 'Have a look at this for me.' : 'Have a read of this for me.')
    const sentText = [
      ...docs.map((d) => `<attached_file name="${d.name}">\n${d.text}\n</attached_file>`),
      images.length ? `[I attached ${images.length} photo${images.length === 1 ? '' : 's'}: ${files.filter((f) => f.image).map((f) => f.name).join(', ')}]` : '',
      shown,
    ]
      .filter(Boolean)
      .join('\n\n')
    const names = files.map((f) => f.name)
    const userMsg = { id: uid(), courseId: course.id, role: 'user' as const, text: shown, createdAt: Date.now(), attachments: names.length ? names : undefined }
    await db.chats.add(userMsg)
    const kept = files
    setInput('')
    setFiles([])
    setStreaming('')
    setMood('thinking')
    sfx.send()
    murmur('thinking', 'thinking')
    const c = new AbortController()
    ctrl.current = c
    try {
      const turns = [...history, { role: 'user' as const, text: sentText }]
      const reply = await chatStream(course, materials, turns, setStreaming, c.signal, images)
      await db.chats.add({ id: uid(), courseId: course.id, role: 'assistant', text: reply, createdAt: Date.now() })
      kept.forEach((f) => f.preview && URL.revokeObjectURL(f.preview))
      sfx.receive()
      say(reply, { mood: 'speaking', murmur: 'pleased' })
    } catch (e) {
      setMood('idle')
      setError(e instanceof Error ? e.message : String(e))
      // Drop the unanswered question so the chat still alternates user/assistant.
      await db.chats.delete(userMsg.id)
      setInput(text)
      setFiles(kept)
    } finally {
      setStreaming(null)
    }
  }

  return (
    <div className="stack chat">
      <SolveEntry courseId={course.id} count={course.solved?.length} className="in-chat" />
      {history.length === 0 && streaming == null && (
        <div className="card">
          <p className="lead-sm">
            {emptyLine}
          </p>
          <div className="row wrap">
            {STARTERS.map((s) => (
              <button key={s} className="secondary small" onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      {history.map((m, i) => (
        <div key={m.id} className={`bubble ${m.role}`}>
          {m.attachments && (
            <div className="row wrap chips">
              {m.attachments.map((a) => (
                <span key={a} className="chip">
                  📎 {a}
                </span>
              ))}
            </div>
          )}
          <Markdown>{m.text}</Markdown>
          {m.role === 'assistant' && (companion.voiceAvailable || (i === history.length - 1 && streaming == null)) && (
            <div className="row bubble-acts">
              {companion.voiceAvailable && (
                <button className="ghost tiny" onClick={() => say(m.text, { force: true, mood: 'speaking' })} title="Read this aloud">
                  🔊 Say it
                </button>
              )}
              {i === history.length - 1 && streaming == null && (
                <button className="ghost tiny go-deeper" onClick={() => send(GO_DEEPER)} title="A fuller answer, this once">
                  Go deeper ›
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {streaming != null && (
        <div className="bubble assistant">{streaming ? <Markdown>{streaming}</Markdown> : <span className="muted">She’s thinking…</span>}</div>
      )}
      {error && <p className="notice error">{error}</p>}
      <div ref={end} />

      <div className="tutor-len">
        <AnswerLengthPick compact />
      </div>
      <div
        className="composer"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (e.dataTransfer.files.length) attach(e.dataTransfer.files)
        }}
      >
        {(files.length > 0 || reading) && (
          <div className="row wrap chips">
            {files.map((f) => (
              <span key={f.id} className="chip">
                {f.preview ? <img src={f.preview} alt="" /> : '📄'} {f.name}
                <button
                  className="chip-x"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => {
                    if (f.preview) URL.revokeObjectURL(f.preview)
                    setFiles((v) => v.filter((x) => x.id !== f.id))
                  }}
                >
                  ×
                </button>
              </span>
            ))}
            {reading && <span className="chip muted">Reading…</span>}
          </div>
        )}
        {mic.listening && (
          <p className="small listening">
            <span className="rec-dot" /> Listening… {mic.partial && <em>{mic.partial}</em>}
          </p>
        )}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            send(input)
          }}
          onPaste={(e) => {
            const imgs = Array.from(e.clipboardData.files).filter(isImageFile)
            if (imgs.length) {
              e.preventDefault()
              attach(imgs)
            }
          }}
        >
          <button type="button" className="icon-btn" title="Attach files or photos" aria-label="Attach files or photos" onClick={() => pick.current?.click()}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M16.5 6.5 8.4 14.6a2 2 0 0 0 2.8 2.8l8.1-8.1a4 4 0 0 0-5.7-5.7L5.5 11.7a6 6 0 0 0 8.5 8.5l6.2-6.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
          <input ref={pick} type="file" multiple accept={ACCEPT} hidden onChange={(e) => {
            if (e.target.files) attach(e.target.files)
            e.target.value = ''
          }} />
          {mic.available && (
            <button
              type="button"
              className={`icon-btn ${mic.listening ? 'on' : ''}`}
              title={mic.listening ? 'Stop listening' : 'Talk instead of typing'}
              aria-label={mic.listening ? 'Stop listening' : 'Talk instead of typing'}
              aria-pressed={mic.listening}
              onClick={mic.toggle}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" fill={mic.listening ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" />
                <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          )}
          <textarea
            rows={2}
            value={input}
            placeholder={mic.listening ? 'Speak, and your words appear here…' : 'Ask her anything…'}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send(input)
              }
            }}
          />
          <button
            type="button"
            className="icon-btn call-start"
            title={`Call ${me}: talk it through out loud, hands-free`}
            aria-label={`Call ${me}`}
            disabled={streaming != null}
            onClick={() => setCall(placeCall())}
          >
            <PhoneIcon size={19} />
            <span>Call her</span>
          </button>
          <MuteButton compact />
          {streaming != null ? (
            <button type="button" className="secondary" onClick={() => ctrl.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" disabled={(!input.trim() && !files.length) || reading}>
              Send
            </button>
          )}
        </form>
      </div>
      {call && (
        <CallMode
          course={course}
          materials={materials}
          started={call}
          history={history.map((m) => ({ role: m.role, text: m.text }))}
          topic={course.name}
          onTurn={(said, _sent, reply) => {
            // Saved like typed messages, so the call shows up in the chat.
            const at = Date.now()
            void db.chats.bulkAdd([
              { id: uid(), courseId: course.id, role: 'user', text: said, createdAt: at },
              { id: uid(), courseId: course.id, role: 'assistant', text: reply, createdAt: at + 1 },
            ])
          }}
          onClose={() => setCall(null)}
        />
      )}
      {history.length > 0 && (
        <span className="self-start">
          <ConfirmButton className="ghost small" ask="Clear this chat?" onConfirm={() => void db.chats.where({ courseId: course.id }).delete()}>
            Clear chat
          </ConfirmButton>
        </span>
      )}
    </div>
  )
}
