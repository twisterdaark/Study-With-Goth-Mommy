import { Link } from 'react-router-dom'
import { AttemptList } from '../components/AttemptList'
import { RealExamCard } from '../components/RealExam'
import { type Preset, SessionSetup } from '../components/SessionSetup'
import { UnfinishedList } from '../components/Unfinished'
import { unfinishedAttempts } from '../lib/resume'
import { useCourse } from './CourseLayout'

const PRESETS: Preset[] = [
  { label: 'Quick quiz · 10 MCQ · 15 min', count: 10, minutes: 15, types: ['mcq', 'truefalse'] },
  { label: 'Unit test · 20 mixed · 45 min', count: 20, minutes: 45, types: ['mcq', 'multi', 'truefalse', 'short'] },
  { label: 'Midterm · 30 mixed + essays · 90 min', count: 30, minutes: 90, types: ['mcq', 'multi', 'truefalse', 'short', 'essay'] },
  { label: 'Final · 45 mixed + essays · 150 min', count: 45, minutes: 150, types: ['mcq', 'multi', 'truefalse', 'short', 'essay'] },
  { label: 'Essay paper · 3 essays · 90 min', count: 3, minutes: 90, types: ['essay'] },
]

export function Exams() {
  const data = useCourse()
  const open = unfinishedAttempts(data.attempts, { mode: 'exam' })
  const unfinished = <UnfinishedList courseId={data.course.id} attempts={open} title="Unfinished exams" lead={`Your answers are saved.${open.some((a) => a.timeLimit) ? ' A timed exam’s clock keeps running while you’re away.' : ' Pick up at the question you were on.'}`} />
  if (!data.units.length)
    return (
      <div className="stack">
        {unfinished}
        <div className="empty card stack">
          <p>Exams are built from your units, so let’s make those first.</p>
          <Link className="btn" to={`/c/${data.course.id}`}>
            Build units and lessons <span aria-hidden>›</span>
          </Link>
        </div>
      </div>
    )
  return (
    <div className="stack">
      <RealExamCard data={data} />
      <p className="muted">
        Exams run like the real thing: timed, no answers until you submit, then everything is graded at once (essays and short
        answers by Claude against a rubric).
      </p>
      {unfinished}
      <SessionSetup data={data} mode="exam" presets={PRESETS} />
      <AttemptList data={data} mode="exam" />
    </div>
  )
}
