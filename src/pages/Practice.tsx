import { Link } from 'react-router-dom'
import { AttemptList } from '../components/AttemptList'
import { SessionSetup } from '../components/SessionSetup'
import { UnfinishedList } from '../components/Unfinished'
import { unfinishedAttempts } from '../lib/resume'
import { useCourse } from './CourseLayout'

export function Practice() {
  const data = useCourse()
  const open = unfinishedAttempts(data.attempts, { mode: 'practice' })
  const unfinished = <UnfinishedList courseId={data.course.id} attempts={open} title="Unfinished practice" lead="Your answers are saved. Pick up at the question you were on." />
  if (!data.units.length)
    return (
      <div className="stack">
        {unfinished}
        <div className="empty card stack">
          <p>Practice comes from your units, so let’s make those first.</p>
          <Link className="btn" to={`/c/${data.course.id}`}>
            Build units and lessons <span aria-hidden>›</span>
          </Link>
        </div>
      </div>
    )
  return (
    <div className="stack">
      <p className="muted">Practice is untimed: you answer one question at a time and see the answer and feedback straight away.</p>
      {unfinished}
      <SessionSetup data={data} mode="practice" />
      <AttemptList data={data} mode="practice" />
    </div>
  )
}
