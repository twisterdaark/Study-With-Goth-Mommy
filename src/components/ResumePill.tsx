import { Link, useLocation } from 'react-router-dom'
import { attemptNoun, attemptStatus, useLastUnfinished, useNow } from '../lib/resume'
import { isLessonPath } from '../pages/CourseLayout'
import './resume.css'

/** "Back to your lesson" (or "Back to your quiz"): a pill on every page but the one it leads to (and the home page
 *  and the course page, which have their own Continue), so leaving a lesson or a quiz for Settings or the question bank
 *  never loses your place. Whichever of the two you were in last wins. */
export function ResumePill() {
  const last = useLastUnfinished()
  const loc = useLocation()
  const now = useNow()
  if (!last) return null
  const { course } = last
  const path = loc.pathname
  if (path === '/' || isLessonPath(path) || path === `/c/${course.id}`) return null

  if (last.kind === 'attempt') {
    const a = last.attempt
    const to = `/c/${course.id}/attempt/${a.id}`
    // Its own page, and the Practice or Exams page that lists it under Unfinished.
    if (path === to || path === `/c/${course.id}/${a.mode === 'exam' ? 'exams' : 'practice'}`) return null
    const st = attemptStatus(a, now)
    return (
      <Link className="resume-pill" to={to} data-sfx="page" title={`${course.name}: ${a.title} (${st.meta})`}>
        <span className="rp-play" aria-hidden>
          ▶
        </span>
        <span className="rp-text">
          <span className="rp-k">Back to your {attemptNoun(a)}</span>
          <span className="rp-t">{a.title}</span>
        </span>
        <span className="rp-ring" style={{ ['--f' as string]: st.frac }} aria-label={`${st.answered} of ${st.total} answered`}>
          <span>
            {st.answered}/{st.total}
          </span>
        </span>
      </Link>
    )
  }

  const { lesson, progress } = last
  return (
    <Link className="resume-pill" to={`/c/${course.id}/lesson/${lesson.id}`} data-sfx="page" title={`${course.name}: ${lesson.title}`}>
      <span className="rp-play" aria-hidden>
        ▶
      </span>
      <span className="rp-text">
        <span className="rp-k">Back to your lesson</span>
        <span className="rp-t">{lesson.title}</span>
      </span>
      <span className="rp-ring" style={{ ['--f' as string]: progress.frac }} aria-label={progress.label}>
        <span>{progress.parts ? `${progress.part}/${progress.parts}` : '…'}</span>
      </span>
    </Link>
  )
}
