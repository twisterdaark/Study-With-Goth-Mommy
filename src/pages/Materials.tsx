import { useState } from 'react'
import { Link } from 'react-router-dom'
import { db, touchCourse } from '../lib/db'
import { MAX_REQUEST_CHARS, materialsFit, transcribeImages } from '../lib/ai'
import { inClaude } from '../lib/claude'
import { readFile } from '../lib/scans'
import { ACCEPT, formatBytes, textToMaterial } from '../lib/files'
import { line } from '../lib/lines'
import { say } from '../lib/voice'
import { useCourse } from './CourseLayout'
import { LitCandle } from '../components/LitCandle'

export function Materials() {
  const { course, materials, units } = useCourse()
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [pasteName, setPasteName] = useState('')
  const [paste, setPaste] = useState('')

  const addFiles = async (files: FileList | File[]) => {
    setBusy('Reading files…')
    const errs: string[] = []
    let added = 0
    for (const f of Array.from(files)) {
      try {
        const { materials: ms, note } = await readFile(f, course.id, undefined, setBusy)
        if (note) errs.push(note)
        await db.materials.bulkAdd(ms)
        added += ms.length
      } catch (e) {
        errs.push(e instanceof Error ? e.message : String(e))
      }
    }
    await touchCourse(course.id)
    setErrors(errs)
    setBusy('')
    if (added) say(line('materialsAdded', { n: added }), { mood: 'proud', speak: false })
  }

  const photos = materials.filter((m) => m.included && m.kind === 'image')
  const transcribe = async () => {
    setBusy(`Reading ${photos.length} photo${photos.length === 1 ? '' : 's'}…`)
    setErrors([])
    try {
      const text = await transcribeImages(photos, undefined, (done, total) => setBusy(`Reading page ${done + 1} of ${total}…`))
      await db.materials.add(textToMaterial(`Notes from ${photos.length} photo${photos.length === 1 ? '' : 's'}`, text, course.id))
      await Promise.all(photos.map((p) => db.materials.update(p.id, { included: false })))
      await touchCourse(course.id)
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)])
    }
    setBusy('')
  }

  const sent = materials.filter((m) => m.included).reduce((n, m) => n + m.data.length, 0)
  const over = !inClaude && sent > MAX_REQUEST_CHARS
  const fit = materialsFit(materials)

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
        <LitCandle className="drop-candle" />
        <strong>{busy || 'Drop your lecture files here, or click to choose'}</strong>
        <span className="muted small">
          PDF, PowerPoint (.pptx), Word (.docx), photos of notes or whiteboards, and text files.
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
          {inClaude ? (
            <>
              <p className="muted small">
                Ticked materials are what she studies from. She can hold about {Math.round(fit * 100)}% of what's ticked in
                mind at once{fit < 1 ? ', so untick what this session doesn’t need, or split the course in two.' : '.'}
              </p>
              <div className="bar wide" aria-label="How much she can read at once">
                <span style={{ width: `${Math.round(fit * 100)}%` }} />
              </div>
              {photos.length > 0 && (
                <p className="small">
                  {photos.length} photo{photos.length === 1 ? '' : 's'} ticked.{' '}
                  <button className="secondary small" disabled={!!busy} onClick={transcribe}>
                    Turn photos into text notes
                  </button>{' '}
                  <span className="muted">(she reads a handful of photos per request, so notes go further)</span>
                </p>
              )}
            </>
          ) : (
            <p className="muted small">
              Ticked materials are sent with every request for this course (lessons, questions, grading, chat). Untick ones
              you don't need to save cost. Sending now: {formatBytes(sent)}
              {over && <strong className="bad"> (too much; untick some, the limit is about 30 MB)</strong>}
            </p>
          )}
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
                {(m.kind === 'text' || m.text) && (
                  <details className="peek">
                    <summary className="small">Peek</summary>
                    <pre>
                      {(m.text ?? m.data).slice(0, 2000)}
                      {(m.text ?? m.data).length > 2000 ? '…' : ''}
                    </pre>
                  </details>
                )}
                <button className="ghost danger" onClick={() => db.materials.delete(m.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {units.length === 0 && (
            <div className="row next-step">
              <Link className="btn" to={`/c/${course.id}`}>
                Next: build the units and lessons <span aria-hidden>›</span>
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
