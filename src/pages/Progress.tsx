import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { RewardsPanel } from '../components/Rewards'
import { letter, pct, questionStats } from '../lib/grading'
import { useCourse } from './CourseLayout'

export function Progress() {
  const { course, units, lessons, questions, attempts } = useCourse()
  const finished = attempts.filter((a) => a.finishedAt && a.score != null)
  const stats = useMemo(() => questionStats(finished), [finished])
  const answered = [...stats.values()].reduce((n, s) => n + s.seen, 0)

  const rows = units.map((u, i) => {
    const ls = lessons.filter((l) => l.unitId === u.id)
    const qs = questions.filter((q) => q.unitId === u.id)
    const seen = qs.map((q) => stats.get(q.id)).filter((s) => s != null)
    const mastery = seen.length ? seen.reduce((n, s) => n + (s.last ?? 0), 0) / seen.length : null
    return { u, i, studied: ls.filter((l) => l.completedAt).length, total: ls.length, qs: qs.length, seen: seen.length, mastery }
  })
  const weakest = rows.filter((r) => r.mastery != null).sort((a, b) => a.mastery! - b.mastery!)[0]
  const exams = finished.filter((a) => a.mode === 'exam')
  // Key terms for a "write it out" penance, if she swaps one in.
  const terms = useMemo(() => lessons.flatMap((l) => l.keyTerms).slice(0, 24), [lessons])

  return (
    <div className="stack">
      <div className="stats">
        <div className="card">
          <div className="big">
            {lessons.filter((l) => l.completedAt).length}/{lessons.length}
          </div>
          lessons studied
        </div>
        <div className="card">
          <div className="big">{answered}</div>
          answers graded
        </div>
        <div className="card">
          <div className="big">{exams.length ? pct(exams[exams.length - 1].score) : '–'}</div>
          last exam
        </div>
      </div>

      <RewardsPanel terms={terms} />

      {weakest && weakest.mastery! < 0.8 && (
        <p className="notice">
          Weakest area: <strong>Unit {weakest.i + 1}, {weakest.u.title}</strong> ({pct(weakest.mastery)}). Practise just
          that unit to lift it.{' '}
          <Link className="btn small" to={`/c/${course.id}/practice`}>
            Practise it <span aria-hidden>›</span>
          </Link>
        </p>
      )}

      <section className="card">
        <h2>By unit</h2>
        <div className="scroll">
        <table className="table">
          <thead>
            <tr>
              <th>Unit</th>
              <th>Lessons studied</th>
              <th>Questions tried</th>
              <th>Mastery (last attempt)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.u.id}>
                <td>
                  {r.i + 1}. {r.u.title}
                </td>
                <td>
                  {r.studied}/{r.total}
                </td>
                <td>
                  {r.seen}/{r.qs}
                </td>
                <td>
                  <div className="bar">
                    <span style={{ width: `${(r.mastery ?? 0) * 100}%` }} className={r.mastery == null ? '' : r.mastery >= 0.8 ? 'good' : r.mastery >= 0.6 ? 'mid' : 'bad'} />
                  </div>
                  <span className="small muted">{pct(r.mastery)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>

      {exams.length > 0 && (
        <section className="card">
          <h2>Exam history</h2>
          <div className="history">
            {exams.map((a) => (
              <Link key={a.id} to={`/c/${course.id}/attempt/${a.id}`} className="col" title={`${a.title}: ${pct(a.score)}`}>
                <span style={{ height: `${Math.max(4, (a.score ?? 0) * 100)}%` }} />
                <small>{letter(a.score!)}</small>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
