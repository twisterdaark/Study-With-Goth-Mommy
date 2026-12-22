// "Match my real exam" on the Exams page: tell the app how the real exam looks (typed in, or read by Claude from a
// past paper or the exam's instructions), and it sits at the top of the page as a one-click timed mock just like it.
// The logic lives in lib/examFormat.ts.
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  blankFormat,
  cleanFormat,
  describeFormat,
  describeUnits,
  type ExamFormat,
  FORMAT_LABELS,
  FORMAT_TYPES,
  type FormatType,
  fromRead,
  MAX_EACH,
  MAX_MINUTES,
  readFormat,
  saveFormat,
  scaleFormat,
  startMock,
  totalQuestions,
} from '../lib/examFormat'
import type { Material } from '../lib/db'
import { fileToMaterials } from '../lib/files'
import { questionStats } from '../lib/grading'
import { say } from '../lib/voice'
import { sfx } from '../lib/sfx'
import type { CourseData } from '../pages/CourseLayout'
import { JobStatus, useJob } from './Job'
import { UnitPicker } from './ScopePicker'
import './realexam.css'

const PAPER_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.docx'

export function RealExamCard({ data }: { data: CourseData }) {
  const saved = data.course.examFormat ?? null
  const [editing, setEditing] = useState(false)
  if (saved && !editing) return <MockPreset data={data} format={saved} onEdit={() => setEditing(true)} />
  return <FormatEditor data={data} saved={saved} open={editing} onDone={() => setEditing(false)} />
}

// ---------- the one-click mock ----------

function MockPreset({ data, format, onEdit }: { data: CourseData; format: ExamFormat; onEdit: () => void }) {
  const job = useJob()
  const nav = useNavigate()
  const [half, setHalf] = useState(false)
  const [reuse, setReuse] = useState(false)
  const stats = useMemo(() => questionStats(data.attempts), [data.attempts])
  const shown = half ? scaleFormat(format, 0.5) : format
  const n = totalQuestions(shown)

  const start = () =>
    job.run(`Writing your mock (${n} question${n === 1 ? '' : 's'}, in your exam’s style)`, async (opts) => {
      const id = await startMock(data, format, stats, { reuse, half }, opts)
      if (!id) return
      sfx.success()
      void say(
        `Real conditions now. ${shown.minutes ? `${shown.minutes} minutes on the clock, and` : 'No clock, but'} no answers until you hand it in. Show me what you've got.`,
        { mood: 'smug' },
      )
      nav(`/c/${data.course.id}/attempt/${id}`)
    })

  return (
    <section className="card rx rx-preset">
      <JobStatus job={job} />
      <div className="rx-head">
        <div className="rx-titles">
          <p className="eyebrow">My real exam</p>
          <h3 className="rx-shape">{describeFormat(shown)}</h3>
          <p className="muted small rx-meta">
            {[shown.totalMarks ? `${shown.totalMarks} marks` : '', describeUnits(format, data.units), format.from === 'file' && format.fileName ? `read from ${format.fileName}` : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <button type="button" className="ghost small rx-edit" onClick={onEdit} disabled={job.busy}>
          Edit
        </button>
      </div>
      {format.styleNotes.length > 0 && (
        <ul className="rx-notes" aria-label="How its questions are written">
          {format.styleNotes.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
      <button type="button" className="rx-start" onClick={start} disabled={job.busy || !n}>
        <span>Start a mock of my real exam</span> <span aria-hidden>›</span>
      </button>
      <div className="rx-opts">
        <label className="check">
          <input type="checkbox" checked={half} onChange={(e) => setHalf(e.target.checked)} /> Half length{format.minutes ? ` (${scaleFormat(format, 0.5).minutes} min)` : ''}
        </label>
        <label className="check">
          <input type="checkbox" checked={reuse} onChange={(e) => setReuse(e.target.checked)} /> Use unseen bank questions first (faster)
        </label>
      </div>
    </section>
  )
}

// ---------- typing it in, or reading it from a past paper ----------

function FormatEditor({ data, saved, open: startOpen, onDone }: { data: CourseData; saved: ExamFormat | null; open: boolean; onDone: () => void }) {
  const { course, units } = data
  const job = useJob()
  const file = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(startOpen)
  const [f, setF] = useState<ExamFormat>(() => saved ?? blankFormat())
  const [unitIds, setUnitIds] = useState<string[]>(() => saved?.unitIds ?? units.map((u) => u.id))
  const [notes, setNotes] = useState(() => (saved?.styleNotes ?? []).join('\n'))
  const [readNote, setReadNote] = useState('')

  const setCount = (t: FormatType, v: string) => setF((x) => ({ ...x, counts: { ...x.counts, [t]: Math.max(0, Math.min(MAX_EACH, Math.round(+v || 0))) } }))

  const read = (files: FileList | null) => {
    const list = [...(files ?? [])]
    if (!list.length) return
    job.run(`Reading ${list.length === 1 ? list[0].name : `${list.length} files`}`, async (opts) => {
      const mats: Material[] = []
      for (const x of list) mats.push(...(await fileToMaterials(x, course.id)))
      const r = await readFormat(course, units, mats, opts)
      if (opts.signal.aborted) return
      const name = list.length === 1 ? list[0].name : `${list.length} files`
      if (!r.found) {
        setReadNote(`I couldn’t find an exam format in ${name}. Type it in below instead.`)
        setOpen(true)
        return
      }
      const next = fromRead(r, units, name, f)
      setF(next)
      setUnitIds(next.unitIds ?? units.map((u) => u.id))
      setNotes(next.styleNotes.join('\n'))
      setReadNote(`Read from ${name}${r.summary ? `: ${r.summary}` : ''}. Check it, fix anything I got wrong, then save.`)
      setOpen(true)
      sfx.success()
      void say(`Got it: ${describeFormat(next).replace(/ · /g, ', ')}. Check I read it right, then save it.`, { mood: 'happy' })
    })
  }

  const save = async () => {
    const clean = cleanFormat({ ...f, unitIds, styleNotes: notes.split('\n'), updatedAt: Date.now() }, units)
    await saveFormat(course.id, clean)
    sfx.success()
    void say(`Saved. Your mock is one tap away now: ${describeFormat(clean).replace(/ · /g, ', ')}.`, { mood: 'proud' })
    onDone()
  }

  const fileInput = (
    <input
      ref={file}
      type="file"
      accept={PAPER_ACCEPT}
      multiple
      hidden
      onChange={(e) => {
        read(e.target.files)
        e.target.value = ''
      }}
    />
  )

  if (!open)
    return (
      <section className="card rx rx-intro">
        <JobStatus job={job} />
        {fileInput}
        <div className="rx-titles">
          <p className="eyebrow">New</p>
          <h3>Match my real exam</h3>
          <p className="muted small">
            Tell me how your real exam looks (time, question types, marks, style) and you get a one-tap mock just like it. Snap the
            instructions or a past paper and I’ll read it for you.
          </p>
        </div>
        <div className="rx-acts">
          <button type="button" onClick={() => file.current?.click()} disabled={job.busy}>
            <span aria-hidden>📄</span> Read it from a past paper
          </button>
          <button type="button" className="secondary" onClick={() => setOpen(true)} disabled={job.busy}>
            Type it in
          </button>
        </div>
      </section>
    )

  const total = totalQuestions(f)
  return (
    <section className="card rx rx-form">
      <JobStatus job={job} />
      {fileInput}
      <div className="rx-head">
        <div className="rx-titles">
          <p className="eyebrow">My real exam</p>
          <h3>How does it look?</h3>
        </div>
        <button type="button" className="secondary small" onClick={() => file.current?.click()} disabled={job.busy}>
          <span aria-hidden>📄</span> Read a past paper
        </button>
      </div>
      {readNote && <p className="notice small rx-read">{readNote}</p>}
      <div className="rx-fields">
        <label className="field">
          <span>Time (minutes)</span>
          <input type="number" min={0} max={MAX_MINUTES} value={f.minutes} onChange={(e) => setF({ ...f, minutes: Math.max(0, Math.min(MAX_MINUTES, Math.round(+e.target.value || 0))) })} />
        </label>
        {FORMAT_TYPES.map((t) => (
          <label key={t} className="field">
            <span>{FORMAT_LABELS[t]}</span>
            <input type="number" min={0} max={MAX_EACH} value={f.counts[t]} onChange={(e) => setCount(t, e.target.value)} />
          </label>
        ))}
        <label className="field">
          <span>Total marks (optional)</span>
          <input
            type="number"
            min={0}
            placeholder="e.g. 100"
            value={f.totalMarks ?? ''}
            onChange={(e) => setF({ ...f, totalMarks: e.target.value === '' ? null : Math.max(0, Math.round(+e.target.value || 0)) })}
          />
        </label>
      </div>
      <UnitPicker units={units} value={unitIds} onChange={setUnitIds} />
      <label className="field">
        <span>How are its questions written? (optional, one per line)</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={'Questions are case-based\nEssays need a labelled diagram'} />
      </label>
      <div className="row wrap rx-save">
        <button type="button" onClick={save} disabled={job.busy || !total || !unitIds.length}>
          Save my exam format
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setOpen(false)
            onDone()
          }}
        >
          Cancel
        </button>
        <span className="muted small grow rx-total">{total ? `${total} questions${f.minutes ? ` in ${f.minutes} min` : ''}` : 'Add at least one question'}</span>
        {saved && (
          <button
            type="button"
            className="ghost danger small"
            onClick={async () => {
              await saveFormat(course.id, null)
              onDone()
            }}
          >
            Forget it
          </button>
        )}
      </div>
    </section>
  )
}
