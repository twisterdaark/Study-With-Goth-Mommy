import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { JobStatus, useJob } from '../components/Job'
import { Markdown } from '../components/Markdown'
import { QuestionCard } from '../components/QuestionCard'
import { createAttempt } from '../lib/attempts'
import { type AnswerRecord, db } from '../lib/db'
import { emptyAnswer, scoreChoice, isWritten } from '../lib/grading'
import { useCourse } from './CourseLayout'
import { writeLesson } from './Overview'

export function LessonPage() {
  const data = useCourse()
  const { course, units, lessons, questions } = data
  const { lessonId } = useParams()
  const nav = useNavigate()
  const job = useJob()
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({})
  const [checked, setChecked] = useState<Record<string, boolean>>({})

  const lesson = lessons.find((l) => l.id === lessonId)
  if (!lesson) return <p>Lesson not found.</p>
  const unit = units.find((u) => u.id === lesson.unitId)!
  // Lessons in course order: by unit order, then lesson order.
  const ordered = units.flatMap((u) => lessons.filter((l) => l.unitId === u.id))
  const idx = ordered.findIndex((l) => l.id === lesson.id)
  const prev = ordered[idx - 1]
  const next = ordered[idx + 1]
  const checks = questions.filter((q) => q.lessonId === lesson.id && q.source === 'lesson')
  const related = questions.filter((q) => q.lessonId === lesson.id)

  const write = () => job.run(lesson.generatedAt ? 'Rewriting the lesson' : 'Writing your lesson', (opts) => writeLesson(data, unit, lesson, opts))

  return (
    <div className="stack lesson">
      <p className="muted small">
        <Link to={`/c/${course.id}`}>Units</Link> › {unit.title}
      </p>
      <h2 className="lesson-title">{lesson.title}</h2>
      <JobStatus job={job} />

      {!lesson.content ? (
        <section className="card stack">
          <p className="muted">{lesson.summary}</p>
          <button onClick={write} disabled={job.busy}>
            Write this lesson
          </button>
        </section>
      ) : (
        <>
          <article className="card prose">
            <Markdown>{lesson.content}</Markdown>
          </article>

          {lesson.keyTerms.length > 0 && (
            <section className="card">
              <h3>Key terms</h3>
              <dl className="terms">
                {lesson.keyTerms.map((t, i) => (
                  <div key={i}>
                    <dt>{t.term}</dt>
                    <dd>
                      <Markdown inline>{t.definition}</Markdown>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {checks.length > 0 && (
            <section className="stack">
              <h3>Check yourself</h3>
              {checks.map((q, i) => {
                const a = answers[q.id] ?? emptyAnswer(q.id)
                const done = checked[q.id]
                return (
                  <div key={q.id} className="stack">
                    <QuestionCard
                      question={q}
                      number={i + 1}
                      answer={done && !isWritten(q) ? { ...a, score: scoreChoice(q, a.selected) } : a}
                      onChange={(x) => setAnswers({ ...answers, [q.id]: x })}
                      revealed={!!done}
                    />
                    {!done && (
                      <button className="secondary self-start" onClick={() => setChecked({ ...checked, [q.id]: true })}>
                        {isWritten(q) ? 'Show model answer' : 'Check'}
                      </button>
                    )}
                  </div>
                )
              })}
            </section>
          )}

          <div className="row wrap">
            {!lesson.completedAt ? (
              <button onClick={() => db.lessons.update(lesson.id, { completedAt: Date.now() })}>Mark as studied</button>
            ) : (
              <button className="secondary" onClick={() => db.lessons.update(lesson.id, { completedAt: null })}>
                Studied ✓ (undo)
              </button>
            )}
            {related.length > 0 && (
              <button
                className="secondary"
                onClick={async () => {
                  const id = await createAttempt(course.id, 'practice', `Practice: ${lesson.title}`, related.map((q) => q.id))
                  nav(`/c/${course.id}/attempt/${id}`)
                }}
              >
                Practice all {related.length} questions on this lesson
              </button>
            )}
            <span className="grow" />
            <button className="ghost" onClick={() => confirm('Rewrite this lesson from scratch?') && write()} disabled={job.busy}>
              Rewrite lesson
            </button>
          </div>
        </>
      )}

      <nav className="row pager">
        {prev ? <Link to={`/c/${course.id}/lesson/${prev.id}`}>‹ {prev.title}</Link> : <span />}
        <span className="grow" />
        {next && <Link to={`/c/${course.id}/lesson/${next.id}`}>{next.title} ›</Link>}
      </nav>
    </div>
  )
}
