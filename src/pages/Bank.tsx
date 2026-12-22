import { dropMathSigns } from '../lib/money'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { JobStatus, useJob } from '../components/Job'
import { QuestionCard } from '../components/QuestionCard'
import { TypePicker, UnitPicker } from '../components/ScopePicker'
import { createAttempt } from '../lib/attempts'
import { bankToMarkdown, download } from '../lib/backup'
import { QuickPdf } from '../components/ExportQuick'
import { bankDoc } from '../lib/exportDoc'
import { db, type Difficulty, type QuestionType, QUESTION_TYPE_LABELS } from '../lib/db'
import { generateAndSave } from '../lib/generate'
import { emptyAnswer, pct, questionStats, shuffle } from '../lib/grading'
import { useCourse } from './CourseLayout'

export function Bank() {
  const { course, materials, units, lessons, questions, attempts } = useCourse()
  const job = useJob()
  const nav = useNavigate()

  // generator
  const [genUnits, setGenUnits] = useState<string[]>(() => units.map((u) => u.id))
  const [genTypes, setGenTypes] = useState<QuestionType[]>(['mcq', 'multi', 'truefalse', 'short', 'essay'])
  const [count, setCount] = useState(20)
  const [difficulty, setDifficulty] = useState<Difficulty | 'mixed'>('mixed')
  const [extra, setExtra] = useState('')
  const [exported, setExported] = useState('')

  // filters
  const [fUnit, setFUnit] = useState('')
  const [fType, setFType] = useState('')
  const [fDiff, setFDiff] = useState('')
  const [fStar, setFStar] = useState(false)
  const [fWeak, setFWeak] = useState(false)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const stats = useMemo(() => questionStats(attempts), [attempts])
  const shown = questions.filter(
    (q) =>
      (!fUnit || q.unitId === fUnit) &&
      (!fType || q.type === fType) &&
      (!fDiff || q.difficulty === fDiff) &&
      (!fStar || q.starred) &&
      (!fWeak || (stats.get(q.id)?.last ?? 1) < 0.7) &&
      (!search || q.prompt.toLowerCase().includes(search.toLowerCase())),
  )

  const generate = () =>
    job.run(`Writing ${count} questions`, async (opts) => {
      await generateAndSave(
        course,
        materials,
        lessons,
        questions,
        { units: units.filter((u) => genUnits.includes(u.id)), count, types: genTypes, difficulty, extra, purpose: 'bank' },
        opts,
      )
    })

  const unitName = (id: string | null) => {
    const i = units.findIndex((u) => u.id === id)
    return i >= 0 ? `Unit ${i + 1}` : 'General'
  }

  if (units.length === 0)
    return (
<div className="empty card stack">
        <p>Build the units and lessons first, so questions can be organised by unit.</p>
        <Link className="btn" to={`/c/${course.id}`}>
          Build units and lessons <span aria-hidden>›</span>
        </Link>
      </div>
    )

  return (
    <div className="stack">
      <JobStatus job={job} />
      <details className="card" open={!questions.some((q) => q.source !== 'lesson')}>
        <summary>
          <strong>Generate questions</strong>
        </summary>
        <div className="gen">
          <UnitPicker units={units} value={genUnits} onChange={setGenUnits} />
          <TypePicker value={genTypes} onChange={setGenTypes} />
          <div className="stack">
            <label className="field">
              <span>How many</span>
              <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Math.max(1, Math.min(100, +e.target.value || 1)))} />
            </label>
            <label className="field">
              <span>Difficulty</span>
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty | 'mixed')}>
                <option value="mixed">Mixed</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
          </div>
        </div>
        <textarea
          rows={2}
          placeholder="Optional instructions, e.g. 'Focus on calculations', 'Questions like the sample midterm', 'Include case studies'"
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
        />
        <button onClick={generate} disabled={job.busy || !genUnits.length || !genTypes.length}>
          Generate {count} questions
        </button>
      </details>

      <div className="filters row wrap">
        <input placeholder="Search questions" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={fUnit} onChange={(e) => setFUnit(e.target.value)} aria-label="Unit">
          <option value="">All units</option>
          {units.map((u, i) => (
            <option key={u.id} value={u.id}>
              {i + 1}. {u.title}
            </option>
          ))}
        </select>
        <select value={fType} onChange={(e) => setFType(e.target.value)} aria-label="Type">
          <option value="">All types</option>
          {Object.entries(QUESTION_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={fDiff} onChange={(e) => setFDiff(e.target.value)} aria-label="Difficulty">
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={fStar} onChange={(e) => setFStar(e.target.checked)} /> Starred
        </label>
        <label className="check">
          <input type="checkbox" checked={fWeak} onChange={(e) => setFWeak(e.target.checked)} /> Missed last time
        </label>
      </div>

      <div className="row wrap">
        <span className="muted">
          {shown.length} of {questions.length} questions
        </span>
        <span className="grow" />
        <button
          disabled={!shown.length}
          onClick={async () => {
            const ids = shuffle(shown.map((q) => q.id)).slice(0, 30)
            const id = await createAttempt(course.id, 'practice', `Practice (${ids.length} from bank)`, ids)
            nav(`/c/${course.id}/attempt/${id}`)
          }}
        >
          Practice {Math.min(30, shown.length)} of these
        </button>
        <button
          className="secondary"
          disabled={!shown.length}
          onClick={async () => {
            try {
              await download(new Blob([bankToMarkdown(`${course.name} — test bank`, shown)], { type: 'text/markdown' }), `${course.name} test bank.md`)
              setExported('')
            } catch (e) {
              setExported(e instanceof Error ? e.message : String(e))
            }
          }}
        >
          Export as Markdown
        </button>
        {!!shown.length && <QuickPdf label="PDF with answers" doc={() => bankDoc({ course, units, lessons, questions: shown })} />}
        {exported && <span className="small muted">{exported}</span>}
      </div>

      <ul className="bank">
        {shown.map((q) => {
          const st = stats.get(q.id)
          return (
            <li key={q.id} className="card">
              <div className="row" onClick={() => setOpen(open === q.id ? null : q.id)} role="button" tabIndex={0}>
                <span className="tag">{QUESTION_TYPE_LABELS[q.type]}</span>
                <span className={`tag diff-${q.difficulty}`}>{q.difficulty}</span>
                <span className="tag faint">{unitName(q.unitId)}</span>
                <span className="grow clamp1">{dropMathSigns(q.prompt).replace(/[#*_`]/g, '')}</span>
                {st && <span className="small muted">{pct(st.last)} last</span>}
                {q.starred && <span className="star on">★</span>}
              </div>
              {open === q.id && (
                <div className="stack" style={{ marginTop: '0.75rem' }}>
                  <QuestionCard
                    question={q}
                    answer={emptyAnswer(q.id)}
                    revealed
                    onStar={() => db.questions.update(q.id, { starred: !q.starred })}
                  />
                  <button className="ghost danger self-start" onClick={() => db.questions.delete(q.id)}>
                    Delete question
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
