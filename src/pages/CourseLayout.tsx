import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom'
import { formulaCount } from '../lib/formulas'
import { courseLang, setStage } from '../lib/lang'
import { nameOf, useSettings } from '../lib/settings'
import { type Attempt, type Course, db, type Lesson, type Material, type Question, type Unit } from '../lib/db'

export interface CourseData {
  course: Course
  materials: Material[]
  units: Unit[]
  lessons: Lesson[]
  questions: Question[]
  attempts: Attempt[]
}

/** Is this the board lesson player (a lesson, not its notes)? It hides the app's and the course's headers. */
/** A lesson, or a unit's summary (both play in the lesson player). */
export const isLessonPath = (pathname: string) =>
  pathname.includes('/lesson/') || /\/c\/[^/]+\/(unit|solve)\/[^/]+/.test(pathname)
export const isPlayer = (pathname: string, search: string) => isLessonPath(pathname) && new URLSearchParams(search).get('view') !== 'notes'

export function useCourse() {
  return useOutletContext<CourseData>()
}

/** The course's tab strip, with a pill that slides to the open tab. */
function Tabs({ tabs, courseId }: { tabs: [string, string][]; courseId: string }) {
  const nav = useRef<HTMLElement>(null)
  const loc = useLocation()
  const [ink, setInk] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const labels = tabs.map((t) => t[1]).join()
  useLayoutEffect(() => {
    const place = () => {
      const n = nav.current
      const a = n?.querySelector<HTMLElement>('a.active')
      if (!n || !a) return setInk(null)
      setInk({ left: a.offsetLeft, top: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight })
      const target = a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2
      n.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [loc.pathname, labels])
  // Where the strip still runs off the side (narrow windows), a mouse wheel over it moves it sideways.
  useEffect(() => {
    const n = nav.current
    if (!n) return
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY) || e.ctrlKey) return
      const to = Math.max(0, Math.min(n.scrollWidth - n.clientWidth, n.scrollLeft + e.deltaY))
      // at either end the page scrolls as usual
      if (Math.abs(to - n.scrollLeft) < 1) return
      e.preventDefault()
      n.scrollLeft = to
    }
    n.addEventListener('wheel', wheel, { passive: false })
    return () => n.removeEventListener('wheel', wheel)
  }, [])
  return (
    <nav className="tabs" ref={nav}>
      {ink && <span className="tab-ink" style={{ transform: `translate(${ink.left}px, ${ink.top}px)`, width: ink.width, height: ink.height }} aria-hidden />}
      {tabs.map(([to, label]) => (
        <NavLink key={to} to={to ? `/c/${courseId}/${to}` : `/c/${courseId}`} end data-sfx="page">
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

export function CourseLayout() {
  const { courseId = '' } = useParams()
  const settings = useSettings()
  const loc = useLocation()
  const data = useLiveQuery(async () => {
    const course = await db.courses.get(courseId)
    if (!course) return null
    const [materials, units, lessons, questions, attempts] = await Promise.all([
      db.materials.where({ courseId }).sortBy('addedAt'),
      db.units.where({ courseId }).sortBy('order'),
      db.lessons.where({ courseId }).sortBy('order'),
      db.questions.where({ courseId }).sortBy('createdAt'),
      db.attempts.where({ courseId }).sortBy('startedAt'),
    ])
    return { course, materials, units, lessons, questions, attempts } satisfies CourseData
  }, [courseId])

  // Her short lines and the microphone follow the course's language while it is open. Set while rendering, so the
  // pages below already read it the first time they draw.
  const lang = data ? courseLang(data.course, data.units.map((u) => u.title)) : 'en'
  setStage(lang)
  useEffect(() => () => setStage('en'), [])

  if (data === undefined) return <p className="muted">Loading…</p>
  if (data === null) return <p>That course doesn't exist (maybe it was deleted).</p>

  const tabs: [string, string][] = [
    ['', 'Units & lessons'],
    ['materials', `Materials (${data.materials.length})`],
    ['bank', `Question bank (${data.questions.length})`],
    ['practice', 'Practice'],
    ['exams', 'Exams'],
    ['cards', 'Flashcards'],
    ['teach', 'Teach it back'],
    ['formulas', formulaCount(data.course.formulaSheet) ? `Formulas (${formulaCount(data.course.formulaSheet)})` : 'Formulas'],
    ['tutor', `Ask ${nameOf(settings)}`],
    ['progress', 'Progress'],
    ['plan', data.course.exam ? 'Exam plan ⌛' : 'Exam plan'],
    ['export', 'Export'],
  ]
  // A board lesson owns the whole screen (its own back pill returns here); its notes view shows the course again.
  const player = isPlayer(loc.pathname, loc.search)
  return (
    <div className={`page ${lang === 'en' ? '' : 'ar-course'} ${player ? 'player-page' : ''}`}>
      {!player && <p className="eyebrow">Course</p>}
      {!player && <h1 className="course-title">{data.course.name}</h1>}
      {!player && <Tabs tabs={tabs} courseId={courseId} />}
      <div key={loc.pathname} className="tab-in">
        <Outlet context={data} />
      </div>
    </div>
  )
}
