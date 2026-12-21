import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import divider from '../assets/art/divider.svg'
import { Emote, SpeechBubble, VoiceButtons } from '../components/Companion'
import { MommyRig } from '../components/MommyRig'
import { ScenePicker } from '../components/ScenePicker'
import { inClaude } from '../lib/claude'
import { db, uid } from '../lib/db'
import { useMedia } from '../lib/motion'
import { FULL } from '../lib/rigs'
import { useSettings } from '../lib/settings'

// How much of her full-length picture to show: to the knees on wide screens, to the hips on narrow ones.
const WIDE_VIEW = { x: 130, y: 0, w: 764, h: 1180 }
const NARROW_VIEW = { x: 150, y: 0, w: 724, h: 800 }

export function Home() {
  const settings = useSettings()
  const nav = useNavigate()
  const narrow = useMedia('(max-width: 760px)')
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
      <section className="stage">
        <div className="stage-mommy">
          <div className="mommy-full-wrap">
            <MommyRig key={narrow ? 'n' : 'w'} rig={FULL} view={narrow ? NARROW_VIEW : WIDE_VIEW} className="mommy-full" />
            <Emote className="full" />
          </div>
          <div className="stage-say">
            <SpeechBubble className="tail-side" />
            <VoiceButtons compact />
          </div>
        </div>
        <div className="stage-text">
          <p className="eyebrow">Your private study chamber</p>
          <h1>{goth ? 'Come sit by the candle, darling.' : 'Your study desk'}</h1>
          <p className="lead">
            Bring me your lecture slides, readings and notes. I'll turn them into units and lessons, a question bank, practice
            sets and timed exams, read them to you, and mark your essays with honest feedback.
          </p>
          <img src={divider} alt="" className="divider" />
          {!inClaude && !settings.apiKey && (
            <p className="notice">
              You're using the website copy, which needs an Anthropic API key in Settings. Open the app inside Claude to use
              your own Claude plan instead.
            </p>
          )}
          <form className="new-course" onSubmit={create}>
            <input
              placeholder="New course, e.g. BIO 201: Cell Biology"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="New course name"
            />
            <button type="submit" disabled={!name.trim()} data-sfx="sparkle">
              Begin a course <span aria-hidden>›</span>
            </button>
          </form>
        </div>
      </section>

      <section className="home-section">
        <h2 className="section-title">Your courses</h2>
        {courses && courses.length === 0 && (
          <div className="empty card">
            <p className="muted">No courses yet. Name one above and I'll get the candles lit.</p>
          </div>
        )}
        <div className="grid">
          {courses?.map((c) => {
            const k = counts?.[c.id]
            const pctDone = k?.lessons ? Math.round((k.studied / k.lessons) * 100) : 0
            return (
              <Link key={c.id} to={`/c/${c.id}`} className="card course-card" data-sfx="page">
                <h3>{c.name}</h3>
                {c.overview && <p className="muted clamp">{c.overview}</p>}
                <div className="bar wide">
                  <span style={{ width: `${pctDone}%` }} className="good" />
                </div>
                <div className="row course-meta">
                  <span className="small muted grow">
                    {k?.studied ?? 0}/{k?.lessons ?? 0} lessons studied · {k?.questions ?? 0} questions
                  </span>
                  <span className="go" aria-hidden>
                    ›
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      <section className="home-section">
        <h2 className="section-title">Where shall we study?</h2>
        <p className="muted small">Pick a room. It fills the background, and Mommy sits in it with you.</p>
        <ScenePicker />
      </section>
    </div>
  )
}
