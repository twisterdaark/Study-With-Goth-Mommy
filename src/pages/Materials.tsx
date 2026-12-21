import { useState } from 'react'
import { Link } from 'react-router-dom'
import { db, touchCourse } from '../lib/db'
import { MAX_REQUEST_CHARS } from '../lib/ai'
import { ACCEPT, fileToMaterial, formatBytes, textToMaterial } from '../lib/files'
import { useCourse } from './CourseLayout'

export function Materials() {
  const { course, materials, units } = useCourse()
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [pasteName, setPasteName] = useState('')
  const [paste, setPaste] = useState('')

  const addFiles = async (files: FileList | File[]) => {
    setBusy(true)
    const errs: string[] = []
    for (const f of Array.from(files)) {
      try {
        await db.materials.add(await fileToMaterial(f, course.id))
      } catch (e) {
        errs.push(e instanceof Error ? e.message : String(e))
      }
    }
    await touchCourse(course.id)
    setErrors(errs)
    setBusy(false)
  }

  const sent = materials.filter((m) => m.included).reduce((n, m) => n + m.data.length, 0)
  const over = sent > MAX_REQUEST_CHARS

  return (
    <div className="stack">
      <label
        className={`drop ${drag ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          addFiles(e.dataTransfer.files)
        }}
      >
        <input type="file" multiple accept={ACCEPT} hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
        <strong>{busy ? 'Reading files…' : 'Drop files here or click to choose'}</strong>
        <span className="muted small">
          PDF, PowerPoint (.pptx), Word (.docx), photos of notes or whiteboards, and text files. PDFs and images are read
          with their diagrams; PPTX and DOCX are read as text.
        </span>
      </label>
      {errors.map((e, i) => (
        <p key={i} className="notice error">
          {e}
        </p>
      ))}

      <details className="card">
        <summary>Paste text instead (syllabus, notes, a study guide…)</summary>
        <div className="stack" style={{ marginTop: '0.75rem' }}>
          <input placeholder="Name, e.g. Week 3 notes" value={pasteName} onChange={(e) => setPasteName(e.target.value)} />
          <textarea rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste here…" />
          <button
            disabled={!paste.trim()}
            onClick={async () => {
              await db.materials.add(textToMaterial(pasteName, paste, course.id))
              setPaste('')
              setPasteName('')
            }}
          >
            Add text
          </button>
        </div>
      </details>

      {materials.length > 0 && (
        <section className="card">
          <h2>Your materials</h2>
          <p className="muted small">
            Ticked materials are sent with every request for this course (lessons, questions, grading, chat). Untick ones
            you don't need to save cost. Sending now: {formatBytes(sent)}
            {over && <strong className="bad"> — too much; untick some (limit about 30 MB)</strong>}
          </p>
          <ul className="list">
            {materials.map((m) => (
              <li key={m.id} className="row">
                <input
                  type="checkbox"
                  checked={m.included}
                  onChange={(e) => db.materials.update(m.id, { included: e.target.checked })}
                  aria-label={`Include ${m.name}`}
                />
                <span className="grow">
                  {m.name} <span className="tag">{m.kind}</span>{' '}
                  <span className="muted small">{formatBytes(m.bytes)}</span>
                </span>
                {m.kind === 'text' && (
                  <details className="peek">
                    <summary className="small">Peek</summary>
                    <pre>{m.data.slice(0, 2000)}{m.data.length > 2000 ? '…' : ''}</pre>
                  </details>
                )}
                <button className="ghost danger" onClick={() => db.materials.delete(m.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {units.length === 0 && (
            <p>
              Next: <Link to={`/c/${course.id}`}>build the units and lessons</Link>.
            </p>
          )}
        </section>
      )}
    </div>
  )
}
