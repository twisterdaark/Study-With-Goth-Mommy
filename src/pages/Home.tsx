import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Emote, SpeechBubble, VoiceButtons } from '../components/Companion'
import { ConfirmButton } from '../components/Confirm'
import { JobStatus, useJob } from '../components/Job'
import { MommyRig } from '../components/MommyRig'
import { ScenePicker } from '../components/ScenePicker'
import { generateOutline } from '../lib/ai'
import { inClaude } from '../lib/claude'
import { db, deleteCourse, uid } from '../lib/db'
import { ACCEPT, fileToMaterials, formatBytes, textToMaterial } from '../lib/files'
import { courseStats, type HomeData, isNotes, provisionalName, recommend, type Recommendation, upNext } from '../lib/home'
import { useLine } from '../lib/lines'
import { useMedia } from '../lib/motion'
import { FULL } from '../lib/rigs'
import { nameOf, useSettings } from '../lib/settings'
import { murmur, useMic } from '../lib/voice'
import { saveOutline } from './Overview'
import './home.css'

// How much of her full-length picture to show: to the knees beside the panel, head and shoulders in the
// compact row on narrow screens.
const WIDE_VIEW = { x: 130, y: 0, w: 764, h: 1180 }
const COMPACT_VIEW = { x: 200, y: 20, w: 600, h: 600 }

const SUGGESTIONS: { text: string; upload?: boolean }[] = [
  { text: 'Bode plots for my controls exam on Friday' },
  { text: 'Make my lecture slides into a course', upload: true },
  { text: 'Organic chemistry reactions, from the very start' },
  { text: 'Supply and demand, explained from zero' },
]

/** How many course cards show before "Show all". */
const FIRST_COURSES = 4

export function Home() {
  const narrow = useMedia('(max-width: 760px)')
  const data = useLiveQuery(async (): Promise<HomeData> => {
    const [courses, units, lessons, questions, attempts] = await Promise.all([
      db.courses.orderBy('updatedAt').reverse().toArray(),
      db.units.toArray(),
      db.lessons.toArray(),
      db.questions.toArray(),
      db.attempts.toArray(),
    ])
    return { courses, units, lessons, questions, attempts }
  }, [])
  // The course being built right now: shown as a card that is still filling in, and kept out of the suggestions.
  const [building, setBuilding] = useState('')

  return (
    <div className="page home">
      <div className="home-grid">
        <HerStage narrow={narrow} />
        <div className="home-main">
          <NewCourse onBuilding={setBuilding} />
          {data && <HomeLists data={data} building={building} />}
        </div>
      </div>
      <HomeScenes />
    </div>
  )
}

/** Her, big beside the panel on wide screens; a compact portrait beside her speech bubble on narrow ones. */
function HerStage({ narrow }: { narrow: boolean }) {
  return (
    <aside className={`hs ${narrow ? 'compact' : ''}`}>
      {!narrow && (
        <div className="hs-say">
          <SpeechBubble className="tail-down" />
        </div>
      )}
      <div className="hs-figure">
        <MommyRig key={narrow ? 'n' : 'w'} rig={FULL} view={narrow ? COMPACT_VIEW : WIDE_VIEW} className="hs-rig" />
        <Emote className="full" />
      </div>
      {narrow ? (
        <div className="hs-side">
          <SpeechBubble className="tail-left" />
          <VoiceButtons compact />
        </div>
      ) : (
        <div className="hs-voice">
          <VoiceButtons compact />
        </div>
      )}
    </aside>
  )
}

// ---------- the new-course box ----------

function NewCourse({ onBuilding }: { onBuilding: (id: string) => void }) {
  const settings = useSettings()
  const nav = useNavigate()
  const job = useJob()
  const greet = useLine('homeTitle')
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [drag, setDrag] = useState(false)
  const [warn, setWarn] = useState<string[]>([])
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const mic = useMic((t) => setText((v) => (v.trim() ? `${v.trimEnd()} ${t}` : t)))

  // The box grows with what you type or paste, up to about half the screen.
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, Math.max(160, window.innerHeight * 0.45))}px`
  }, [text])

  const addFiles = (list: FileList | File[] | null) => {
    const add = Array.from(list ?? [])
    if (!add.length) return
    setFiles((f) => [...f, ...add.filter((a) => !f.some((x) => x.name === a.name && x.size === a.size))])
    area.current?.focus()
  }

  const ready = !!(text.trim() || files.length) && !job.busy
  const submit = () => {
    if (!ready) return
    if (mic.listening) mic.toggle()
    const raw = text.trim()
    const notes = isNotes(raw)
    // A short line is the topic (and the course's source when there are no files); long text is notes.
    const topic = notes ? '' : raw
    const picked = files
    const name = provisionalName(raw, picked)
    setWarn([])
    murmur('thinking', 'thinking')
    const label = picked.length
      ? `Reading ${picked.length === 1 ? picked[0].name : `${picked.length} files`} and building your course`
      : notes
        ? 'Reading your notes and building your course'
        : `Building “${name}”`
    void job.run(label, async (opts) => {
      const id = uid()
      const now = Date.now()
      await db.courses.add({ id, name, description: topic, overview: '', createdAt: now, updatedAt: now })
      onBuilding(id)
      try {
        if (notes) await db.materials.add(textToMaterial('Pasted notes', raw, id))
        const errs: string[] = []
        for (const f of picked) {
          try {
            await db.materials.bulkAdd(await fileToMaterials(f, id))
          } catch (e) {
            errs.push(e instanceof Error ? e.message : String(e))
          }
        }
        setWarn(errs)
        const materials = await db.materials.where({ courseId: id }).sortBy('addedAt')
        if (!materials.length && !topic) throw new Error("I couldn't read any of those files. Try PDF, PowerPoint, Word, photos or text.")
        // With files, what you typed is a note on them; without, it is the whole topic.
        const outline = await generateOutline(materials, materials.length ? topic : '', opts, { name, description: topic })
        await saveOutline(id, outline)
        const title = outline.courseTitle.trim()
        if (title && title.length <= 80) await db.courses.update(id, { name: title })
      } catch (e) {
        // Nothing half-built is left behind; what you typed and picked stays in the box to try again.
        await deleteCourse(id)
        throw e
      } finally {
        onBuilding('')
      }
      setText('')
      setFiles([])
      murmur('pleased', 'proud', { speak: false })
      if (alive.current) nav(`/c/${id}`)
    })
  }

  return (
    <section className="hp">
      <p className="eyebrow">New course</p>
      <h1 className="hp-title">What do you want to learn next?</h1>
      <p className="hp-lead">
        {greet} Give me a topic, a class or an exam, or hand me your notes and slides, and I’ll build you a course we can
        study together.
      </p>

      <form
        className={`hc ${drag ? 'over' : ''} ${job.busy ? 'busy' : ''}`}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          addFiles(e.dataTransfer.files)
        }}
      >
        <textarea
          ref={area}
          className="hc-input"
          rows={2}
          value={text}
          disabled={job.busy}
          aria-label="What do you want to learn?"
          placeholder={
            mic.listening
              ? 'Speak, and your words appear here…'
              : files.length
                ? 'Anything I should know? e.g. “Midterm covers weeks 1-6” (optional)'
                : 'Type a topic, class or exam, or paste your notes…'
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault()
              addFiles(e.clipboardData.files)
            }
          }}
        />
        {files.length > 0 && (
          <div className="hc-files">
            {files.map((f, i) => (
              <span key={`${f.name}-${f.size}`} className="hc-file">
                <FileGlyph name={f.name} />
                <span className="clamp1">{f.name}</span>
                <span className="muted">{formatBytes(f.size)}</span>
                <button
                  type="button"
                  className="chip-x"
                  aria-label={`Remove ${f.name}`}
                  disabled={job.busy}
                  onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {mic.listening && (
          <p className="listening hc-listening">
            <span className="rec-dot" /> Listening… {mic.partial && <em>{mic.partial}</em>}
          </p>
        )}
        <div className="hc-tools">
          {mic.available && (
            <button
              type="button"
              className={`icon-btn hc-tool ${mic.listening ? 'on' : ''}`}
              aria-pressed={mic.listening}
              title={mic.listening ? 'Stop listening' : 'Say it instead of typing'}
              onClick={mic.toggle}
              disabled={job.busy}
            >
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
                <rect x="9" y="3" width="6" height="11" rx="3" fill={mic.listening ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" />
                <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              {mic.listening ? 'Stop' : 'Record'}
            </button>
          )}
          <button type="button" className="icon-btn hc-tool" title="Add files or photos" onClick={() => picker.current?.click()} disabled={job.busy}>
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
              <path
                d="M20.5 11.5 12.6 19.4a5 5 0 0 1-7.1-7.1l8.2-8.2a3.4 3.4 0 0 1 4.8 4.8l-8.1 8.1a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Upload
          </button>
          <input
            ref={picker}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <span className="grow hc-hint">{drag ? 'Drop to add' : ''}</span>
          <button type="submit" className="hc-send" disabled={!ready} aria-label="Build my course" title="Build my course (Enter)" data-sfx="sparkle">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
              <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </form>

      <JobStatus job={job} />
      {warn.map((w, i) => (
        <p key={i} className="notice error small">
          {w}
        </p>
      ))}
      {!inClaude && !settings.apiKey && (
        <p className="notice small">
          You’re using the website copy, which needs an Anthropic API key in <Link to="/settings">Settings</Link>. Open the
          app inside Claude to use your own Claude plan instead.
        </p>
      )}

      <div className="hc-chips" aria-label="Ideas">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.text}
            type="button"
            className="hc-chip"
            disabled={job.busy}
            data-sfx="soft"
            onClick={() => {
              if (s.upload) return picker.current?.click()
              setText(s.text)
              area.current?.focus()
            }}
          >
            <span aria-hidden>{s.upload ? '⇪' : '✦'}</span> {s.text}
          </button>
        ))}
      </div>
    </section>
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

// ---------- up next, your courses, recommended ----------

function HomeLists({ data, building }: { data: HomeData; building: string }) {
  const emptyLine = useLine('homeEmpty')
  const [all, setAll] = useState(false)
  const stats = useMemo(() => courseStats(data), [data])
  const settled = useMemo(() => ({ ...data, courses: data.courses.filter((c) => c.id !== building) }), [data, building])
  const next = useMemo(() => upNext(settled), [settled])
  const recs = useMemo(() => recommend(settled), [settled])
  const shown = all ? data.courses : data.courses.slice(0, FIRST_COURSES)

  return (
    <>
      {next && (
        <section className="hn" aria-label="Up next">
          <span className="hn-mark" aria-hidden>
            {next.started ? '❧' : '✦'}
          </span>
          <div className="hn-text">
            <p className="eyebrow">{next.started ? 'Pick up where we stopped' : 'Up next'}</p>
            <Link className="hn-title" to={`/c/${next.course.id}/lesson/${next.lesson.id}`}>
              {next.lesson.title}
            </Link>
            <span className="muted small clamp1">
              {next.course.name} · Unit {next.unitIndex + 1}: {next.unit.title}
            </span>
          </div>
          <Link className="btn hn-go" to={`/c/${next.course.id}/lesson/${next.lesson.id}`} data-sfx="page">
            {next.started ? 'Continue' : 'Start'} <span aria-hidden>→</span>
          </Link>
        </section>
      )}

      <section className="home-section">
        <div className="hl-head">
          <h2 className="section-title">Your courses</h2>
          {data.courses.length > FIRST_COURSES && (
            <button className="ghost small hl-all" onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? 'Show fewer' : `Show all ${data.courses.length}`}
            </button>
          )}
        </div>
        {data.courses.length === 0 && (
          <div className="empty card">
            <p className="muted">{emptyLine}</p>
          </div>
        )}
        <div className="grid hl-courses">
          {shown.map((c) => {
            const k = stats[c.id] ?? { lessons: 0, done: 0, questions: 0, units: 0 }
            const pct = k.lessons ? Math.round((k.done / k.lessons) * 100) : 0
            const busy = c.id === building
            return (
              <article key={c.id} className={`card course-card ${busy ? 'building' : ''}`} aria-busy={busy}>
                {!busy && <Link className="cc-cover" to={`/c/${c.id}`} aria-label={`Open ${c.name}`} data-sfx="page" />}
                <h3 className="cc-name">{c.name}</h3>
                {busy ? (
                  <p className="muted small cc-sub">Building the units and lessons…</p>
                ) : (
                  c.overview && <p className="muted small clamp cc-sub">{c.overview}</p>
                )}
                <div className="cc-progress">
                  <span>{busy ? 'Writing the outline' : `${k.done} of ${k.lessons} lesson${k.lessons === 1 ? '' : 's'} done`}</span>
                  {!busy && <span className="muted">{pct}%</span>}
                </div>
                <div className={`bar wide cc-bar ${busy ? 'cc-wait' : ''}`}>
                  <span style={{ width: busy ? '35%' : `${pct}%` }} className={busy ? '' : 'good'} />
                </div>
                <div className="row course-meta">
                  <span className="small muted grow">
                    {busy ? 'Lessons appear here when she’s done' : `${k.lessons} lesson${k.lessons === 1 ? '' : 's'} · ${k.questions} question${k.questions === 1 ? '' : 's'}`}
                  </span>
                  {!busy && (
                    <span className="cc-del">
                      <ConfirmButton className="ghost small cc-del-btn" ask={`Delete “${c.name}”?`} yes="Delete" onConfirm={() => deleteCourse(c.id)}>
                        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
                          <path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span className="sr-only">Delete {c.name}</span>
                      </ConfirmButton>
                    </span>
                  )}
                  <span className="go" aria-hidden>
                    ›
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      {recs.length > 0 && (
        <section className="home-section">
          <h2 className="section-title">Recommended for you</h2>
          <div className="grid hr-grid">
            {recs.map((r) => (
              <RecCard key={r.id} r={r} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

const REC_GLYPH: Record<Recommendation['kind'], string> = {
  practise: '✎',
  continue: '❧',
  cards: '❖',
  exam: '⌛',
  bank: '✚',
  setup: '✦',
}

function RecCard({ r }: { r: Recommendation }) {
  return (
    <Link to={r.to} className={`card rec rec-${r.kind}`} data-sfx="page">
      <span className="rec-head">
        <span className="rec-glyph" aria-hidden>
          {REC_GLYPH[r.kind]}
        </span>
        <span className="eyebrow">{r.tag}</span>
      </span>
      <strong className="rec-title">{r.title}</strong>
      <span className="muted small rec-why">{r.why}</span>
      <span className="go rec-go" aria-hidden>
        ›
      </span>
    </Link>
  )
}

function HomeScenes() {
  const settings = useSettings()
  return (
    <section className="home-section">
      <h2 className="section-title">Where shall we study?</h2>
      <p className="muted small">Pick a room. It fills the background, and {nameOf(settings)} sits in it with you.</p>
      <ScenePicker />
    </section>
  )
}
