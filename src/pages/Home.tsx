import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db, uid } from '../lib/db'
import { useSettings } from '../lib/settings'

export function Home() {
  const settings = useSettings()
  const nav = useNavigate()
  const courses = useLiveQuery(() => db.courses.orderBy('updatedAt').reverse().toArray(), [])
  const counts = useLiveQuery(async () => {
    const out: Record<string, { lessons: number; questions: number }> = {}
    for (const c of courses ?? []) {
      out[c.id] = {
        lessons: await db.lessons.where({ courseId: c.id }).count(),
        questions: await db.questions.where({ courseId: c.id }).count(),
      }
    }
    return out
  }, [courses])
  const [name, setName] = useState('')

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const id = uid()
    await db.courses.add({ id, name: name.trim(), description: '', overview: '', createdAt: Date.now(), updatedAt: Date.now() })
    nav(`/c/${id}/materials`)
  }

  return (
    <div className="page">
      <section className="hero">
        <h1>{settings.persona === 'goth' ? 'Come sit by the candle, darling.' : 'Your study desk'}</h1>
        <p className="lead">
          Give me your lecture slides, readings and notes. I'll turn them into units and lessons, a question bank, practice
          sets and timed exams, and grade your essays with real feedback.
        </p>
        {!settings.apiKey && (
          <p className="notice">
            First, add your Anthropic API key in <Link to="/settings">Settings</Link>. It stays in this browser.
          </p>
        )}
      </section>

      <form className="row card" onSubmit={create}>
        <input
          placeholder="New course name, e.g. BIO 201: Cell Biology"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="New course name"
        />
        <button type="submit" disabled={!name.trim()}>
          Create course
        </button>
      </form>

      {courses && courses.length === 0 && <p className="muted">No courses yet. Create one above to begin.</p>}
      <div className="grid">
        {courses?.map((c) => (
          <Link key={c.id} to={`/c/${c.id}`} className="card course-card">
            <h3>{c.name}</h3>
            {c.overview && <p className="muted clamp">{c.overview}</p>}
            <p className="small muted">
              {counts?.[c.id]?.lessons ?? 0} lessons · {counts?.[c.id]?.questions ?? 0} questions
            </p>
          </Link>
        ))}
      </div>
    </div>
  )
}
