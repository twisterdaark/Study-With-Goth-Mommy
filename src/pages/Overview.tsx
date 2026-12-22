import { type CSSProperties, type Ref, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { JobStatus, useJob } from '../components/Job'
import { courseTopic, generateLesson, generateOutline, toQuestion } from '../lib/ai'
import { type Attempt, db, deleteCourse, type Lesson, touchCourse, uid, type Unit } from '../lib/db'
import { lastOpen, lessonProgress, lessonState, type LessonState, nextToStudy, resumeMode, tally } from '../lib/progress'
import { FULL_MINUTES, lessonHref, lessonMinutes, QUICK, unitHref, unitMinutes } from '../lib/summary'
import { type LessonMode, saveSettings, useSettings } from '../lib/settings'
import { ModeSwitch } from '../components/ModeSwitch'
import type { Outline } from '../lib/schemas'
import { useCourse, type CourseData } from './CourseLayout'
import { SolveEntry } from './Solve'
import { CourseLang } from '../components/LangPick'
import { ExamAsk } from '../components/ExamAsk'
import { ConfirmButton } from '../components/Confirm'
import { UnfinishedList } from '../components/Unfinished'
import { QuizMeButton } from '../components/QuizLinks'
import { TeachBackLink } from '../components/TeachBackLink'
import { CourseDue } from '../components/DueReviews'
import { attemptStatus, latestUnfinished, unfinishedAttempts, useNow } from '../lib/resume'
import './overview.css'

/** Replaces a course's units and lessons with a new outline. Shared with the home page, which builds new courses. */
export async function saveOutline(courseId: string, outline: Outline) {
  await db.transaction('rw', [db.units, db.lessons, db.questions, db.courses], async () => {
    await db.units.where({ courseId }).delete()
    await db.lessons.where({ courseId }).delete()
    // Old questions stay in the bank but lose their (now gone) unit/lesson links.
    await db.questions.where({ courseId }).modify({ unitId: null, lessonId: null })
    for (const [ui, u] of outline.units.entries()) {
      const unitId = uid()
      await db.units.add({ id: unitId, courseId, order: ui, title: u.title, summary: u.summary, objectives: u.objectives })
      await db.lessons.bulkAdd(
        u.lessons.map((l, li) => ({
          id: uid(),
          courseId,
          unitId,
          order: li,
          title: l.title,
          summary: l.summary,
          content: '',
          keyTerms: [],
          generatedAt: null,
          completedAt: null,
        })),
      )
    }
    await db.courses.update(courseId, { overview: outline.overview, updatedAt: Date.now() })
  })
}

/** Writes one lesson and stores its check questions. Shared with the lesson page. */
export async function writeLesson(data: CourseData, unit: Unit, lesson: Lesson, opts: Parameters<typeof generateLesson>[6]) {
  const inUnit = data.lessons.filter((l) => l.unitId === unit.id)
  const res = await generateLesson(data.course, data.units, unit, lesson, inUnit, data.materials, opts)
  await db.lessons.update(lesson.id, { content: res.content, keyTerms: res.keyTerms, generatedAt: Date.now() })
  await db.questions.where({ lessonId: lesson.id, source: 'lesson' }).delete()
  const qs = res.checkQuestions
    .map((g) => toQuestion({ ...g, lessonTitle: lesson.title }, data.course.id, data.lessons, unit.id, 'lesson'))
    .filter((q) => q !== null)
    .map((q, i) => ({ ...q, createdAt: q.createdAt + i }))
  await db.questions.bulkAdd(qs)
  await touchCourse(data.course.id)
}

type Filter = 'all' | LessonState

const FILTERS: { id: Filter; label: string; none: string }[] = [
  { id: 'all', label: 'All', none: '' },
  { id: 'wip', label: 'In progress', none: 'Nothing in progress right now. Open a lesson and it waits for you here.' },
  { id: 'new', label: 'Not started', none: 'Every lesson has been started. Look at you.' },
  { id: 'done', label: 'Done', none: 'No lessons done yet. Finish one, or tick it off when you know it.' },
]

const STATE_TEXT: Record<LessonState, string> = { done: 'Done', wip: 'In progress', new: 'Not started' }

/** Done and in-progress shares of a list of lessons, for the slim bars. */
function Meter({ lessons, className = '' }: { lessons: Lesson[]; className?: string }) {
  const t = tally(lessons)
  const w = (n: number) => `${t.total ? (n / t.total) * 100 : 0}%`
  return (
    <div className={`ov-meter ${className}`} aria-hidden>
      <span className="m-done" style={{ width: w(t.done) }} />
      <span className="m-wip" style={{ width: w(t.wip) }} />
    </div>
  )
}

const BoltIcon = () => (
  <svg viewBox="0 0 20 20" width="12" height="12" aria-hidden>
    <path d="M11.5 1.8 4.6 11h4.6l-1 7.2L15.4 9h-4.6z" fill="currentColor" />
  </svg>
)

/** "45 min", "2 h", "9.5 h". */
const duration = (min: number) => (min < 60 ? `${Math.round(min)} min` : `${Math.round(min / 30) / 2} h`)

/** Full lessons or summaries: what Start and Continue open, with what the whole course takes each way. */
function StudyMode({ data }: { data: CourseData }) {
  const s = useSettings()
  const { lessons, units } = data
  const left = lessons.filter((l) => !l.completedAt)
  if (!lessons.length) return null
  const fullTotal = left.reduce((n, l) => n + lessonMinutes(l, 'full'), 0)
  const quickTotal = left.filter((l) => !l.quickDoneAt).reduce((n, l) => n + lessonMinutes(l, 'summary'), 0)
  const unitTotal = units.reduce((n, u) => n + unitMinutes(u), 0)
  return (
    <section className="ov-mode" aria-label="How you study">
      <div className="ov-mode-row">
        <span className="ov-mode-k">Study by</span>
        <ModeSwitch
          mode={s.lessonMode}
          onMode={(m) => saveSettings({ lessonMode: m })}
          full={FULL_MINUTES}
          quick={QUICK.minutes}
          labels={{ full: 'Full lessons', summary: 'Summaries' }}
          each
          label="What Start and Continue open"
          className="ov-mode-switch"
        />
      </div>
      <p className="ov-mode-note muted small">
        {left.length === lessons.length ? `All ${lessons.length} lessons` : `The ${left.length} lessons left`}: about {duration(fullTotal)} in full,{' '}
        {duration(quickTotal)} as summaries, or {duration(unitTotal)} with the {units.length} unit summar{units.length === 1 ? 'y' : 'ies'}.
      </p>
    </section>
  )
}

const Tick = () => (
  <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden>
    <path d="M4.5 10.4l3.6 3.6 7.4-8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** The banner at the top: the lesson you were in (and how far), else where to start, else a well done. */
function Resume({ data, here, mode }: { data: CourseData; here: Lesson | null; mode: LessonMode }) {
  const { course, units, lessons } = data
  const ordered = units.flatMap((u) => lessons.filter((l) => l.unitId === u.id))
  if (!ordered.length) return null
  const t = tally(ordered)
  // Studying by summaries, Start goes to the next lesson whose summary you haven't been through.
  const target = here ?? nextToStudy(ordered, mode)

  if (!target && t.done < t.total)
    return (
      <section className="ovr is-done" aria-label="Course progress">
        <span className="ovr-mark done" aria-hidden>
          <Tick />
        </span>
        <div className="ovr-text">
          <span className="ovr-k">Summaries complete</span>
          <h3 className="ovr-title">Every lesson summed up</h3>
          <span className="ovr-meta">
            {t.done} of {t.total} full lessons done. Take the full lesson wherever you want more, or test yourself.
          </span>
        </div>
        <div className="ovr-actions">
          <Link className="btn ovr-go" to={`/c/${course.id}/practice`} data-sfx="page">
            Practise <span aria-hidden>▶</span>
          </Link>
          <Link className="btn secondary ovr-go" to={`/c/${course.id}/exams`} data-sfx="page">
            Take an exam
          </Link>
        </div>
      </section>
    )

  if (!target)
    return (
      <section className="ovr is-done" aria-label="Course progress">
        <span className="ovr-mark done" aria-hidden>
          <Tick />
        </span>
        <div className="ovr-text">
          <span className="ovr-k">Course complete</span>
          <h3 className="ovr-title">All {t.total} lessons done</h3>
          <span className="ovr-meta">Beautifully done. Keep it fresh with a round of practice or a mock exam.</span>
        </div>
        <div className="ovr-actions">
          <Link className="btn ovr-go" to={`/c/${course.id}/practice`} data-sfx="page">
            Practise <span aria-hidden>▶</span>
          </Link>
          <Link className="btn secondary ovr-go" to={`/c/${course.id}/exams`} data-sfx="page">
            Take an exam
          </Link>
        </div>
      </section>
    )

  const ui = units.findIndex((u) => u.id === target.unitId)
  const m = resumeMode(target, mode)
  const quick = m === 'summary'
  const full = lessonProgress(target)
  const qParts = target.quick?.parts.length ?? 0
  const pr =
    quick && target.quickAt
      ? { part: Math.min(target.quickAt.part + 1, qParts), parts: qParts, frac: Math.min(0.97, (target.quickAt.part + 0.5) / (qParts || 1)), label: `Summary: part ${Math.min(target.quickAt.part + 1, qParts)} of ${qParts}` }
      : full
  // Started in the mode it opens in: a summary you're partway through, or a full lesson you opened (not just its summary).
  const started = quick ? !!target.quickAt : !!target.boardAt || (full.state === 'wip' && !target.quickAt && !target.quickDoneAt)
  const fresh = !t.done && !t.wip
  const inUnit = lessons.filter((l) => l.unitId === target.unitId)
  return (
    <section className={`ovr ${started ? 'is-wip' : 'is-new'}`} aria-label={started ? 'Continue where you left off' : 'Where to start'}>
      {started ? (
        <span className="ovr-mark ring" style={{ '--f': pr.frac } as CSSProperties} aria-hidden>
          <span>{pr.parts ? `${pr.part}/${pr.parts}` : '…'}</span>
        </span>
      ) : (
        <span className="ovr-mark" aria-hidden>
          ✦
        </span>
      )}
      <div className="ovr-text">
        <span className="ovr-k">
          {started ? 'Continue where you left off' : fresh ? 'Start here' : 'Up next'}
          {quick && <span className="ovr-mode"> · {lessonMinutes(target, 'summary')}-min summary</span>}
        </span>
        <h3 className="ovr-title">
          {fresh && <span className="ovr-pre">Start with </span>}
          {target.title}
        </h3>
        <span className="ovr-meta">
          {ui >= 0 && `Unit ${ui + 1} · ${units[ui].title}`}
          {!started && ` · lesson ${inUnit.findIndex((l) => l.id === target.id) + 1} of ${inUnit.length}`}
        </span>
        {started ? (
          <span className="ovr-prog">
            <span className="ovr-label">{pr.label}</span>
            <span className="ovr-bar" aria-hidden>
              <span style={{ width: `${Math.round(Math.max(0, Math.min(1, pr.frac)) * 100)}%` }} />
            </span>
          </span>
        ) : (
          !fresh && (
            <span className="ovr-prog">
              <span className="ovr-label done">
                {t.done} of {t.total} done
              </span>
              <Meter lessons={ordered} className="ovr-bar" />
            </span>
          )
        )}
      </div>
      <Link className="btn ovr-go" to={lessonHref(course.id, target.id, m)} data-sfx="page">
        {started ? 'Continue' : 'Start'} <span aria-hidden>▶</span>
      </Link>
    </section>
  )
}

/** The banner when the last thing you were in is a practice set or an exam you left before the end. */
function AttemptBanner({ courseId, attempt: a }: { courseId: string; attempt: Attempt }) {
  const st = attemptStatus(a, useNow())
  return (
    <section className="ovr is-wip is-attempt" aria-label="Continue where you left off">
      <span className="ovr-mark ring" style={{ '--f': st.frac } as CSSProperties} aria-hidden>
        <span>
          {st.answered}/{st.total}
        </span>
      </span>
      <div className="ovr-text">
        <span className="ovr-k">Continue where you left off</span>
        <h3 className="ovr-title">{a.title}</h3>
        <span className="ovr-meta">
          {a.mode === 'exam' ? 'Exam' : 'Quiz'} · {st.when}
        </span>
        <span className="ovr-prog">
          <span className="ovr-label">
            {st.answered} of {st.total} answered
          </span>
          <span className="ovr-bar" aria-hidden>
            <span style={{ width: `${Math.round(Math.max(0, Math.min(1, st.frac)) * 100)}%` }} />
          </span>
        </span>
      </div>
      <Link className="btn ovr-go" to={`/c/${courseId}/attempt/${a.id}`} data-sfx="page">
        {st.expired ? 'Hand it in' : 'Resume'} <span aria-hidden>▶</span>
      </Link>
    </section>
  )
}

/** One lesson in a unit: its state at a glance (tick, ring or empty circle), how far you got and where you were. */
function LessonRow({
  lesson: l,
  n,
  here,
  data,
  mode,
  rowRef,
}: {
  lesson: Lesson
  n: number
  here: boolean
  data: CourseData
  mode: LessonMode
  rowRef?: Ref<HTMLLIElement>
}) {
  const courseId = data.course.id
  const pr = lessonProgress(l)
  // The other way through this lesson, beside the title (which opens it the way you study).
  const other: LessonMode = mode === 'summary' ? 'full' : 'summary'
  const done = pr.state === 'done'
  return (
    <li ref={rowRef} className={`ov-l is-${pr.state} ${here ? 'is-here' : ''}`} data-state={pr.state}>
      <button
        className="ov-mark"
        style={{ '--f': pr.frac } as CSSProperties}
        onClick={() => db.lessons.update(l.id, { completedAt: done ? null : Date.now() })}
        aria-pressed={done}
        aria-label={done ? `${l.title}: done. Mark as not done` : `Mark ${l.title} as done`}
        title={done ? 'Done. Click to mark it not done' : 'Mark as done'}
        data-sfx="toggle"
      >
        {done ? <Tick /> : <span className="ov-n">{n}</span>}
        {!done && (
          <span className="ov-tick">
            <Tick />
          </span>
        )}
      </button>
      <div className="ov-body">
        {here && <span className="ov-here">You were here</span>}
        <Link className="lesson-link" to={`/c/${courseId}/lesson/${l.id}`} data-sfx="page">
          {l.title}
        </Link>
        <span className="ov-sr">{STATE_TEXT[pr.state]}</span>
        {l.summary && <div className="muted small ov-lsum">{l.summary}</div>}
        <Link className={`ov-alt is-${other}`} to={lessonHref(courseId, l.id, other)} data-sfx="page" title={other === 'summary' ? 'Just the key ideas' : 'Every part, example and check'}>
          {other === 'summary' ? (
            <>
              <BoltIcon /> {lessonMinutes(l, 'summary')}-min summary
              {l.quickDoneAt && <span className="ov-alt-done" aria-label="(done)">✓</span>}
            </>
          ) : (
            <>Full lesson · ~{lessonMinutes(l, 'full')} min</>
          )}
        </Link>
        {pr.state === 'wip' && (
          <div className="ov-lbar" aria-hidden>
            <span style={{ width: `${Math.round(Math.max(0, Math.min(1, pr.frac)) * 100)}%` }} />
          </div>
        )}
      </div>
      <div className="ov-lside">
        {pr.state === 'wip' && <span className="ov-badge">{pr.label}</span>}
        <QuizMeButton data={data} scope={{ kind: 'lesson', lesson: l }} compact />
      </div>
    </li>
  )
}

export function Overview() {
  const data = useCourse()
  const { lessonMode } = useSettings()
  const { course, materials, units, lessons } = data
  const job = useJob()
  const nav = useNavigate()
  const [hint, setHint] = useState('')
  const [name, setName] = useState(course.name)
  const [filter, setFilter] = useState<Filter>('all')
  const here = lastOpen(lessons, course.id)
  const hereRow = useRef<HTMLLIElement>(null)
  // The last thing you were in: a lesson, or a quiz you left before the end (that one goes in the banner).
  const latest = latestUnfinished(lessons, data.attempts, course.id)
  const featured = latest?.kind === 'attempt' ? latest.attempt : null
  const openAttempts = unfinishedAttempts(data.attempts, { courseId: course.id }).filter((a) => a.id !== featured?.id)

  // Coming back to the course: if the lesson you were in is below the fold, bring it up into view.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const el = hereRow.current
      // On a narrow screen the Continue card at the top already takes you there; scrolling would hide it. And when
      // the banner offers a quiz, the banner is where you're going.
      if (!el || window.innerWidth < 900 || featured) return
      const r = el.getBoundingClientRect()
      const dock = parseFloat(getComputedStyle(el).getPropertyValue('--dock-h')) || 0
      const bottom = window.innerHeight - dock - 20
      if (r.bottom <= bottom) return
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollBy({ top: Math.min(r.bottom - bottom, r.top - 90), behavior: calm ? 'auto' : 'smooth' })
    }, 450)
    return () => window.clearTimeout(t)
    // Once, when you arrive (what the banner offered then).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const build = () =>
    job.run(materials.length ? 'Building units and lessons from your materials' : 'Building units and lessons from the topic', async (opts) => {
      const outline = await generateOutline(materials, hint, opts, course)
      await saveOutline(course.id, outline)
    })

  const writeAll = () =>
    job.run('Writing every lesson', async (opts) => {
      for (const u of units) {
        for (const l of lessons.filter((x) => x.unitId === u.id && !x.generatedAt)) {
          if (opts.signal.aborted) return
          await writeLesson(data, u, l, opts)
        }
      }
    })

  const pending = lessons.filter((l) => !l.generatedAt).length
  const inCourse = units.flatMap((u) => lessons.filter((l) => l.unitId === u.id))
  const t = tally(inCourse)
  const counts: Record<Filter, number> = { all: t.total, wip: t.wip, new: t.new, done: t.done }
  const shown = units
    .map((u, i) => {
      const all = lessons.filter((l) => l.unitId === u.id)
      return { u, i, all, rows: all.map((l, j) => ({ l, n: j + 1 })).filter(({ l }) => filter === 'all' || lessonState(l) === filter) }
    })
    .filter((x) => filter === 'all' || x.rows.length)

  return (
    <div className="stack overview">
      <JobStatus job={job} />
      {featured ? <AttemptBanner courseId={course.id} attempt={featured} /> : units.length > 0 && <Resume data={data} here={here} mode={lessonMode} />}
      {units.length > 0 && <ExamAsk course={course} />}
      <CourseDue data={data} courseId={course.id} />
      {units.length > 0 && <StudyMode data={data} />}
      <CourseLang course={course} made={lessons.some((l) => l.board || l.generatedAt)} />
      <SolveEntry courseId={course.id} count={course.solved?.length} />
      <UnfinishedList
        courseId={course.id}
        attempts={openAttempts}
        title={featured ? 'Also unfinished' : 'Unfinished quizzes and exams'}
      />
      {course.overview && <p className="lead">{course.overview}</p>}

      {units.length === 0 ? (
        <section className="card stack">
          <h2>Build the course</h2>
          {materials.length === 0 ? (
            <div className="stack">
              <p className="muted">
                Give me your lecture slides, readings and notes, or I can build it from the topic alone (“{courseTopic(course)}”)
                with standard university material.
              </p>
              <textarea
                rows={2}
                placeholder="Optional: anything I should know? e.g. 'Exam on Friday', 'Start from the very basics'"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
              <div className="row wrap">
                <button onClick={build} disabled={job.busy}>
                  Build from the topic
                </button>
                <Link className="btn secondary" to={`/c/${course.id}/materials`}>
                  Add your materials <span aria-hidden>›</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              <p className="muted">
                I'll read your {materials.filter((m) => m.included).length} ticked materials and split them into units and
                bite-sized lessons.
              </p>
              <textarea
                rows={2}
                placeholder="Optional: anything I should know? e.g. 'Midterm covers weeks 1-6', 'Follow the syllabus order'"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
              <button onClick={build} disabled={job.busy}>
                Build units and lessons
              </button>
            </>
          )}
        </section>
      ) : (
        <>
          {materials.length === 0 && (
            <p className="notice small">
              Built from the topic alone. Add your own slides or notes in{' '}
              <Link to={`/c/${course.id}/materials`}>Materials</Link> and rebuild the outline to follow your course exactly.
            </p>
          )}
          <div className="ov-track">
            <div className="ov-sumrow">
              <p className="ov-sum" aria-label="Your lessons">
                <span className="s-done">
                  <i aria-hidden /> {t.done} done
                </span>
                <span className="s-wip">
                  <i aria-hidden /> {t.wip} in progress
                </span>
                <span className="s-new">
                  <i aria-hidden /> {t.new} not started
                </span>
                {t.summarised > 0 && (
                  <span className="s-skim">
                    <BoltIcon /> {t.summarised} summed up
                  </span>
                )}
              </p>
              {pending > 0 && (
                <button className="secondary small ov-write" onClick={writeAll} disabled={job.busy}>
                  Write all {pending} remaining lessons
                </button>
              )}
            </div>
            <Meter lessons={inCourse} className="ov-course-meter" />
            <div className="ov-chips" role="group" aria-label="Show lessons">
              {FILTERS.map((f) => (
                <button key={f.id} className={`ov-chip c-${f.id} ${filter === f.id ? 'on' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} data-sfx="toggle">
                  {f.label} <span className="ov-count">{counts[f.id]}</span>
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 && <p className="ov-none muted">{FILTERS.find((f) => f.id === filter)?.none}</p>}
          {shown.map(({ u, i, all, rows }) => {
            const ut = tally(all)
            return (
              <section key={u.id} className={`card unit ov-unit ${ut.total && ut.done === ut.total ? 'is-done' : ''}`}>
                <div className="ov-uhead">
                  <h2>
                    <span className="muted">Unit {i + 1}.</span> {u.title}
                  </h2>
                  <span className="ov-ucount">
                    {ut.total && ut.done === ut.total ? (
                      <span className="u-done">All {ut.total} done</span>
                    ) : (
                      <>
                        <span className="u-done">
                          {ut.done} of {ut.total} done
                        </span>
                        {ut.wip > 0 && <span className="u-wip"> · {ut.wip} in progress</span>}
                      </>
                    )}
                  </span>
                </div>
                <Meter lessons={all} className="ov-unit-meter" />
                {all.length > 0 && (
                  <Link className={`ov-unit-sum ${u.recapDoneAt ? 'is-done' : ''}`} to={unitHref(course.id, u.id)} data-sfx="page">
                    <span className="ous-mark" aria-hidden>
                      {u.recapDoneAt ? <Tick /> : <BoltIcon />}
                    </span>
                    <span className="ous-text">
                      <span className="ous-t">Unit summary</span>
                      <small>
                        All {all.length} lesson{all.length === 1 ? '' : 's'} in ~{unitMinutes(u)} min
                        {u.recapDoneAt ? ' · done' : u.recapAt ? ' · in progress' : u.recap ? ' · ready' : ''}
                      </small>
                    </span>
                    <span className="ous-go" aria-hidden>
                      ▶
                    </span>
                  </Link>
                )}
                {filter === 'all' && (
                  <>
                    <p className="muted ov-usum">{u.summary}</p>
                    {u.objectives.length > 0 && (
                      <details>
                        <summary className="small">Objectives</summary>
                        <ul>
                          {u.objectives.map((o, j) => (
                            <li key={j}>{o}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </>
                )}
                <div className="ov-uquiz">
                  <QuizMeButton data={data} scope={{ kind: 'unit', unit: u }} />
                  <TeachBackLink courseId={course.id} scope={{ kind: 'unit', unit: u }} label="Teach it back" />
                </div>
                <ol className="lessons ov-lessons">
                  {rows.map(({ l, n }) => (
                    <LessonRow key={l.id} lesson={l} n={n} here={l.id === here?.id} data={data} mode={lessonMode} rowRef={l.id === here?.id ? hereRow : undefined} />
                  ))}
                </ol>
              </section>
            )
          })}
          <details className="card">
            <summary>Rebuild the outline</summary>
            <p className="muted small">
              Replaces all units and lessons (written lessons are lost). Your question bank and scores are kept.
            </p>
            <textarea rows={2} placeholder="What should change?" value={hint} onChange={(e) => setHint(e.target.value)} />
            <ConfirmButton className="secondary self-start" ask="Replace all units and lessons?" onConfirm={() => void build()} disabled={job.busy}>
              Rebuild
            </ConfirmButton>
          </details>
        </>
      )}

      <details className="card">
        <summary>Course settings</summary>
        <div className="row wrap ov-set" style={{ marginTop: '0.75rem' }}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Course name" />
          <button className="secondary" onClick={() => db.courses.update(course.id, { name: name.trim() || course.name })}>
            Rename
          </button>
          <ConfirmButton
            className="ghost danger"
            ask={`Delete "${course.name}" and everything in it?`}
            yes="Delete"
            onConfirm={async () => {
              await deleteCourse(course.id)
              nav('/')
            }}
          >
            Delete course
          </ConfirmButton>
        </div>
      </details>
    </div>
  )
}
