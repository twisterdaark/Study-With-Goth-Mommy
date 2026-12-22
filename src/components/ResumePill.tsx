import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { attemptNoun, attemptStatus, useLastUnfinished, useNow } from '../lib/resume'
import { useMedia } from '../lib/motion'
import { FOCUS_PATH } from '../pages/Focus'
import { isLessonPath } from '../pages/CourseLayout'
import './resume.css'

/** "Back to your lesson" (or "Back to your quiz"): a pill on every page but the one it leads to (and the home page
 *  and the course page, which have their own Continue), so leaving a lesson or a quiz for Settings or the question bank
 *  never loses your place. Whichever of the two you were in last wins. */
/** Pages where you're in the middle of something (answering, explaining, setting a timer, giving her a problem, going through your plan). On a
 *  narrow screen the pill would sit on top of it, so it stays away; the home and course pages still have Continue. */
const isBusyPage = (path: string) => path === FOCUS_PATH || path === '/review' || path === '/plan' || /^\/c\/[^/]+\/(review|teach|solve|plan|last-look|cards|tutor)$/.test(path)

/** True while you scroll down a page (the pill steps out of the way of what you're reading); it comes back when you
 *  scroll up, stop near the top, or reach the end of the page (where the layout leaves it room). */
function useTucked(path: string) {
  const [tucked, setTucked] = useState(false)
  useEffect(() => {
    setTucked(false)
    let last = window.scrollY
    const on = () => {
      const y = window.scrollY
      const end = y + window.innerHeight >= document.documentElement.scrollHeight - 60
      if (end || y < 60) setTucked(false)
      else if (y > last + 8) setTucked(true)
      else if (y < last - 8) setTucked(false)
      last = y
    }
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [path])
  return tucked
}

export function ResumePill() {
  const last = useLastUnfinished()
  const loc = useLocation()
  const now = useNow()
  const tucked = useTucked(loc.pathname)
  const narrow = !useMedia('(min-width: 900px)')
  if (!last) return null
  const { course } = last
  const path = loc.pathname
  if (narrow && isBusyPage(path)) return null
  if (path === '/' || isLessonPath(path) || path === `/c/${course.id}`) return null

  if (last.kind === 'attempt') {
    const a = last.attempt
    const to = `/c/${course.id}/attempt/${a.id}`
    // Its own page, and the Practice or Exams page that lists it under Unfinished.
    if (path === to || path === `/c/${course.id}/${a.mode === 'exam' ? 'exams' : 'practice'}`) return null
    const st = attemptStatus(a, now)
    return (
      <Link className={`resume-pill ${tucked ? 'tucked' : ''}`} to={to} data-sfx="page" title={`${course.name}: ${a.title} (${st.meta})`}>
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
    <Link className={`resume-pill ${tucked ? 'tucked' : ''}`} to={`/c/${course.id}/lesson/${lesson.id}`} data-sfx="page" title={`${course.name}: ${lesson.title}`}>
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
