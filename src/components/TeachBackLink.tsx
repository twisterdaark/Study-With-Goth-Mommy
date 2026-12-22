// "Teach it back": one tap from a lesson or a unit to explaining it to her (pages/TeachBack.tsx), with your best
// score so far on it.
import { Link } from 'react-router-dom'
import type { QuizScope } from '../lib/crosslink'
import { bestOf, readTries, teachHref } from '../lib/teachback'
import '../pages/teachback.css'

export const TeachIcon = ({ size = 16 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="tb-ico">
    <path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H4A1.5 1.5 0 0 1 2.5 15V7A1.5 1.5 0 0 1 4 5.5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M7 9.5h10M7 12.5h6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
)

/** "Teach it back" (with your best score), next to "Quiz me on this". */
export function TeachBackLink({
  courseId,
  scope,
  className = 'secondary',
  label,
}: {
  courseId: string
  scope: QuizScope | null
  className?: string
  label?: string
}) {
  if (!scope) return null
  const id = scope.kind === 'lesson' ? scope.lesson.id : scope.unit.id
  const title = scope.kind === 'lesson' ? scope.lesson.title : scope.unit.title
  const best = bestOf(readTries(scope.kind === 'lesson' ? scope.lesson.teachBack : scope.unit.teachBack))
  return (
    <Link
      className={`btn ${className} tb-link`}
      to={teachHref(courseId, { kind: scope.kind, id })}
      data-sfx="page"
      title={`Explain “${title}” to her as if you were teaching it, and find your gaps`}
    >
      <TeachIcon />
      <span>{label ?? (scope.kind === 'unit' ? 'Teach this unit back' : 'Teach it back')}</span>
      {best != null && <span className="tb-best">{best}%</span>}
    </Link>
  )
}
