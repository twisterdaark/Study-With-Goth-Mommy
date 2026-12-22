import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createAttempt } from '../lib/attempts'
import type { Attempt, Difficulty, QuestionType } from '../lib/db'
import { styleExtra } from '../lib/examFormat'
import { generateAndSave } from '../lib/generate'
import { questionStats, shuffle } from '../lib/grading'
import type { CourseData } from '../pages/CourseLayout'
import { JobStatus, useJob } from './Job'
import { TypePicker, UnitPicker } from './ScopePicker'

export interface Preset {
  label: string
  count: number
  minutes: number
  types: QuestionType[]
}

interface Props {
  data: CourseData
  mode: Attempt['mode']
  presets?: Preset[]
}

export function SessionSetup({ data, mode, presets }: Props) {
  const { course, materials, units, lessons, questions, attempts } = data
  const nav = useNavigate()
  const job = useJob()
  const [unitIds, setUnitIds] = useState<string[]>(() => units.map((u) => u.id))
  const [types, setTypes] = useState<QuestionType[]>(mode === 'exam' ? ['mcq', 'multi', 'truefalse', 'short', 'essay'] : ['mcq', 'multi', 'truefalse', 'short'])
  const [count, setCount] = useState(mode === 'exam' ? 25 : 10)
  const [minutes, setMinutes] = useState(mode === 'exam' ? 60 : 0)
  const [difficulty, setDifficulty] = useState<Difficulty | 'mixed'>('mixed')
  const [source, setSource] = useState<'bank' | 'fresh'>(mode === 'exam' ? 'fresh' : 'bank')
  const [focus, setFocus] = useState<'smart' | 'random'>('smart')

  const stats = useMemo(() => questionStats(attempts), [attempts])
  const pool = questions.filter(
    (q) =>
      types.includes(q.type) &&
      (q.unitId ? unitIds.includes(q.unitId) : unitIds.length === units.length) &&
      (difficulty === 'mixed' || q.difficulty === difficulty),
  )

  const title = () => {
    const scope =
      unitIds.length === units.length
        ? 'all units'
        : units
            .map((u, i) => (unitIds.includes(u.id) ? `U${i + 1}` : ''))
            .filter(Boolean)
            .join(', ')
    return `${mode === 'exam' ? 'Exam' : 'Practice'} · ${scope}`
  }

  /** Smart pick: never-seen questions first, then the ones you did worst on last time. */
  const pickFromBank = () => {
    if (focus === 'random') return shuffle(pool).slice(0, count)
    const ranked = shuffle(pool).sort((a, b) => {
      const sa = stats.get(a.id)
      const sb = stats.get(b.id)
      const ka = sa ? 1 + (sa.last ?? 0) : 0
      const kb = sb ? 1 + (sb.last ?? 0) : 0
      return ka - kb
    })
    return shuffle(ranked.slice(0, count))
  }

  const start = () =>
    job.run(source === 'fresh' ? `Writing a new ${mode === 'exam' ? 'exam' : 'question set'} (${count} questions)` : 'Starting', async (opts) => {
      let ids: string[]
      if (source === 'fresh') {
        const qs = await generateAndSave(
          course,
          materials,
          lessons,
          questions,
          {
            units: units.filter((u) => unitIds.includes(u.id)),
            count,
            types,
            difficulty,
            purpose: mode === 'exam' ? 'exam' : 'bank',
            // An exam follows the style of the student's real one, when they've told us about it (Exams > My real exam).
            ...(mode === 'exam' && styleExtra(course.examFormat) ? { extra: styleExtra(course.examFormat) } : {}),
          },
          opts,
        )
        if (opts.signal.aborted || !qs.length) return
        ids = qs.map((q) => q.id)
      } else {
        ids = pickFromBank().map((q) => q.id)
      }
      const id = await createAttempt(course.id, mode, title(), ids, mode === 'exam' ? minutes * 60 : 0)
      nav(`/c/${course.id}/attempt/${id}`)
    })

  const ok = unitIds.length > 0 && types.length > 0 && (source === 'fresh' || pool.length > 0)

  return (
    <section className="card stack">
      <JobStatus job={job} />
      {presets && (
        <div className="row wrap">
          {presets.map((p) => (
            <button
              key={p.label}
              className="secondary"
              onClick={() => {
                setCount(p.count)
                setMinutes(p.minutes)
                setTypes(p.types)
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <div className="gen">
        <UnitPicker units={units} value={unitIds} onChange={setUnitIds} />
        <TypePicker value={types} onChange={setTypes} />
        <div className="stack">
          <label className="field">
            <span>Questions</span>
            <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Math.max(1, Math.min(100, +e.target.value || 1)))} />
          </label>
          {mode === 'exam' && (
            <label className="field">
              <span>Time limit (minutes, 0 = none)</span>
              <input type="number" min={0} max={600} value={minutes} onChange={(e) => setMinutes(Math.max(0, +e.target.value || 0))} />
            </label>
          )}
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
      <fieldset className="pick">
        <legend>Questions come from</legend>
        <label className="check">
          <input type="radio" checked={source === 'fresh'} onChange={() => setSource('fresh')} /> Brand-new questions (written now, then
          added to your bank)
        </label>
        <label className="check">
          <input type="radio" checked={source === 'bank'} onChange={() => setSource('bank')} /> My question bank ({pool.length} match)
        </label>
        {source === 'bank' && (
          <select value={focus} onChange={(e) => setFocus(e.target.value as 'smart' | 'random')} aria-label="How to pick">
            <option value="smart">Unseen and weakest first</option>
            <option value="random">Random</option>
          </select>
        )}
      </fieldset>
      {source === 'bank' && pool.length > 0 && pool.length < count && (
        <p className="muted small">Only {pool.length} match, so you'll get those.</p>
      )}
      <button onClick={start} disabled={job.busy || !ok}>
        {mode === 'exam' ? 'Start exam' : 'Start practice'}
      </button>
    </section>
  )
}
