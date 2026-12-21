import { useLiveQuery } from 'dexie-react-hooks'
import { NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom'
import { type Attempt, type Course, db, type Lesson, type Material, type Question, type Unit } from '../lib/db'

export interface CourseData {
  course: Course
  materials: Material[]
  units: Unit[]
  lessons: Lesson[]
  questions: Question[]
  attempts: Attempt[]
}

export function useCourse() {
  return useOutletContext<CourseData>()
}

export function CourseLayout() {
  const { courseId = '' } = useParams()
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

  if (data === undefined) return <p className="muted">Loading…</p>
  if (data === null) return <p>That course doesn't exist (maybe it was deleted).</p>

  const tabs: [string, string][] = [
    ['', 'Units & lessons'],
    ['materials', `Materials (${data.materials.length})`],
    ['bank', `Question bank (${data.questions.length})`],
    ['practice', 'Practice'],
    ['exams', 'Exams'],
    ['cards', 'Flashcards'],
    ['tutor', 'Ask Mommy'],
    ['progress', 'Progress'],
  ]
  return (
    <div className="page">
      <h1 className="course-title">{data.course.name}</h1>
      <nav className="tabs">
        {tabs.map(([to, label]) => (
          <NavLink key={to} to={to ? `/c/${courseId}/${to}` : `/c/${courseId}`} end>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet context={data} />
    </div>
  )
}
