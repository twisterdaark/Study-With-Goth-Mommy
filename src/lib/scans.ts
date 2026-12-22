// Scanned PDFs, and Arabic PDFs whose text can't be trusted: inside Claude their pages are read once and kept as text
// notes, so every lesson can use the whole file (a request carries only a few photos).
import { type RunOptions, transcribeImages } from './ai'
import { inClaude } from './claude'
import type { Material } from './db'
import { fileToMaterials, textToMaterial } from './files'

/** The most pages read from one scanned file. */
export const SCAN_PAGES = 60
/** Kept as photos when reading them didn't work out. */
const KEEP_PHOTOS = 20

/** A file as materials, with a scanned one read into text. `note` is something the student should know. */
export async function readFile(
  file: File,
  courseId: string,
  opts?: RunOptions,
  onStep?: (text: string) => void,
): Promise<{ materials: Material[]; note: string }> {
  if (!inClaude) return { materials: await fileToMaterials(file, courseId), note: '' }
  const ms = await fileToMaterials(file, courseId, SCAN_PAGES, (n, total) => onStep?.(`Opening ${file.name}: page ${n} of ${total}`))
  const scan = /\.pdf$/i.test(file.name) && ms.length > 0 && ms.every((m) => m.kind === 'image')
  if (!scan) return { materials: ms, note: '' }
  try {
    const text = await transcribeImages(ms, opts, (done, total) => onStep?.(`Reading ${file.name}: page ${done + 1} of ${total}`))
    if (!text.trim()) throw new Error('nothing was read')
    const note = ms.length >= SCAN_PAGES ? `${file.name} is long: I read its first ${SCAN_PAGES} pages. Split the rest into another file to add it.` : ''
    return { materials: [textToMaterial(file.name, text, courseId)], note }
  } catch (e) {
    if (opts?.signal?.aborted) throw e
    const kept = ms.slice(0, KEEP_PHOTOS)
    return {
      materials: kept,
      note: `${file.name}: I kept ${kept.length} pages as photos because reading them stopped (${e instanceof Error ? e.message : e}). Use “Turn photos into text notes” in Materials to try again.`,
    }
  }
}
