import { Link, useLocation } from 'react-router-dom'
import { useLastLesson } from '../lib/progress'
import './resume.css'

/** "Back to your lesson": a pill on every page but the lesson itself (and the home page, which has its own
 *  "Up next"), so leaving a lesson for Settings or the question bank never loses your place. */
export function ResumePill() {
  const last = useLastLesson()
  const loc = useLocation()
  if (!last) return null
  const { lesson, course, progress } = last
  const path = loc.pathname
  if (path === '/' || path.includes('/lesson/') || path === `/c/${course.id}`) return null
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
