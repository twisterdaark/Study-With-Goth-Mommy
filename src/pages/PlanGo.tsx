// Where a plan task's link starts something straight away: a practice quiz on a unit, a quiz of the questions you
// got wrong, or a mock of your real exam. All live inside the course (they need its questions and materials).
import { useEffect, useMemo, useRef } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { JobStatus, useJob } from '../components/Job'
import { useQuizMe } from '../components/QuizLinks'
import { createAttempt } from '../lib/attempts'
import { describeFormat, scaleFormat, startMock, totalQuestions } from '../lib/examFormat'
import { MISTAKES_TITLE } from '../lib/examPlan'
import { questionStats, shuffle } from '../lib/grading'
import { tickTask } from '../lib/planStore'
import { sfx } from '../lib/sfx'
import { say } from '../lib/voice'
import { useCourse } from './CourseLayout'
import './plan.css'

function BackToPlan({ courseId }: { courseId: string }) {
  return (
    <Link className="btn secondary self-start" to={`/c/${courseId}/plan`} data-sfx="page">
      <span aria-hidden>‹</span> Back to the exam plan
    </Link>
  )
}

/** /c/:courseId/plan/quiz/:unitId: writes (or picks) a short quiz on the unit and opens it. */
export function PlanQuiz() {
  const data = useCourse()
  const { unitId } = useParams()
  const unit = data.units.find((u) => u.id === unitId)
  const { start, job } = useQuizMe(data)
  const went = useRef(false)
  useEffect(() => {
    if (!unit || went.current) return
    went.current = true
    void start({ kind: 'unit', unit })
    // once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit])
  if (!unit)
    return (
      <div className="empty card stack">
        <p>That unit isn’t in this course any more.</p>
        <BackToPlan courseId={data.course.id} />
      </div>
    )
  return (
    <div className="stack plan-go">
      <JobStatus job={job} />
      {!job.busy && job.error && (
        <button type="button" className="self-start" onClick={() => void start({ kind: 'unit', unit })}>
          Try again
        </button>
      )}
      {!job.busy && !job.error && <p className="muted">Opening your quiz on {unit.title}…</p>}
      <BackToPlan courseId={data.course.id} />
    </div>
  )
}

/** How many wrong answers a mistakes quiz takes at most. */
const MISTAKES_MAX = 10

/** /c/:courseId/plan/mistakes: a practice quiz of the questions you last got wrong (or under 70%). */
export function PlanMistakes() {
  const data = useCourse()
  const nav = useNavigate()
  const missed = useMemo(() => {
    const stats = questionStats(data.attempts)
    return shuffle(data.questions.filter((q) => (stats.get(q.id)?.last ?? 1) < 0.7)).slice(0, MISTAKES_MAX)
  }, [data.attempts, data.questions])
  const went = useRef(false)
  useEffect(() => {
    if (!missed.length || went.current) return
    went.current = true
    void createAttempt(data.course.id, 'practice', `${MISTAKES_TITLE} · ${missed.length} question${missed.length === 1 ? '' : 's'}`, missed.map((q) => q.id)).then((id) =>
      nav(`/c/${data.course.id}/attempt/${id}`, { replace: true }),
    )
    // once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missed.length])
  if (missed.length) return <p className="muted">Gathering the questions you got wrong…</p>
  return (
    <div className="empty card stack plan-go">
      <p>No mistakes to redo yet. Do a practice quiz first, and the ones you miss land here.</p>
      <div className="row wrap">
        <button type="button" onClick={() => void tickTask(data.course.id, `${data.course.id}:mistakes`, true).then(() => nav(`/c/${data.course.id}/plan`))} data-sfx="success">
          Tick it off
        </button>
        <BackToPlan courseId={data.course.id} />
      </div>
    </div>
  )
}

/** /c/:courseId/plan/mock (?half=1): writes a mock of your real exam (unseen bank questions first, so it's quicker)
 *  and opens it, timed like the real one. Without a saved format it sends you to the Exams page. */
export function PlanMock() {
  const data = useCourse()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const half = sp.get('half') === '1'
  const format = data.course.examFormat
  const job = useJob()
  const stats = useMemo(() => questionStats(data.attempts), [data.attempts])
  const shown = format ? (half ? scaleFormat(format, 0.5) : format) : null
  const start = () => {
    if (!format || !shown) return
    const n = totalQuestions(shown)
    void job.run(`Writing your mock (${n} question${n === 1 ? '' : 's'}, in your exam’s style)`, async (opts) => {
      const id = await startMock(data, format, stats, { reuse: true, half }, opts)
      if (!id) return
      sfx.success()
      void say(`Real conditions now. ${shown.minutes ? `${shown.minutes} minutes on the clock, and` : 'No clock, but'} no answers until you hand it in.`, { mood: 'smug' })
      nav(`/c/${data.course.id}/attempt/${id}`, { replace: true })
    })
  }
  const went = useRef(false)
  useEffect(() => {
    if (!format || went.current) return
    went.current = true
    start()
    // once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format])
  if (!format || !shown)
    return (
      <div className="empty card stack plan-go">
        <p>Tell me how your real exam looks first (on the Exams page), and the plan’s mock will match it.</p>
        <div className="row wrap">
          <Link className="btn self-start" to={`/c/${data.course.id}/exams`} data-sfx="page">
            Go to Exams <span aria-hidden>›</span>
          </Link>
          <BackToPlan courseId={data.course.id} />
        </div>
      </div>
    )
  return (
    <div className="stack plan-go">
      <p className="eyebrow">Mock of your real exam{half ? ' · half length' : ''}</p>
      <h2 className="plan-go-title">{describeFormat(shown)}</h2>
      <JobStatus job={job} />
      {!job.busy && job.error && (
        <button type="button" className="self-start" onClick={start}>
          Try again
        </button>
      )}
      {!job.busy && !job.error && <p className="muted">Opening your mock…</p>}
      <BackToPlan courseId={data.course.id} />
    </div>
  )
}
