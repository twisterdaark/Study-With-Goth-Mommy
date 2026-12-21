import { Link } from 'react-router-dom'
import { type Attempt, db } from '../lib/db'
import { letter, pct } from '../lib/grading'
import type { CourseData } from '../pages/CourseLayout'
import { ConfirmButton } from './Confirm'

export function AttemptList({ data, mode }: { data: CourseData; mode: Attempt['mode'] }) {
  // Unfinished ones have their own list above (with Resume), so this is the finished ones.
  const list = data.attempts.filter((a) => a.mode === mode && a.finishedAt).reverse()
  if (!list.length) return null
  return (
    <section className="card">
      <h2>{mode === 'exam' ? 'Past exams' : 'Past practice'}</h2>
      <ul className="list">
        {list.map((a) => (
          <li key={a.id} className="row">
            <Link className="grow" to={`/c/${data.course.id}/attempt/${a.id}`}>
              {a.title}
            </Link>
            <span className="muted small">{new Date(a.startedAt).toLocaleDateString()}</span>
            <span className="muted small">{a.questionIds.length} q</span>
            <strong>
              {a.score != null ? `${pct(a.score)}${mode === 'exam' ? ` (${letter(a.score)})` : ''}` : 'grading…'}
            </strong>
            <ConfirmButton className="ghost danger small" ask="Delete?" onConfirm={() => void db.attempts.delete(a.id)}>
              ✕
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
