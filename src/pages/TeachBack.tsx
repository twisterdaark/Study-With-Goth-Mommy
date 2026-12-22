// "Teach it back" (the Feynman technique): explain a lesson or a whole unit to her as if you were teaching it, by
// talking or typing. One AI call marks it (lib/teachback.ts): a score, what you got right, what's missing (each with
// the right idea in a line and a way to learn it), one follow-up question and her verdict, read aloud.
// `/c/:courseId/teach` lists the topics with your best score on each; `?lesson=<id>` or `?unit=<id>` opens a session.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useJob } from '../components/Job'
import { TeachIcon } from '../components/TeachBackLink'
import { fill } from '../lib/lines'
import { rewardEvent } from '../lib/rewards'
import { getSettings, nameOf, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { lessonHref, unitHref } from '../lib/summary'
import {
  addGapsToReview,
  bandLabel,
  bestOf,
  coverPoints,
  gradeTeachBack,
  moodFor,
  nextToTeach,
  readTries,
  saveTry,
  scopeId,
  scopeTitle,
  type TeachGrade,
  type TeachScope,
  type TeachTry,
  teachHref,
  triesOf,
} from '../lib/teachback'
import { say, setMood, stopSpeaking, useMic } from '../lib/voice'
import { type CourseData, useCourse } from './CourseLayout'
import './teachback.css'

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/** How she asks (PG, a little teasing), and the plain tutor's version. */
const ASK = [
  'Your turn at the board, {you}. Teach me “{t}” like I’ve never heard of it.',
  'Go on, explain “{t}” to me. Impress me, {you}.',
  'Pretend I’m your student, {you}. What’s “{t}” all about?',
  'Teach me “{t}”, {you}. I’ll be listening very closely.',
]
const PLAIN_ASK = ['Explain “{t}” as if you were teaching it. I’ll point out what’s missing.', 'Teach “{t}” back to me in your own words.']

const askLine = (title: string) => fill(pick(getSettings().persona === 'plain' ? PLAIN_ASK : ASK).replace('{t}', title))

const scoreTone = (n: number) => (n >= 85 ? 'good' : n >= 65 ? 'ok' : n >= 40 ? 'mid' : 'low')
const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0)
const MIN_WORDS = 8

/** Pick a topic, or teach the one in the address. */
export function TeachBack() {
  const data = useCourse()
  const [sp] = useSearchParams()
  const lessonId = sp.get('lesson')
  const unitId = sp.get('unit')
  const lesson = lessonId ? data.lessons.find((l) => l.id === lessonId) : undefined
  const unit = unitId ? data.units.find((u) => u.id === unitId) : undefined
  const scope: TeachScope | null = lesson ? { kind: 'lesson', lesson } : unit ? { kind: 'unit', unit } : null
  if ((lessonId || unitId) && !scope) return <p className="muted">That topic isn’t in this course any more.</p>
  return scope ? <Session key={scopeId(scope)} data={data} scope={scope} /> : <Topics data={data} />
}

// ---------- the list of topics ----------

function Score({ tries }: { tries: TeachTry[] }) {
  const best = bestOf(tries)
  if (best == null) return <span className="tb-chip none">Not tried</span>
  return (
    <span className={`tb-chip ${scoreTone(best)}`} title={`Best of ${tries.length} tr${tries.length === 1 ? 'y' : 'ies'}`}>
      Best {best}%
    </span>
  )
}

function Topics({ data }: { data: CourseData }) {
  const { course, units, lessons } = data
  const me = nameOf(useSettings())
  const next = useMemo(() => nextToTeach(units.flatMap((u) => lessons.filter((l) => l.unitId === u.id))), [units, lessons])
  const taught = lessons.filter((l) => readTries(l.teachBack).length).length
  if (!lessons.length) return <p className="muted">Make the course outline first, then come back to teach it.</p>
  return (
    <div className="stack tb">
      <section className="card tb-intro">
        <div className="tb-intro-text">
          <h2>Teach it back</h2>
          <p className="muted">
            Explain a topic to {me} as if you were teaching it, out loud or typed. She’ll mark it and show you exactly what you’re missing. It’s the
            fastest way to find your gaps before an exam.
          </p>
          <p className="small tb-count">
            {taught} of {lessons.length} lesson{lessons.length === 1 ? '' : 's'} taught back
          </p>
        </div>
        {next && (
          <Link className="btn tb-next" to={teachHref(course.id, { kind: 'lesson', id: next.id })} data-sfx="page">
            <TeachIcon size={18} />
            <span className="tb-next-t">
              <small>{readTries(next.teachBack).length ? 'Your weakest' : 'Start with'}</small>
              <span>{next.title}</span>
            </span>
            <span aria-hidden>›</span>
          </Link>
        )}
      </section>
      {units.map((u, i) => {
        const ls = lessons.filter((l) => l.unitId === u.id)
        return (
          <section key={u.id} className="card tb-unit">
            <Link className="tb-row tb-row-unit" to={teachHref(course.id, { kind: 'unit', id: u.id })} data-sfx="page">
              <span className="tb-row-t">
                <small>Unit {i + 1} · the whole unit</small>
                <span>{u.title}</span>
              </span>
              <Score tries={readTries(u.teachBack)} />
              <span className="tb-go" aria-hidden>
                ›
              </span>
            </Link>
            <ul className="tb-lessons">
              {ls.map((l) => (
                <li key={l.id}>
                  <Link className="tb-row" to={teachHref(course.id, { kind: 'lesson', id: l.id })} data-sfx="page">
                    <span className="tb-row-t">
                      <span>{l.title}</span>
                    </span>
                    <Score tries={readTries(l.teachBack)} />
                    <span className="tb-go" aria-hidden>
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

// ---------- one session ----------

const Mic = ({ on }: { on?: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <rect x="9" y="3" width="6" height="11" rx="3" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
)

function Session({ data, scope }: { data: CourseData; scope: TeachScope }) {
  const { course, materials, lessons, units } = data
  const settings = useSettings()
  const me = nameOf(settings)
  const title = scopeTitle(scope)
  const tries = triesOf(scope)
  const points = useMemo(() => coverPoints(scope, lessons), [scope, lessons])
  const [text, setText] = useState('')
  const [hints, setHints] = useState(false)
  const [grade, setGrade] = useState<TeachGrade | null>(null)
  const [added, setAdded] = useState<number | null>(null)
  const job = useJob()
  const mic = useMic((t) => setText((v) => (v.trim() ? `${v.trimEnd()} ${t}` : t)))
  const top = useRef<HTMLDivElement>(null)

  // She asks for it when you arrive (once).
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void say(askLine(title), { mood: 'tease' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const learnTo = scope.kind === 'lesson' ? lessonHref(course.id, scope.lesson.id) : unitHref(course.id, scope.unit.id)
  const notesTo = scope.kind === 'lesson' ? `${lessonHref(course.id, scope.lesson.id)}?view=notes` : null
  const unitNo = scope.kind === 'unit' ? units.indexOf(scope.unit) + 1 : null
  const where = scope.kind === 'lesson' ? (units.find((u) => u.id === scope.lesson.unitId)?.title ?? '') : `Unit ${unitNo}`

  const submit = () => {
    if (words(text) < MIN_WORDS || job.busy) return
    if (mic.listening) mic.toggle()
    stopSpeaking()
    setMood('thinking')
    sfx.send()
    void job.run(`${me} is marking your explanation`, async (opts) => {
      const g = await gradeTeachBack(course, materials, scope, lessons, text, opts)
      if (opts.signal.aborted) return
      const at = Date.now()
      setGrade(g)
      setAdded(null)
      await saveTry(scope, { at, score: g.score, gaps: g.gaps.map((x) => x.point || x.fix) }, course.id)
      rewardEvent('teach', { id: `${scopeId(scope)}:${at}`, score: g.score / 100, title, voice: 'caller' })
      if (g.score >= 65) sfx.success()
      else sfx.soft()
      void say(g.verdict || bandLabel(g.score), { mood: moodFor(g.score) })
      top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const again = () => {
    setGrade(null)
    setHints(false)
    sfx.page()
    void say(fill(getSettings().persona === 'plain' ? 'Try it again, and fill in the gaps this time.' : 'Again, {you}. Fill in those gaps for me.'), { mood: 'tease' })
    window.setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const prev = tries.length > 1 ? tries[tries.length - 2] : null
  return (
    <div className="stack tb" ref={top}>
      <div className="tb-head">
        <Link className="btn ghost small" to={`/c/${course.id}/teach`} data-sfx="page">
          ‹ All topics
        </Link>
        <p className="eyebrow">Teach it back · {scope.kind === 'unit' ? 'whole unit' : 'lesson'}</p>
        <h2 className="tb-title">{title}</h2>
        {where && <p className="muted small tb-where">{where}</p>}
      </div>

      {!grade ? (
        <section className="card stack tb-write">
          <p className="tb-ask">
            Explain it to {me} as if you were teaching it: what it is, how it works, an example. Talk or type, in your own words.
          </p>
          <div className="tb-hints">
            {!hints ? (
              <button type="button" className="ghost small" onClick={() => setHints(true)} aria-expanded={false}>
                Need a hint?
              </button>
            ) : (
              <div className="tb-hint-box">
                <p className="small muted">A full explanation covers:</p>
                <ul>
                  {points.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {mic.listening && (
            <p className="small listening">
              <span className="rec-dot" /> Listening… {mic.partial && <em>{mic.partial}</em>}
            </p>
          )}
          <textarea
            className="tb-text"
            rows={7}
            value={text}
            disabled={job.busy}
            placeholder={mic.listening ? 'Speak, and your words appear here…' : `So, “${title}” is about…`}
            aria-label="Your explanation"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <div className="tb-tools">
            {mic.available && (
              <button
                type="button"
                className={`secondary tb-mic ${mic.listening ? 'on' : ''}`}
                aria-pressed={mic.listening}
                onClick={mic.toggle}
                disabled={job.busy}
                title={mic.listening ? 'Stop listening' : 'Say it out loud instead of typing'}
              >
                <Mic on={mic.listening} />
                {mic.listening ? 'Stop' : 'Talk it'}
              </button>
            )}
            <span className="muted small tb-words">
              {words(text) < MIN_WORDS ? `${MIN_WORDS - words(text)} more word${MIN_WORDS - words(text) === 1 ? '' : 's'} to go` : `${words(text)} words`}
            </span>
            <span className="grow" />
            {job.busy ? (
              <button type="button" className="secondary" onClick={job.stop}>
                <span className="tb-spin" aria-hidden /> Marking… (stop)
              </button>
            ) : (
              <button type="button" onClick={submit} disabled={words(text) < MIN_WORDS}>
                Mark my explanation
              </button>
            )}
          </div>
          {job.error && (
            <p className="error small" role="alert">
              {job.error}
            </p>
          )}
          {tries.length > 0 && <History tries={tries} />}
        </section>
      ) : (
        <>
          <section className={`card tb-result tone-${scoreTone(grade.score)}`}>
            <div className="tb-score" style={{ ['--p' as string]: `${grade.score}` }} aria-label={`Score ${grade.score} out of 100`}>
              <span className="tb-score-n">{grade.score}</span>
              <span className="tb-score-of">/100</span>
            </div>
            <div className="tb-verdict">
              <p className="tb-band">
                {bandLabel(grade.score)}
                {prev && grade.score !== prev.score && (
                  <span className={`tb-delta ${grade.score > prev.score ? 'up' : 'down'}`}>
                    {grade.score > prev.score ? '▲' : '▼'} {Math.abs(grade.score - prev.score)} since last time
                  </span>
                )}
              </p>
              {grade.verdict && <p className="tb-said">“{grade.verdict}”</p>}
            </div>
          </section>

          {grade.right.length > 0 && (
            <section className="card tb-right">
              <h3>What you got right</h3>
              <ul>
                {grade.right.map((r, i) => (
                  <li key={i}>
                    <span className="tb-tick" aria-hidden>
                      ✓
                    </span>
                    {r}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {grade.gaps.length > 0 && (
            <section className="stack tight tb-gaps">
              <h3 className="sub">What’s missing or wrong</h3>
              {grade.gaps.map((g, i) => (
                <article key={i} className="card tb-gap" style={{ animationDelay: `${0.06 * i}s` }}>
                  <p className="tb-gap-point">
                    <span className="tb-x" aria-hidden>
                      ✗
                    </span>
                    {g.point}
                  </p>
                  {g.fix && (
                    <p className="tb-gap-fix">
                      <span className="tb-gap-k">The idea:</span> {g.fix}
                    </p>
                  )}
                  <div className="row wrap tb-gap-acts">
                    <Link className="btn secondary small" to={learnTo} data-sfx="page">
                      Learn this ›
                    </Link>
                    {notesTo && (
                      <Link className="btn ghost small" to={notesTo} data-sfx="page">
                        Read the notes
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </section>
          )}

          {grade.followUp && (
            <section className="card tb-follow">
              <p className="eyebrow">{me} asks</p>
              <p className="tb-follow-q">{grade.followUp}</p>
              <p className="muted small">Answer it in your next try.</p>
            </section>
          )}

          <div className="row wrap tb-acts">
            <button onClick={again} data-sfx-off>
              ↺ Try again
            </button>
            {grade.gaps.length > 0 &&
              (added == null ? (
                <button
                  className="secondary"
                  onClick={() =>
                    void addGapsToReview(grade, scope, course.id).then((n) => {
                      setAdded(n)
                      sfx.sparkle()
                    })
                  }
                  title="Each gap comes back as a short question in your spaced reviews"
                >
                  + Add the gaps to my reviews
                </button>
              ) : (
                <Link className="btn ghost" to={`/c/${course.id}/review`} data-sfx="page">
                  Added {added} to your reviews ✓
                </Link>
              ))}
            <Link className="btn ghost" to={`/c/${course.id}/teach`} data-sfx="page">
              Another topic
            </Link>
          </div>
          <History tries={tries} />
        </>
      )}
    </div>
  )
}

/** Your last few tries on this topic, oldest first. */
function History({ tries }: { tries: TeachTry[] }) {
  if (!tries.length) return null
  return (
    <div className="tb-history" aria-label="Your tries">
      <span className="small muted">Your tries:</span>
      {tries.map((t) => (
        <span key={t.at} className={`tb-chip ${scoreTone(t.score)}`} title={new Date(t.at).toLocaleString()}>
          {t.score}%
        </span>
      ))}
    </div>
  )
}
