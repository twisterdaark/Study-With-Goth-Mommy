import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import full from '../assets/art/mommy-full.webp'
import divider from '../assets/art/divider.svg'
import { inClaude } from '../lib/claude'
import { db, uid } from '../lib/db'
import { useSettings } from '../lib/settings'

export function Home() {
  const settings = useSettings()
  const nav = useNavigate()
  const courses = useLiveQuery(() => db.courses.orderBy('updatedAt').reverse().toArray(), [])
  const counts = useLiveQuery(async () => {
    const out: Record<string, { lessons: number; questions: number; studied: number }> = {}
    for (const c of courses ?? []) {
      const ls = await db.lessons.where({ courseId: c.id }).toArray()
      out[c.id] = {
        lessons: ls.length,
        studied: ls.filter((l) => l.completedAt).length,
        questions: await db.questions.where({ courseId: c.id }).count(),
      }
    }
    return out
  }, [courses])
  const [name, setName] = useState('')
  const goth = settings.persona === 'goth'

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const id = uid()
    await db.courses.add({ id, name: name.trim(), description: '', overview: '', createdAt: Date.now(), updatedAt: Date.now() })
    nav(`/c/${id}/materials`)
  }

  return (
    <div className="page home">
      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow">Your private study chamber</p>
          <h1>{goth ? 'Come sit by the candle, darling.' : 'Your study desk'}</h1>
          <p className="lead">
            Bring me your lecture slides, readings and notes. I'll turn them into units and lessons, a question bank, practice
            sets and timed exams, read them to you, and mark your essays with honest feedback.
          </p>
          <img src={divider} alt="" className="divider" />
          {!inClaude && !settings.apiKey && (
            <p className="notice">
              You're using the website copy, which needs an Anthropic API key in <Link to="/settings">Settings</Link>. Open the
              app inside Claude to use your own Claude plan instead.
            </p>
          )}
          <form className="new-course" onSubmit={create}>
            <input
              placeholder="New course, e.g. BIO 201: Cell Biology"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="New course name"
            />
            <button type="submit" disabled={!name.trim()}>
              Begin a course
            </button>
          </form>
        </div>
        <div className="hero-art" aria-hidden>
          <img src={full} alt="" />
        </div>
      </section>

      {courses && courses.length === 0 && <p className="muted center-text">No courses yet. Name one above to begin.</p>}
      {courses && courses.length > 0 && <h2 className="section-title">Your courses</h2>}
      <div className="grid">
        {courses?.map((c) => {
          const k = counts?.[c.id]
          const pctDone = k?.lessons ? Math.round((k.studied / k.lessons) * 100) : 0
          return (
            <Link key={c.id} to={`/c/${c.id}`} className="card course-card">
              <h3>{c.name}</h3>
              {c.overview && <p className="muted clamp">{c.overview}</p>}
              <div className="bar wide">
                <span style={{ width: `${pctDone}%` }} className="good" />
              </div>
              <p className="small muted">
                {k?.studied ?? 0}/{k?.lessons ?? 0} lessons studied · {k?.questions ?? 0} questions
              </p>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
