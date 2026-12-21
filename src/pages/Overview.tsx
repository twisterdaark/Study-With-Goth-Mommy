import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { JobStatus, useJob } from '../components/Job'
import { courseTopic, generateLesson, generateOutline, toQuestion } from '../lib/ai'
import { db, deleteCourse, type Lesson, touchCourse, uid, type Unit } from '../lib/db'
import type { Outline } from '../lib/schemas'
import { useCourse, type CourseData } from './CourseLayout'
import { ConfirmButton } from '../components/Confirm'

/** Replaces a course's units and lessons with a new outline. Shared with the home page, which builds new courses. */
export async function saveOutline(courseId: string, outline: Outline) {
  await db.transaction('rw', [db.units, db.lessons, db.questions, db.courses], async () => {
    await db.units.where({ courseId }).delete()
    await db.lessons.where({ courseId }).delete()
    // Old questions stay in the bank but lose their (now gone) unit/lesson links.
    await db.questions.where({ courseId }).modify({ unitId: null, lessonId: null })
    for (const [ui, u] of outline.units.entries()) {
      const unitId = uid()
      await db.units.add({ id: unitId, courseId, order: ui, title: u.title, summary: u.summary, objectives: u.objectives })
      await db.lessons.bulkAdd(
        u.lessons.map((l, li) => ({
          id: uid(),
          courseId,
          unitId,
          order: li,
          title: l.title,
          summary: l.summary,
          content: '',
          keyTerms: [],
          generatedAt: null,
          completedAt: null,
        })),
      )
    }
    await db.courses.update(courseId, { overview: outline.overview, updatedAt: Date.now() })
  })
}

/** Writes one lesson and stores its check questions. Shared with the lesson page. */
export async function writeLesson(data: CourseData, unit: Unit, lesson: Lesson, opts: Parameters<typeof generateLesson>[6]) {
  const inUnit = data.lessons.filter((l) => l.unitId === unit.id)
  const res = await generateLesson(data.course, data.units, unit, lesson, inUnit, data.materials, opts)
  await db.lessons.update(lesson.id, { content: res.content, keyTerms: res.keyTerms, generatedAt: Date.now() })
  await db.questions.where({ lessonId: lesson.id, source: 'lesson' }).delete()
  const qs = res.checkQuestions
    .map((g) => toQuestion({ ...g, lessonTitle: lesson.title }, data.course.id, data.lessons, unit.id, 'lesson'))
    .filter((q) => q !== null)
    .map((q, i) => ({ ...q, createdAt: q.createdAt + i }))
  await db.questions.bulkAdd(qs)
  await touchCourse(data.course.id)
}

export function Overview() {
  const data = useCourse()
  const { course, materials, units, lessons } = data
  const job = useJob()
  const nav = useNavigate()
  const [hint, setHint] = useState('')
  const [name, setName] = useState(course.name)

  const build = () =>
    job.run(materials.length ? 'Building units and lessons from your materials' : 'Building units and lessons from the topic', async (opts) => {
      const outline = await generateOutline(materials, hint, opts, course)
      await saveOutline(course.id, outline)
    })

  const writeAll = () =>
    job.run('Writing every lesson', async (opts) => {
      for (const u of units) {
        for (const l of lessons.filter((x) => x.unitId === u.id && !x.generatedAt)) {
          if (opts.signal.aborted) return
          await writeLesson(data, u, l, opts)
        }
      }
    })

  const pending = lessons.filter((l) => !l.generatedAt).length
  const done = lessons.filter((l) => l.completedAt).length

  return (
    <div className="stack">
      <JobStatus job={job} />
      {course.overview && <p className="lead">{course.overview}</p>}

      {units.length === 0 ? (
        <section className="card stack">
          <h2>Build the course</h2>
          {materials.length === 0 ? (
            <div className="stack">
              <p className="muted">
                Give me your lecture slides, readings and notes, or I can build it from the topic alone (“{courseTopic(course)}”)
                with standard university material.
              </p>
              <textarea
                rows={2}
                placeholder="Optional: anything I should know? e.g. 'Exam on Friday', 'Start from the very basics'"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
              <div className="row wrap">
                <button onClick={build} disabled={job.busy}>
                  Build from the topic
                </button>
                <Link className="btn secondary" to={`/c/${course.id}/materials`}>
                  Add your materials <span aria-hidden>›</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              <p className="muted">
                I'll read your {materials.filter((m) => m.included).length} ticked materials and split them into units and
                bite-sized lessons.
              </p>
              <textarea
                rows={2}
                placeholder="Optional: anything I should know? e.g. 'Midterm covers weeks 1-6', 'Follow the syllabus order'"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
              <button onClick={build} disabled={job.busy}>
                Build units and lessons
              </button>
            </>
          )}
        </section>
      ) : (
        <>
          {materials.length === 0 && (
            <p className="notice small">
              Built from the topic alone. Add your own slides or notes in{' '}
              <Link to={`/c/${course.id}/materials`}>Materials</Link> and rebuild the outline to follow your course exactly.
            </p>
          )}
          <div className="row wrap">
            <span className="muted">
              {units.length} units · {lessons.length} lessons · {done} studied
            </span>
            <span className="grow" />
            {pending > 0 && (
              <button className="secondary" onClick={writeAll} disabled={job.busy}>
                Write all {pending} remaining lessons
              </button>
            )}
          </div>
          {units.map((u, i) => (
            <section key={u.id} className="card unit">
              <h2>
                <span className="muted">Unit {i + 1}.</span> {u.title}
              </h2>
              <p className="muted">{u.summary}</p>
              {u.objectives.length > 0 && (
                <details>
                  <summary className="small">Objectives</summary>
                  <ul>
                    {u.objectives.map((o, j) => (
                      <li key={j}>{o}</li>
                    ))}
                  </ul>
                </details>
              )}
              <ol className="lessons">
                {lessons
                  .filter((l) => l.unitId === u.id)
                  .map((l) => (
                    <li key={l.id}>
                      <Link className="lesson-link" to={`/c/${course.id}/lesson/${l.id}`}>
                        {l.title}
                      </Link>
                      {l.completedAt ? (
                        <span className="tag good">studied</span>
                      ) : l.generatedAt ? (
                        <span className="tag">ready</span>
                      ) : (
                        <span className="tag faint">not written yet</span>
                      )}
                      <div className="muted small">{l.summary}</div>
                    </li>
                  ))}
              </ol>
            </section>
          ))}
          <details className="card">
            <summary>Rebuild the outline</summary>
            <p className="muted small">
              Replaces all units and lessons (written lessons are lost). Your question bank and scores are kept.
            </p>
            <textarea rows={2} placeholder="What should change?" value={hint} onChange={(e) => setHint(e.target.value)} />
            <ConfirmButton className="secondary self-start" ask="Replace all units and lessons?" onConfirm={() => void build()} disabled={job.busy}>
              Rebuild
            </ConfirmButton>
          </details>
        </>
      )}

      <details className="card">
        <summary>Course settings</summary>
        <div className="row" style={{ marginTop: '0.75rem' }}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Course name" />
          <button className="secondary" onClick={() => db.courses.update(course.id, { name: name.trim() || course.name })}>
            Rename
          </button>
          <ConfirmButton
            className="ghost danger"
            ask={`Delete "${course.name}" and everything in it?`}
            yes="Delete"
            onConfirm={async () => {
              await deleteCourse(course.id)
              nav('/')
            }}
          >
            Delete course
          </ConfirmButton>
        </div>
      </details>
    </div>
  )
}
