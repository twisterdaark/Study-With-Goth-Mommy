import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { BackPill, BoardLesson } from '../components/board/BoardLesson'
import { boardFor } from '../lib/board'
import { nameOf, useSettings } from '../lib/settings'
import { usableBoard } from '../lib/rewards'
import { useMedia } from '../lib/motion'
import { JobStatus, useJob } from '../components/Job'
import { Markdown } from '../components/Markdown'
import { QuestionCard } from '../components/QuestionCard'
import { WrittenQuestion } from '../components/WrittenQuestion'
import { markOpened, resumeMode } from '../lib/progress'
import { lessonHref, lessonMinutes, lessonTrack, quickFor } from '../lib/summary'
import { ModeSwitch } from '../components/ModeSwitch'
import type { LessonMode } from '../lib/settings'
import { type AnswerRecord, db } from '../lib/db'
import { explainAloud } from '../lib/explain'
import { emptyAnswer, scoreChoice, isWritten } from '../lib/grading'
import { sfx } from '../lib/sfx'
import { say, stopSpeaking, useCompanion } from '../lib/voice'
import type { Job } from '../components/Job'
import type { CourseData } from './CourseLayout'
import type { Lesson, Unit } from '../lib/db'
import { useCourse } from './CourseLayout'
import { writeLesson } from './Overview'
import { ConfirmButton } from '../components/Confirm'
import { BackToQuiz, QuizMeButton, useLessonBack } from '../components/QuizLinks'
import { TeachBackLink } from '../components/TeachBackLink'
import { formulaCount, looksMathy, useMakingSheet } from '../lib/formulas'
import './formulas.css'

export function LessonPage() {
  const data = useCourse()
  const { course, units, lessons } = data
  const { lessonId } = useParams()
  const settings = useSettings()
  // The board lesson owns the whole screen; the notes (?view=notes) are a normal page again, so Back returns to the board.
  // ?mode= says full lesson or summary; without it, the one you were partway through, else your default.
  const [params, setParams] = useSearchParams()
  const view: 'board' | 'notes' = params.get('view') === 'notes' ? 'notes' : 'board'
  // Back to the quiz you came from ("Learn this"), else to the course.
  const back = useLessonBack(data, lessonId)
  const lesson = lessons.find((l) => l.id === lessonId)
  const unit = lesson && units.find((u) => u.id === lesson.unitId)
  const asked = params.get('mode')
  const mode: LessonMode = asked === 'full' || asked === 'summary' ? asked : lesson ? resumeMode(lesson, settings.lessonMode) : settings.lessonMode
  const setView = (v: 'board' | 'notes') => setParams(v === 'notes' ? { view: 'notes', mode } : { mode })
  const setMode = (m: LessonMode) => setParams({ mode: m })
  const boardJob = useJob()
  const tried = useRef('')
  const me = nameOf(settings)

  // Keep the mode in the address, so the lesson doesn't switch under you when you finish its summary.
  useEffect(() => {
    if (lesson && asked !== mode) setParams((p) => ({ ...Object.fromEntries(p), mode }), { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.id, asked])

  const has = mode === 'summary' ? !!lesson?.quick : !!lesson?.board
  const makeIt = () => {
    if (!lesson || !unit) return
    tried.current = `${lesson.id}:${mode}`
    if (mode === 'summary') void boardJob.run(`${me} is summing up your lesson`, (opts) => quickFor(data, unit, lesson, opts))
    else void boardJob.run(`${me} is getting your lesson ready`, (opts) => boardFor(data, unit, lesson, opts))
  }
  // Opening a lesson marks it as in progress, so you can find it again from anywhere.
  useEffect(() => {
    if (lesson) markOpened(lesson)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.id])
  // The first time a lesson (or its summary) is opened, she prepares it for the board.
  useEffect(() => {
    if (!lesson || has || view !== 'board' || tried.current === `${lesson.id}:${mode}`) return
    makeIt()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.id, has, view, mode])

  if (!lesson || !unit) return <p>Lesson not found.</p>
  // Lessons in course order: by unit order, then lesson order.
  const ordered = units.flatMap((u) => lessons.filter((l) => l.unitId === u.id))
  const idx = ordered.findIndex((l) => l.id === lesson.id)
  const prev = ordered[idx - 1]
  const next = ordered[idx + 1]

  if (view === 'board') {
    const fullMin = lessonMinutes(lesson, 'full')
    const quickMin = lessonMinutes(lesson, 'summary')
    const modeSwitch = <ModeSwitch mode={mode} onMode={setMode} full={fullMin} quick={quickMin} />
    const track = lessonTrack(lesson, mode)
    const link = (l: Lesson | undefined) => l && { title: l.title, to: lessonHref(course.id, l.id, mode) }
    const nextUnit = next && units.find((u) => u.id === next.unitId)
    const prepareNext =
      next && nextUnit && !(mode === 'summary' ? next.quick : next.board)
        ? () => {
            const opts = { signal: new AbortController().signal, onProgress: () => {} }
            return mode === 'summary' ? quickFor(data, nextUnit, next, opts) : boardFor(data, nextUnit, next, opts)
          }
        : undefined
    return (
      <div className="lesson-player">
        {track ? (
          <BoardLesson
            key={`${lesson.id}:${mode}`}
            data={data}
            track={track}
            prev={link(prev)}
            next={link(next)}
            nextLabel={mode === 'summary' ? 'Next summary' : 'Next lesson'}
            modeSwitch={modeSwitch}
            prepareNext={prepareNext}
            onNotes={() => setView('notes')}
            onRedo={() => {
              void db.lessons.update(lesson.id, mode === 'summary' ? { quick: null, quickAt: null } : { board: null, boardAt: null }).then(makeIt)
            }}
            doneExtra={
              mode === 'summary' && (
                <>
                  <button className="secondary" onClick={() => setMode('full')} data-sfx="page">
                    Full lesson · ~{fullMin} min
                  </button>
                  {!lesson.completedAt && (
                    <button className="ghost" onClick={() => db.lessons.update(lesson.id, { completedAt: Date.now() })} title="Counts the whole lesson as done">
                      ✓ I know it, mark the lesson done
                    </button>
                  )}
                </>
              )
            }
          />
        ) : (
          <Preparing
            job={boardJob}
            title={lesson.title}
            what={mode === 'summary' ? 'summary' : 'lesson'}
            back={back}
            onRetry={makeIt}
            onNotes={() => setView('notes')}
            modeSwitch={modeSwitch}
          />
        )}
      </div>
    )
  }

  return (
    <div className="stack lesson">
      <div className="lesson-head">
        <p className="muted small crumbs">
          <Link className="btn ghost small crumb" to={`/c/${course.id}`}>
            ‹ All units
          </Link>{' '}
          <span className="crumb-unit">{unit.title}</span> <BackToQuiz data={data} lessonId={lesson.id} />
        </p>
        <h2 className="lesson-title">{lesson.title}</h2>
        <div className="view-switch" role="tablist">
          <button role="tab" aria-selected={false} onClick={() => setView('board')} data-sfx="page">
            Lesson
          </button>
          <button role="tab" aria-selected className="on" data-sfx="page">
            Notes
          </button>
        </div>
      </div>

      <div className="row wrap">
        <button className="back-to-board" onClick={() => setView('board')} data-sfx="page">
          <span aria-hidden>▶</span> Back to the {mode === 'summary' ? 'summary' : 'lesson'}
        </button>
        <QuizMeButton data={data} scope={{ kind: 'lesson', lesson }} />
        <TeachBackLink courseId={course.id} scope={{ kind: 'lesson', lesson }} />
      </div>
      <Notes data={data} unit={unit} lesson={lesson} />

      <nav className="row pager">
        {prev ? (
          <Link className="btn secondary pager-btn" to={`/c/${course.id}/lesson/${prev.id}`} data-sfx="page">
            <span aria-hidden>‹</span>
            <span>
              <small>Previous</small>
              {prev.title}
            </span>
          </Link>
        ) : (
          <span />
        )}
        <span className="grow" />
        {next && (
          <Link className="btn secondary pager-btn next" to={`/c/${course.id}/lesson/${next.id}`} data-sfx="page">
            <span>
              <small>Next lesson</small>
              {next.title}
            </span>
            <span aria-hidden>›</span>
          </Link>
        )}
      </nav>
    </div>
  )
}

/** While she writes the board script (a lesson, a lesson's summary or a unit's summary): a board with her chalk
 *  going, and how far she's got. */
export function Preparing({
  job,
  title,
  what,
  back,
  onRetry,
  onNotes,
  modeSwitch,
}: {
  job: Job
  title: string
  what: 'lesson' | 'summary' | 'unit' | 'solve'
  /** Where the back button goes: the quiz you came from, else the course. */
  back: { name: string; to: string }
  onRetry: () => void
  onNotes?: () => void
  modeSwitch?: ReactNode
}) {
  const s = useSettings()
  const wide = useMedia('(min-width: 900px)')
  const doing =
    what === 'lesson' ? `is preparing “${title}”` : what === 'unit' ? `is summing up the unit “${title}”` : what === 'solve' ? `is working out “${title}”` : `is summing up “${title}”`
  const how =
    what === 'lesson'
      ? 'Reading your materials and planning the parts, diagrams and examples…'
      : what === 'unit'
        ? 'Picking out the key ideas of every lesson in this unit…'
        : what === 'solve'
          ? 'Reading the problem and working it out line by line…'
          : 'Picking out the key ideas, about two minutes’ worth…'
  return (
    <div className={`lesson-stage prep ${wide ? 'wide' : 'narrow'} board-${usableBoard(s.boardStyle)} ${modeSwitch || what === 'unit' ? 'has-mode' : ''}`}>
      <header className="lp-top">
        <BackPill name={back.name} to={back.to} />
        {modeSwitch ? <div className="lp-mode">{modeSwitch}</div> : what === 'unit' && (
          <span className="lp-mode lp-kind" title={title}>
            <b>Unit summary</b>
            <span>{title}</span>
          </span>
        )}
      </header>
      <div className="lp-board">
        <div className="board">
          <div className="board-over center">
            {job.error ? (
              <>
                <p className="error">{job.error}</p>
                <div className="row wrap center-x">
                  <button onClick={onRetry}>Try again</button>
                  {onNotes && (
                    <button className="secondary" onClick={onNotes}>
                      Read the notes instead
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <svg className="chalk-scribble" viewBox="0 0 220 90" aria-hidden>
                  <path d="M10,60 C30,20 50,80 70,40 S110,20 120,55 S160,70 175,30 S205,40 210,55" pathLength={1} />
                  <path d="M30,78 L190,78" pathLength={1} />
                </svg>
                <p className="prep-title">
                  {nameOf(s)} {doing}
                </p>
                <p className="muted small">{job.chars ? `Writing the board… ${job.chars.toLocaleString()} characters so far` : how}</p>
                {job.busy && (
                  <button className="ghost small" onClick={job.stop}>
                    Stop
                  </button>
                )}
                {!job.busy && (
                  <button onClick={onRetry} className="small">
                    {what === 'lesson' ? 'Make this lesson' : what === 'solve' ? 'Solve it' : 'Make the summary'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The lesson written out, to read at your own pace. */
function Notes({ data, unit, lesson }: { data: CourseData; unit: Unit; lesson: Lesson }) {
  const { questions } = data
  const job = useJob()
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({})
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const checks = questions.filter((q) => q.lessonId === lesson.id && q.source === 'lesson')
  const write = () => job.run(lesson.generatedAt ? 'Rewriting the notes' : 'Writing the notes', (opts) => writeLesson(data, unit, lesson, opts))

  return (
    <div className="stack">
      <JobStatus job={job} />
      {!lesson.content ? (
        <section className="card stack">
          <p className="muted">{lesson.summary}</p>
          <button className="self-start" onClick={write} disabled={job.busy}>
            Write the notes for this lesson
          </button>
        </section>
      ) : (
        <>
          <ReadAloud text={`${lesson.title}.\n\n${lesson.content}`} />
          <FormulaSheetLink data={data} unit={unit} lesson={lesson} />
          <article className="card prose">
            <Markdown>{lesson.content}</Markdown>
          </article>

          {lesson.keyTerms.length > 0 && (
            <section className="card">
              <h3>Key terms</h3>
              <dl className="terms">
                {lesson.keyTerms.map((t, i) => (
                  <div key={i}>
                    <dt>{t.term}</dt>
                    <dd>
                      <Markdown inline>{t.definition}</Markdown>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {checks.length > 0 && (
            <section className="stack">
              <h3>Check yourself</h3>
              {checks.map((q, i) => {
                const a = answers[q.id] ?? emptyAnswer(q.id)
                const done = checked[q.id]
                if (isWritten(q))
                  return (
                    <WrittenQuestion
                      key={q.id}
                      question={q}
                      number={i + 1}
                      answer={a}
                      onAnswer={(x) => setAnswers((all) => ({ ...all, [q.id]: x }))}
                      shown={!!done}
                      onShow={() => {
                        setChecked((all) => ({ ...all, [q.id]: true }))
                        sfx.page()
                      }}
                    />
                  )
                return (
                  <div key={q.id} className="stack">
                    <QuestionCard
                      question={q}
                      number={i + 1}
                      answer={done ? { ...a, score: scoreChoice(q, a.selected) } : a}
                      onChange={(x) => setAnswers((all) => ({ ...all, [q.id]: x }))}
                      revealed={!!done}
                    />
                    {!done && (
                      <button
                        className="secondary self-start"
                        data-sfx-off
                        onClick={() => {
                          setChecked({ ...checked, [q.id]: true })
                          const ok = scoreChoice(q, a.selected) >= 0.999
                          if (ok) sfx.right()
                          else sfx.wrong()
                          explainAloud(q, ok)
                        }}
                      >
                        Check
                      </button>
                    )}
                  </div>
                )
              })}
            </section>
          )}

          <div className="row wrap">
            {!lesson.completedAt ? (
              <button onClick={() => db.lessons.update(lesson.id, { completedAt: Date.now() })}>Mark as studied</button>
            ) : (
              <button className="secondary" onClick={() => db.lessons.update(lesson.id, { completedAt: null })}>
                Studied ✓ (undo)
              </button>
            )}
            <QuizMeButton data={data} scope={{ kind: 'lesson', lesson }} />
            <TeachBackLink courseId={data.course.id} scope={{ kind: 'lesson', lesson }} />
            <span className="grow" />
            <ConfirmButton className="ghost" ask="Rewrite these notes from scratch?" onConfirm={() => void write()} disabled={job.busy}>
              Rewrite notes
            </ConfirmButton>
          </div>
        </>
      )}
    </div>
  )
}

/** The course's formula sheet, from a lesson's notes: a link when there is one (to this unit's formulas if it has
 *  some), else, when the lesson has math in it, a way to make one. */
function FormulaSheetLink({ data, unit, lesson }: { data: CourseData; unit: Unit; lesson: Lesson }) {
  const { course } = data
  const making = useMakingSheet(course.id)
  const sheet = course.formulaSheet
  const total = formulaCount(sheet)
  const to = `/c/${course.id}/formulas`
  if (sheet && total) {
    const here = sheet.groups.filter((g) => g.unitId === unit.id).reduce((n, g) => n + g.formulas.length, 0)
    return (
      <Link className="fs-link" to={here ? `${to}?unit=${unit.id}` : to} data-sfx="page">
        <span className="fs-link-icon" aria-hidden>
          Σ
        </span>
        <span className="fs-link-text">
          Formula sheet for this course
          <small>
            {here ? `${here} formula${here === 1 ? '' : 's'} from this unit, and when to use each` : `${total} formula${total === 1 ? '' : 's'}, and when to use each`}
          </small>
        </span>
        <span aria-hidden>›</span>
      </Link>
    )
  }
  if (sheet || !looksMathy(lesson.content)) return null
  return (
    <Link className="fs-link" to={making ? to : `${to}?make=1`} data-sfx="page">
      <span className="fs-link-icon" aria-hidden>
        Σ
      </span>
      <span className="fs-link-text">
        {making ? 'Your formula sheet is on its way' : 'Make a formula sheet for this course'}
        <small>Every formula, what each symbol means, and when to use it</small>
      </span>
      <span aria-hidden>›</span>
    </Link>
  )
}

function ReadAloud({ text }: { text: string }) {
  const c = useCompanion()
  if (!c.voiceAvailable) return null
  return (
    <div className="row read-aloud">
      {c.speaking ? (
        <button className="secondary small" onClick={stopSpeaking}>
          ■ Stop reading
        </button>
      ) : (
        <button className="secondary small" onClick={() => say(text, { force: true, mood: 'speaking' })}>
          🔊 Read it to me
        </button>
      )}
    </div>
  )
}
