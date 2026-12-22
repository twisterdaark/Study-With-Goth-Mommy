// Saving the exports: PDFs (drawn by lib/printPdf.tsx, loaded only when asked for) and flashcard files, through the
// app's download helper (Claude's save prompt inside Claude, a normal download elsewhere).
import { useSyncExternalStore } from 'react'
import { ankiDeck, quizletText } from './anki'
import { download } from './backup'
import { type ExportData, fileSafe, type PrintDoc } from './exportDoc'
import type { PageFormat } from './printPdf'

export type { PageFormat }

const KEY = 'swgm.exportFormat'
const subs = new Set<() => void>()
export function getFormat(): PageFormat {
  try {
    return localStorage.getItem(KEY) === 'phone' ? 'phone' : 'a4'
  } catch {
    return 'a4'
  }
}
export function setFormat(f: PageFormat) {
  try {
    localStorage.setItem(KEY, f)
  } catch {
    /* private mode: it just isn't remembered */
  }
  subs.forEach((s) => s())
}
/** Paper (A4) or phone-sized pages, remembered on this device. */
export function useFormat(): PageFormat {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    getFormat,
  )
}

export const pdfName = (doc: Pick<PrintDoc, 'course' | 'slug'>, format: PageFormat) =>
  `${fileSafe(doc.course)} - ${doc.slug}${format === 'phone' ? ' (phone)' : ''}.pdf`

/** Makes the PDF and saves it. */
export async function savePdf(doc: PrintDoc, format: PageFormat, onPage?: (done: number, total: number) => void) {
  const { renderPdf } = await import('./printPdf')
  const blob = await renderPdf(doc, format, onPage)
  return download(blob, pdfName(doc, format))
}

/** Saves the Anki file (key terms, and the question bank when asked). */
export async function saveAnki(d: ExportData, bank: boolean) {
  const { text, count } = ankiDeck(d, { bank })
  const r = await download(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${fileSafe(d.course.name)} - Anki${bank ? ' (with questions)' : ''}.txt`)
  return { r, count }
}

export async function saveQuizlet(d: ExportData) {
  const { text, count } = quizletText(d)
  const r = await download(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${fileSafe(d.course.name)} - Quizlet.txt`)
  return { r, count }
}
