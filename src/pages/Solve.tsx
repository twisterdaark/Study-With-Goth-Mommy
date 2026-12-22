// "Solve my homework": snap, upload or type a problem and she works it out on her board, step by step, out loud.
// The solve page (photo / PDF / text in, the solved problems list), the player for one solved problem, the "which
// course?" picker for the home screen, and the small "Solve a problem" entry used on the course pages.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { BoardLesson } from '../components/board/BoardLesson'
import { ConfirmButton } from '../components/Confirm'
import { useJob } from '../components/Job'
import { db, uid } from '../lib/db'
import { base64ToBlob, fileToMaterial, isImageFile, pdfToImages } from '../lib/files'
import { fill } from '../lib/lines'
import { useMedia } from '../lib/motion'
import { nameOf, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import {
  deleteSolved,
  gist,
  lessonFor,
  MAX_PHOTOS,
  saveSolved,
  type SolvedProblem,
  solveHref,
  solveProblem,
  thumbnail,
  UnreadableError,
  updateSolved,
} from '../lib/solve'
import type { Track } from '../lib/summary'
import { murmur, say, setMood, stopSpeaking } from '../lib/voice'
import { lessonHref } from '../lib/summary'
import { type CourseData, useCourse } from './CourseLayout'
import { Preparing } from './LessonPage'
import './solve.css'

// ---------- small pieces ----------

function CameraIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.4-2h5.8l1.4 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="12" cy="12.8" r="3.3" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  )
}

function UploadIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d="M12 15V4.5M7.5 9 12 4.5 16.5 9M5 15.5v2.5A1.5 1.5 0 0 0 6.5 19.5h11a1.5 1.5 0 0 0 1.5-1.5v-2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** A board with a tick on it: "solve it on the board". */
export function SolveIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <rect x="3" y="4" width="18" height="12.5" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M7.5 10.5 10 13l6-5.5M9 20.5l3-4 3 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const when = (t: number) => {
  const d = new Date(t)
  const today = new Date()
  const same = d.toDateString() === today.toDateString()
  return same ? `Today, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}


/** "Stuck on a problem? Solve it on the board": the way in from the course pages. */
export function SolveEntry({ courseId, count = 0, className = '' }: { courseId: string; count?: number; className?: string }) {
  const me = nameOf(useSettings())
  return (
    <section className={`card solve-entry ${className}`}>
      <span className="se-ic" aria-hidden>
        <CameraIcon size={22} />
      </span>
      <div className="se-text">
        <b>Stuck on a problem?</b>
        <span className="muted small">Snap your homework or an exam question and {me} solves it on the board, step by step.</span>
      </div>
      <Link className="btn small se-go" to={solveHref(courseId)} data-sfx="page">
        <span>Solve a problem</span>
        {count > 0 && <span className="se-count">{count} solved</span>}
      </Link>
    </section>
  )
}

// ---------- the solve page ----------

interface Photo {
  id: string
  name: string
  blob: Blob
  url: string
}

export function SolvePage() {
  const data = useCourse()
  const { course } = data
  const s = useSettings()
  const me = nameOf(s)
  const nav = useNavigate()
  const job = useJob()
  const touch = useMedia('(pointer: coarse)')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [text, setText] = useState('')
  const [reading, setReading] = useState(false)
  const [note, setNote] = useState('')
  const [unreadable, setUnreadable] = useState('')
  const [drag, setDrag] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  const kept = useRef<Photo[]>([])
  kept.current = photos
  const solved = course.solved ?? []

  useEffect(() => () => kept.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  const add = async (list: FileList | File[]) => {
    setReading(true)
    setNote('')
    setUnreadable('')
    const out: Photo[] = []
    for (const f of Array.from(list)) {
      try {
        if (isImageFile(f)) {
          const m = await fileToMaterial(f, '')
          const blob = base64ToBlob(m.data, m.mediaType)
          out.push({ id: uid(), name: f.name || 'Photo', blob, url: URL.createObjectURL(blob) })
        } else if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          const pages = await pdfToImages(await f.arrayBuffer(), MAX_PHOTOS)
          pages.forEach((blob, i) => out.push({ id: uid(), name: `${f.name} · page ${i + 1}`, blob, url: URL.createObjectURL(blob) }))
        } else {
          setNote(`${f.name}: use a photo, a screenshot or a PDF (or paste the text below).`)
        }
      } catch {
        setNote(`${f.name}: couldn’t read this file. Try a photo or a screenshot instead.`)
      }
    }
    setPhotos((v) => {
      const all = [...v, ...out]
      if (all.length > MAX_PHOTOS) {
        all.slice(MAX_PHOTOS).forEach((p) => URL.revokeObjectURL(p.url))
        setNote(`I can look at ${MAX_PHOTOS} pages at once, so I kept the first ${MAX_PHOTOS}.`)
      }
      return all.slice(0, MAX_PHOTOS)
    })
    setReading(false)
  }
  const remove = (id: string) =>
    setPhotos((v) => {
      v.filter((p) => p.id === id).forEach((p) => URL.revokeObjectURL(p.url))
      return v.filter((p) => p.id !== id)
    })

  const ready = (photos.length > 0 || text.trim().length > 0) && !reading && !job.busy
  const go = () => {
    if (!ready) return
    stopSpeaking()
    setUnreadable('')
    setMood('thinking')
    murmur('thinking', 'thinking')
    sfx.send()
    const input = { images: photos.map((p) => p.blob), text }
    void job.run(`${me} is reading your problem`, async (opts) => {
      try {
        const sol = await solveProblem(course, data.units, data.lessons, data.materials, input, opts)
        const id = uid()
        const entry: SolvedProblem = {
          id,
          title: sol.title,
          at: Date.now(),
          board: { parts: sol.parts },
          problem: sol.problem || text.trim(),
          lessonId: lessonFor(sol.lessonTitle, data.lessons),
          thumb: photos[0] ? await thumbnail(photos[0].blob) : null,
        }
        await saveSolved(course.id, entry)
        sfx.success()
        nav(solveHref(course.id, id))
      } catch (e) {
        if (e instanceof UnreadableError) {
          setUnreadable(e.said)
          sfx.wrong()
          void say(e.said, { mood: 'gentle' })
          return
        }
        setMood('idle')
        throw e
      }
    })
  }

  const leadLine = useMemo(
    () =>
      s.persona === 'plain'
        ? 'Take a photo of the problem, upload a PDF page, or type it in. I’ll solve it on the board, step by step.'
        : fill('Show me what’s giving you trouble, {you}. Snap it, drop it in or type it, and I’ll work it out on the board with you.'),
    [s.persona, s.girl, s.studentName],
  )
  // What she says back (can't read it, or working on it) scrolls into view above the dock.
  const reply = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (unreadable || job.busy) reply.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [unreadable, job.busy])

  return (
    <div className="stack solve-page">
      <section
        className={`card solve-card ${drag ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          if (e.dataTransfer.files.length) void add(e.dataTransfer.files)
        }}
        onPaste={(e) => {
          const imgs = Array.from(e.clipboardData.files).filter(isImageFile)
          if (imgs.length) {
            e.preventDefault()
            void add(imgs)
          }
        }}
      >
        <div className="sv-head">
          <span className="sv-badge" aria-hidden>
            <SolveIcon size={22} />
          </span>
          <div>
            <h2>Solve a problem on the board</h2>
            <p className="muted small sv-lead">{leadLine}</p>
          </div>
        </div>

        <div className="sv-pick">
          {touch && (
            <button type="button" className="sv-pick-btn" onClick={() => camera.current?.click()} disabled={job.busy}>
              <CameraIcon /> Take a photo
            </button>
          )}
          <button type="button" className={`sv-pick-btn ${touch ? 'secondary' : ''}`} onClick={() => upload.current?.click()} disabled={job.busy}>
            <UploadIcon /> {touch ? 'Upload' : 'Upload a photo or PDF'}
          </button>
          {!touch && <span className="muted small sv-paste">or paste a screenshot (Ctrl+V), or drop it here</span>}
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => {
            if (e.target.files) void add(e.target.files)
            e.target.value = ''
          }} />
          <input ref={upload} type="file" accept="image/*,.pdf,application/pdf" multiple hidden onChange={(e) => {
            if (e.target.files) void add(e.target.files)
            e.target.value = ''
          }} />
        </div>

        {(photos.length > 0 || reading) && (
          <div className="sv-photos">
            {photos.map((p) => (
              <figure key={p.id} className="sv-photo">
                <img src={p.url} alt={p.name} />
                <figcaption className="clamp1">{p.name}</figcaption>
                <button type="button" className="sv-x" aria-label={`Remove ${p.name}`} onClick={() => remove(p.id)} disabled={job.busy}>
                  ×
                </button>
              </figure>
            ))}
            {reading && <span className="sv-photo sv-reading muted small">Reading…</span>}
          </div>
        )}

        <textarea
          className="sv-text"
          rows={photos.length ? 2 : 4}
          value={text}
          disabled={job.busy}
          placeholder={photos.length ? 'Anything to add? e.g. “only question 2b”, “we use radians” (optional)' : 'Or type or paste the problem here… e.g. “A ball is thrown up at 12 m/s. How high does it go?”'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) go()
          }}
        />
        {note && <p className="notice small">{note}</p>}

        {job.busy ? (
          <div className="sv-working" role="status" ref={reply}>
            <svg className="sv-scribble" viewBox="0 0 220 60" aria-hidden>
              <path d="M8,40 C28,12 46,52 66,26 S104,12 114,36 S152,48 168,20 S204,28 212,38" pathLength={1} />
            </svg>
            <div>
              <b>{job.label}…</b>
              <span className="muted small">{job.chars ? `Writing the board… ${job.chars.toLocaleString()} characters` : 'Working it out line by line'}</span>
            </div>
            <button className="ghost small" onClick={job.stop}>
              Stop
            </button>
          </div>
        ) : (
          <div className="row wrap sv-go-row">
            <button className="sv-go" onClick={go} disabled={!ready}>
              <SolveIcon /> Solve it on the board
            </button>
          </div>
        )}

        {unreadable && !job.busy && (
          <div className="sv-unreadable" role="alert" ref={reply}>
            <p>
              <b>{me}:</b> {unreadable}
            </p>
            <div className="row wrap">
              <button
                className="small"
                onClick={() => {
                  photos.forEach((p) => URL.revokeObjectURL(p.url))
                  setPhotos([])
                  setUnreadable('')
                  ;(touch ? camera : upload).current?.click()
                }}
              >
                <CameraIcon size={16} /> Try a clearer photo
              </button>
              <button className="secondary small" onClick={() => setUnreadable('')}>
                I’ll type it instead
              </button>
            </div>
          </div>
        )}
        {job.error && !job.busy && (
          <p className="notice error small" role="alert">
            {job.error}
          </p>
        )}
      </section>

      <SolvedList courseId={course.id} solved={solved} />
    </div>
  )
}

/** The problems she's solved in this course, newest first. */
function SolvedList({ courseId, solved }: { courseId: string; solved: SolvedProblem[] }) {
  if (!solved.length)
    return (
      <p className="muted small sv-none">
        Problems you solve here are kept, so you can watch the solution again before your exam.
      </p>
    )
  return (
    <section className="card sv-list" aria-label="Solved problems">
      <h2>
        Solved problems <span className="muted sv-n">{solved.length}</span>
      </h2>
      <ul>
        {solved.map((p) => (
          <li key={p.id} className={`sv-row ${p.doneAt ? 'is-done' : ''}`}>
            <Link className="sv-open" to={solveHref(courseId, p.id)} data-sfx="page">
              {p.thumb ? (
                <img className="sv-thumb" src={p.thumb} alt="" />
              ) : (
                <span className="sv-thumb sv-thumb-text" aria-hidden>
                  ∑
                </span>
              )}
              <span className="sv-body">
                <b className="clamp1">{p.title}</b>
                <span className="muted small clamp1">{gist(p.problem) || 'Typed problem'}</span>
                <span className="sv-meta small">
                  {when(p.at)}
                  {p.doneAt ? <span className="sv-done">✓ watched</span> : p.place ? <span className="sv-wip">in progress</span> : null}
                </span>
              </span>
              <span className="sv-play" aria-hidden>
                ▶
              </span>
            </Link>
            <ConfirmButton className="ghost tiny sv-del" ask="Delete this solved problem?" onConfirm={() => void deleteSolved(courseId, p.id)}>
              <span aria-label={`Delete ${p.title}`}>×</span>
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------- one solved problem, at the board ----------

function solvedTrack(courseId: string, p: SolvedProblem, data: CourseData): Track {
  const lesson = p.lessonId ? data.lessons.find((l) => l.id === p.lessonId) : undefined
  return {
    kind: 'solve',
    id: p.id,
    course: courseId,
    title: p.title,
    board: p.board,
    at: p.place ?? null,
    notes: p.notes ?? [],
    doneAt: p.doneAt ?? null,
    keyTerms: lesson?.keyTerms ?? [],
  }
}

export function SolvedPage() {
  const data = useCourse()
  const { course } = data
  const { solvedId = '' } = useParams()
  const me = nameOf(useSettings())
  const job = useJob()
  const [round, setRound] = useState(0)
  const p = course.solved?.find((x) => x.id === solvedId)
  const back = { name: 'Solved problems', to: solveHref(course.id) }

  if (!p)
    return (
      <div className="empty card stack">
        <p>That solved problem isn’t here any more (maybe it was deleted).</p>
        <Link className="btn self-start" to={solveHref(course.id)}>
          Solve a problem
        </Link>
      </div>
    )

  // Solving it again works from the problem as she read it (the full photo isn't kept).
  const redo = () =>
    void job.run(`${me} is solving it again`, async (opts) => {
      const sol = await solveProblem(course, data.units, data.lessons, data.materials, { images: [], text: p.problem }, opts)
      await updateSolved(course.id, p.id, { board: { parts: sol.parts }, title: sol.title, place: null, doneAt: null, notes: [] })
      setRound((r) => r + 1)
    })
  if (job.busy || job.error) return <div className="lesson-player"><Preparing job={job} title={p.title} what="solve" back={back} onRetry={redo} /></div>

  const lesson = p.lessonId ? data.lessons.find((l) => l.id === p.lessonId) : undefined
  return (
    <div className="lesson-player">
      <BoardLesson
        key={`${p.id}:${round}`}
        data={data}
        track={solvedTrack(course.id, p, data)}
        backTo={back}
        onRedo={redo}
        doneExtra={
          <>
            <Link className="btn" to={solveHref(course.id)} data-sfx="page">
              Solve another
            </Link>
            {lesson && (
              <Link className="btn secondary" to={lessonHref(course.id, lesson.id)} data-sfx="page" title={lesson.title}>
                Learn the lesson
              </Link>
            )}
          </>
        }
      />
    </div>
  )
}

// ---------- from the home screen: which course? ----------

export function SolvePick() {
  const courses = useLiveQuery(() => db.courses.orderBy('updatedAt').reverse().toArray(), [])
  if (!courses) return <p className="muted">Loading…</p>
  if (courses.length === 1) return <Navigate to={solveHref(courses[0].id)} replace />
  return (
    <div className="page">
      <p className="eyebrow">Solve a problem</p>
      <h1>Which course is it from?</h1>
      {courses.length === 0 ? (
        <div className="card stack">
          <p>Make a course first (even from a topic alone), then I can solve its problems with you.</p>
          <Link className="btn self-start" to="/">
            Back home
          </Link>
        </div>
      ) : (
        <div className="stack tight sv-pick-course">
          {courses.map((c) => (
            <Link key={c.id} className="btn secondary sv-course" to={solveHref(c.id)} data-sfx="page">
              <span className="clamp1">{c.name}</span>
              <span aria-hidden>›</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
