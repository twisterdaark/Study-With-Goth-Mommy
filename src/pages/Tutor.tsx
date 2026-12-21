import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Markdown } from '../components/Markdown'
import { chatStream } from '../lib/ai'
import { db, uid } from '../lib/db'
import { useSettings } from '../lib/settings'
import { useCourse } from './CourseLayout'

const STARTERS = [
  'Explain the hardest idea in this course like I’m new to it.',
  'What is most likely to be on the exam?',
  'Make me a one-page cheat sheet.',
  'Quiz me out loud, one question at a time.',
]

export function Tutor() {
  const { course, materials } = useCourse()
  const settings = useSettings()
  const history = useLiveQuery(() => db.chats.where({ courseId: course.id }).sortBy('createdAt'), [course.id]) ?? []
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState<string | null>(null)
  const [error, setError] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [history.length, streaming])

  const send = async (text: string) => {
    if (!text.trim() || streaming != null) return
    setError('')
    const userMsg = { id: uid(), courseId: course.id, role: 'user' as const, text: text.trim(), createdAt: Date.now() }
    await db.chats.add(userMsg)
    setInput('')
    setStreaming('')
    const c = new AbortController()
    ctrl.current = c
    try {
      const reply = await chatStream(course, materials, [...history, userMsg], setStreaming, c.signal)
      await db.chats.add({ id: uid(), courseId: course.id, role: 'assistant', text: reply, createdAt: Date.now() })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      // Drop the unanswered question so the chat still alternates user/assistant.
      await db.chats.delete(userMsg.id)
      setInput(userMsg.text)
    } finally {
      setStreaming(null)
    }
  }

  return (
    <div className="stack chat">
      {history.length === 0 && streaming == null && (
        <div className="card">
          <p>
            {settings.persona === 'goth'
              ? 'Ask me anything about your materials, darling. I’ve read every page.'
              : 'Ask anything about your materials.'}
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
      {history.map((m) => (
        <div key={m.id} className={`bubble ${m.role}`}>
          <Markdown>{m.text}</Markdown>
        </div>
      ))}
      {streaming != null && (
        <div className="bubble assistant">{streaming ? <Markdown>{streaming}</Markdown> : <span className="muted">Thinking…</span>}</div>
      )}
      {error && <p className="notice error">{error}</p>}
      <div ref={end} />
      <form
        className="row composer"
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
      >
        <textarea
          rows={2}
          value={input}
          placeholder="Ask a question…"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(input)
            }
          }}
        />
        {streaming != null ? (
          <button type="button" className="secondary" onClick={() => ctrl.current?.abort()}>
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!input.trim()}>
            Send
          </button>
        )}
      </form>
      {history.length > 0 && (
        <button className="ghost small self-start" onClick={() => confirm('Clear this chat?') && db.chats.where({ courseId: course.id }).delete()}>
          Clear chat
        </button>
      )}
    </div>
  )
}
