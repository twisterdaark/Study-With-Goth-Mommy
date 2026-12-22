import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { JobStatus, useJob } from '../components/Job'
import { bankDoc, cheatSheetDoc, formulasDoc, type PrintDoc, summariesDoc, summaryCounts, uniqueTerms } from '../lib/exportDoc'
import { type PageFormat, saveAnki, savePdf, saveQuizlet, setFormat, useFormat } from '../lib/exporters'
import { fill } from '../lib/lines'
import { nameOf, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { quickFor, recapFor } from '../lib/summary'
import { say } from '../lib/voice'
import { useCourse } from './CourseLayout'
import './export.css'

type PdfKind = 'cheat' | 'summaries' | 'formulas' | 'bank'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// What she says when a file is ready (her name and yours filled in by `fill`).
const DONE_LINES: Record<PdfKind | 'anki', string[]> = {
  cheat: ['Your cheat sheet, {you}. Everything that matters, nothing that doesn’t. Read it twice before bed.', 'There. The whole course on a few pages. Don’t lose it.'],
  summaries: ['All your summaries in one file. Read one a day and I’ll be impressed.', 'Every unit, short and sweet. Take it with you, {you}.'],
  formulas: ['Your formulas, written out properly. Look at them until they look back.', 'Formula sheet’s ready. Know which one to reach for, and you’re halfway there.'],
  bank: ['Every question, answers at the back. No peeking until you’ve tried, {you}.', 'Your question bank. Cover the answers and test yourself.'],
  anki: ['Your flashcards are packed. Do a few every day and they’ll stick.', 'Cards for Anki, {you}. A little every day beats a lot the night before.'],
}
const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)]

/** A short paper/phone switch with a sliding pill. */
function FormatSwitch({ value, onChange }: { value: PageFormat; onChange: (f: PageFormat) => void }) {
  const opt = (f: PageFormat, label: string, hint: string) => (
    <button type="button" role="radio" aria-checked={value === f} className={`xp-seg-opt ${value === f ? 'on' : ''}`} onClick={() => value !== f && onChange(f)} data-sfx="toggle">
      <span>{label}</span>
      <small>{hint}</small>
    </button>
  )
  return (
    <div className={`xp-seg ${value === 'phone' ? 'is-phone' : ''}`} role="radiogroup" aria-label="Page size">
      <span className="xp-seg-ink" aria-hidden />
      {opt('a4', 'Print', 'A4 pages')}
      {opt('phone', 'Phone', 'small pages')}
    </div>
  )
}

export function Export() {
  const data = useCourse()
  const { course, units, lessons, questions } = data
  const settings = useSettings()
  const her = nameOf(settings)
  const format = useFormat()
  const job = useJob()
  const [busy, setBusy] = useState<PdfKind | 'anki' | 'quizlet' | null>(null)
  const [progress, setProgress] = useState('')
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [withBank, setWithBank] = useState(false)

  const docs = useMemo(
    () => ({
      cheat: units.length ? cheatSheetDoc(data) : null,
      summaries: units.length ? summariesDoc(data) : null,
      formulas: formulasDoc(data),
      bank: bankDoc(data),
    }),
    [data, units.length],
  )
  const counts = summaryCounts(data)
  const missing = counts.lessons - counts.lessonsMade + (counts.units - counts.unitsMade)
  const termCount = useMemo(() => uniqueTerms(lessons).length, [lessons])
  const formulaN = course.formulaSheet?.groups.reduce((n, g) => n + g.formulas.length, 0) ?? 0

  const done = (kind: PdfKind | 'anki', text: string) => {
    setNote({ text })
    sfx.success()
    void say(fill(pick(DONE_LINES[kind])), { mood: 'proud', speak: false })
  }
  const fail = (e: unknown) => setNote({ text: e instanceof Error ? e.message : String(e), bad: true })

  const makePdf = async (kind: PdfKind, doc: PrintDoc | null) => {
    if (!doc || busy) return
    setBusy(kind)
    setNote(null)
    setProgress('Getting the pages ready…')
    try {
      const r = await savePdf(doc, format, (n, total) => setProgress(n < total ? `Drawing page ${n + 1} of ${total}…` : 'Saving…'))
      if (r === 'downloaded') done(kind, `Saved your ${doc.title.toLowerCase()} as a PDF.`)
      else setNote({ text: 'Not saved.' })
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
      setProgress('')
    }
  }

  const makeMissing = () =>
    job.run(`${her} is summing up your lessons`, async (opts) => {
      for (const u of units) {
        for (const l of lessons.filter((x) => x.unitId === u.id && !x.quick)) {
          if (opts.signal.aborted) return
          await quickFor(data, u, l, opts)
        }
        if (!u.recap && !opts.signal.aborted) await recapFor(data, u, opts)
      }
    })

  const anki = async () => {
    if (busy) return
    setBusy('anki')
    setNote(null)
    try {
      const { r, count } = await saveAnki(data, withBank)
      if (r === 'downloaded') done('anki', `Saved ${plural(count, 'card')} for Anki.`)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
    }
  }
  const quizlet = async () => {
    if (busy) return
    setBusy('quizlet')
    setNote(null)
    try {
      const { r, count } = await saveQuizlet(data)
      if (r === 'downloaded') setNote({ text: `Saved ${plural(count, 'card')} for Quizlet.` })
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
    }
  }

  const pdfButton = (kind: PdfKind, doc: PrintDoc | null) => (
    <button className="xp-go" onClick={() => makePdf(kind, doc)} disabled={!doc || !!busy || job.busy}>
      {busy === kind ? 'Making it…' : 'Download PDF'}
    </button>
  )

  if (!units.length)
    return (
      <div className="stack xp-page-ui">
        <p className="notice">Nothing to export yet: once the course has units and lessons, you can take them with you from here.</p>
      </div>
    )

  return (
    <div className="stack xp-page-ui">
      <section className="card xp-intro">
        <div className="xp-intro-top">
          <div className="stack tight grow">
            <h2 className="xp-h">Take it with you</h2>
            <p className="muted small xp-lead">Clean PDFs to read on your phone or print, and flashcards for Anki. No signal needed.</p>
          </div>
          <FormatSwitch
            value={format}
            onChange={(f) => {
              setFormat(f)
              setNote(null)
            }}
          />
        </div>
        <p className="muted small xp-format-note">
          {format === 'phone' ? 'Phone pages: one column, big enough to read without zooming.' : 'Print pages: A4, compact, two columns where it fits.'}
        </p>
      </section>

      {(progress || note) && (
        <p className={`notice ${note?.bad ? 'error' : ''} xp-status`} role="status">
          {progress || note?.text}
        </p>
      )}
      <JobStatus job={job} />

      <div className="xp-grid">
        <section className="card xp-card">
          <span className="xp-ico" aria-hidden>
            ✦
          </span>
          <div className="stack tight grow">
            <h3>Cheat sheet</h3>
            <p className="muted small">Every unit’s key points, key terms and formulas, packed onto a few pages.</p>
            <p className="xp-meta small">
              {plural(units.length, 'unit')} · {plural(termCount, 'term')}
              {formulaN ? ` · ${plural(formulaN, 'formula')}` : ''}
            </p>
          </div>
          {pdfButton('cheat', docs.cheat)}
        </section>

        <section className="card xp-card">
          <span className="xp-ico" aria-hidden>
            ☾
          </span>
          <div className="stack tight grow">
            <h3>All summaries</h3>
            <p className="muted small">Each unit’s summary and each lesson’s quick summary, as notes you can read.</p>
            <p className="xp-meta small">
              {counts.lessonsMade} of {plural(counts.lessons, 'lesson summary', 'lesson summaries')} made
              {counts.lessonsMade < counts.lessons ? ' · the rest use their short description' : ''}
            </p>
            {missing > 0 && (
              <button className="secondary small xp-more" onClick={makeMissing} disabled={job.busy || !!busy}>
                Make the {plural(missing, 'missing summary', 'missing summaries')} first
              </button>
            )}
          </div>
          {pdfButton('summaries', docs.summaries)}
        </section>

        <section className="card xp-card">
          <span className="xp-ico" aria-hidden>
            Σ
          </span>
          <div className="stack tight grow">
            <h3>Formula sheet</h3>
            {docs.formulas ? (
              <p className="muted small">{plural(formulaN, 'formula')}, each with its symbols, when to use it and the classic mistake.</p>
            ) : (
              <p className="muted small">
                Not made yet. <Link to={`/c/${course.id}/formulas`}>Make it on the Formulas tab</Link>, then come back.
              </p>
            )}
          </div>
          {pdfButton('formulas', docs.formulas)}
        </section>

        <section className="card xp-card">
          <span className="xp-ico" aria-hidden>
            ?
          </span>
          <div className="stack tight grow">
            <h3>Question bank</h3>
            {docs.bank ? (
              <p className="muted small">{plural(questions.length, 'question')}, grouped by unit, with every answer at the end.</p>
            ) : (
              <p className="muted small">
                No questions yet. <Link to={`/c/${course.id}/bank`}>Make some in the Question bank</Link>.
              </p>
            )}
          </div>
          {pdfButton('bank', docs.bank)}
        </section>
      </div>

      <section className="card xp-anki">
        <div className="xp-anki-top">
          <span className="xp-ico" aria-hidden>
            ❖
          </span>
          <div className="stack tight grow">
            <h3>Flashcards for Anki</h3>
            <p className="muted small">
              {plural(termCount, 'key term')} as cards (term on the front, meaning on the back), tagged by unit.
            </p>
          </div>
        </div>
        <label className={`xp-check ${!questions.length ? 'off' : ''}`}>
          <input type="checkbox" checked={withBank && !!questions.length} disabled={!questions.length} onChange={(e) => setWithBank(e.target.checked)} />
          <span>
            Add the question bank too <span className="muted small">({plural(questions.length, 'question')}: question in front, answer and why on the back)</span>
          </span>
        </label>
        <div className="row wrap xp-anki-go">
          <button onClick={anki} disabled={(!termCount && !(withBank && questions.length)) || !!busy}>
            {busy === 'anki' ? 'Saving…' : 'Download for Anki'}
          </button>
          <button className="secondary small" onClick={quizlet} disabled={!termCount || !!busy}>
            Quizlet file
          </button>
        </div>
        <details className="xp-how">
          <summary>How to import into Anki</summary>
          <ol className="small">
            <li>
              Open <b>Anki</b> on your computer and choose <b>File › Import</b> (on a phone, AnkiDroid: <b>⋮ › Import</b>; on iPhone, open the file
              with AnkiMobile).
            </li>
            <li>Pick the file you just saved. Anki reads its settings from the file: Basic cards, the deck “{course.name}”, tags by unit.</li>
            <li>
              Press <b>Import</b>. Math shows up properly, and you can study one unit at a time by searching its tag (like{' '}
              <code>tag:{course.name.replace(/\s+/g, '_')}::*</code>).
            </li>
          </ol>
          <p className="small muted">Quizlet: make a new set, press Import, and paste the file’s contents in (it’s already split by tabs and lines).</p>
        </details>
      </section>
    </div>
  )
}
