import { Link } from 'react-router-dom'
import { AttemptList } from '../components/AttemptList'
import { SessionSetup } from '../components/SessionSetup'
import { useCourse } from './CourseLayout'

export function Practice() {
  const data = useCourse()
  if (!data.units.length)
    return (
<div className="empty card stack">
        <p>Practice comes from your units, so let’s make those first.</p>
        <Link className="btn" to={`/c/${data.course.id}`}>
          Build units and lessons <span aria-hidden>›</span>
        </Link>
      </div>
    )
  return (
    <div className="stack">
      <p className="muted">Practice is untimed: you answer one question at a time and see the answer and feedback straight away.</p>
      <SessionSetup data={data} mode="practice" />
      <AttemptList data={data} mode="practice" />
    </div>
  )
}
