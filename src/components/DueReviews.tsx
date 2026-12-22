// "Due today: N" on the home screen (every course) and on a course's overview: one tap into the review sitting.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { dueItems, hasReviews, type ReviewItem, type ReviewSource } from '../lib/review'
import { useNow } from '../lib/resume'
import '../pages/review.css'

function split(items: ReviewItem[]) {
  const cards = items.filter((x) => x.kind === 'card').length
  const questions = items.length - cards
  return [cards && `${cards} card${cards === 1 ? '' : 's'}`, questions && `${questions} question${questions === 1 ? '' : 's'}`].filter(Boolean).join(' · ')
}

function DueRow({ items, to, sub }: { items: ReviewItem[]; to: string; sub: string }) {
  const n = items.length
  return (
    <Link className="due" to={to} data-sfx="page" aria-label={`Due today: ${n}. Start reviewing`}>
      <span className="due-n" aria-hidden>
        {n}
      </span>
      <span className="due-text">
        <span className="due-k">Spaced review</span>
        <span className="due-title">Due today: {n}</span>
        <span className="due-sub">{sub}</span>
      </span>
      <span className="btn small due-go">
        Review now <span aria-hidden>▶</span>
      </span>
    </Link>
  )
}

/** Home: everything due across your courses (hidden when nothing is, with a quiet "All caught up"). */
export function DueToday({ data }: { data: ReviewSource & { courses: { id: string }[] } }) {
  const now = useNow(60_000)
  const items = useMemo(() => dueItems(data, now), [data, now])
  if (!data.courses.length) return null
  if (!items.length)
    return (
      <p className="due-calm">
        <span className="due-tick" aria-hidden>
          ✓
        </span>
        All caught up on reviews
      </p>
    )
  const courses = new Set(items.map((x) => x.courseId)).size
  return <DueRow items={items} to="/review" sub={`${split(items)}${courses > 1 ? ` · ${courses} courses` : ''} to go over before you forget`} />
}

/** A course's overview: what's due in it. Nothing at all until something has joined its review queue. */
export function CourseDue({ data, courseId }: { data: ReviewSource; courseId: string }) {
  const now = useNow(60_000)
  const items = useMemo(() => dueItems(data, now, { courseId }), [data, now, courseId])
  const any = useMemo(() => hasReviews(data, courseId), [data, courseId])
  if (!items.length)
    return any ? (
      <p className="due-calm">
        <span className="due-tick" aria-hidden>
          ✓
        </span>
        All caught up on reviews in this course
      </p>
    ) : null
  return <DueRow items={items} to={`/c/${courseId}/review`} sub={`${split(items)} to go over before you forget`} />
}
