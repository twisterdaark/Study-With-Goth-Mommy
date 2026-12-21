// A whole unit as one short lesson: the key ideas of every lesson in it, taught at the board in a few minutes.
import { useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BoardLesson } from '../components/board/BoardLesson'
import { useJob } from '../components/Job'
import { db } from '../lib/db'
import { nameOf, useSettings } from '../lib/settings'
import { lessonHref, recapFor, unitHref, unitTrack } from '../lib/summary'
import { useCourse } from './CourseLayout'
import { Preparing } from './LessonPage'

export function UnitSummaryPage() {
  const data = useCourse()
  const { course, units, lessons } = data
  const { unitId } = useParams()
  const me = nameOf(useSettings())
  const job = useJob()
  const tried = useRef('')
  const unit = units.find((u) => u.id === unitId)
  const has = !!unit?.recap

  const makeIt = () => {
    if (!unit) return
    tried.current = unit.id
    void job.run(`${me} is summing up the unit`, (opts) => recapFor(data, unit, opts))
  }
  // Made the first time you open it, then saved on the unit.
  useEffect(() => {
    if (!unit || has || tried.current === unit.id) return
    makeIt()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit?.id, has])

  if (!unit) return <p>Unit not found.</p>
  const i = units.indexOf(unit)
  const prevU = units[i - 1]
  const nextU = units[i + 1]
  const first = lessons.find((l) => l.unitId === unit.id)
  const track = unitTrack(unit, lessons)
  const link = (u: typeof unit | undefined) => u && { title: `Unit ${units.indexOf(u) + 1}: ${u.title}`, to: unitHref(course.id, u.id) }

  return (
    <div className="lesson-player">
      {track ? (
        <BoardLesson
          key={unit.id}
          data={data}
          track={track}
          prev={link(prevU)}
          next={link(nextU)}
          nextLabel="Next unit summary"
          prepareNext={nextU && !nextU.recap ? () => recapFor(data, nextU, { signal: new AbortController().signal, onProgress: () => {} }) : undefined}
          onRedo={() => void db.units.update(unit.id, { recap: null, recapAt: null }).then(makeIt)}
          doneExtra={
            first && (
              <Link className="btn secondary" to={lessonHref(course.id, first.id, 'full')} data-sfx="page">
                The full lessons
              </Link>
            )
          }
        />
      ) : (
        <Preparing job={job} title={unit.title} what="unit" back={{ name: course.name, to: `/c/${course.id}` }} onRetry={makeIt} />
      )}
    </div>
  )
}
