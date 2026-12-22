import { useState } from 'react'
import type { ExportData, PrintDoc } from '../lib/exportDoc'
import { getFormat, saveAnki, savePdf } from '../lib/exporters'

/** A small "PDF" button for tabs that have something printable (the Formulas tab, the Question bank). Uses the page
 *  size picked on the Export tab. */
export function QuickPdf({ doc, label = 'PDF', title }: { doc: () => PrintDoc | null; label?: string; title?: string }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const flash = (t: string) => {
    setMsg(t)
    window.setTimeout(() => setMsg((m) => (m === t ? '' : m)), 4000)
  }
  return (
    <>
      <button
        className="secondary small xp-quick"
        title={title ?? `Save as a PDF (${getFormat() === 'phone' ? 'phone' : 'A4'} pages)`}
        disabled={busy}
        onClick={async () => {
          const d = doc()
          if (!d) return
          setBusy(true)
          try {
            const r = await savePdf(d, getFormat())
            if (r === 'downloaded') flash('PDF saved.')
          } catch (e) {
            flash(e instanceof Error ? e.message : String(e))
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Making PDF…' : label}
      </button>
      {msg && (
        <span className="small muted" role="status">
          {msg}
        </span>
      )}
    </>
  )
}

/** "Anki": the course's key terms as an Anki import file. */
export function QuickAnki({ data }: { data: ExportData }) {
  const [msg, setMsg] = useState('')
  return (
    <>
      <button
        className="ghost xp-quick"
        title="Save these flashcards as a file Anki can import"
        onClick={async () => {
          try {
            const { r, count } = await saveAnki(data, false)
            if (r === 'downloaded') setMsg(`${count} cards saved for Anki.`)
          } catch (e) {
            setMsg(e instanceof Error ? e.message : String(e))
          }
          window.setTimeout(() => setMsg(''), 4000)
        }}
      >
        Save for Anki
      </button>
      {msg && (
        <span className="small muted" role="status">
          {msg}
        </span>
      )}
    </>
  )
}
