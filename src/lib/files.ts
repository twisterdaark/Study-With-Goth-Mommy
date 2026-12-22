import JSZip from 'jszip'
import { type Material, uid } from './db'
import { isArabic } from './lang'
import { pageText, type PdfItem } from './pdfText'

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'tex', 'rtf', 'html', 'htm', 'xml', 'py', 'js', 'ts', 'java', 'c', 'cpp', 'r', 'sql']

export const ACCEPT =
  '.pdf,.pptx,.docx,.png,.jpg,.jpeg,.gif,.webp,' + TEXT_EXT.map((e) => '.' + e).join(',')

/** Biggest request the API takes is 32 MB; leave room for the prompt. */
export const MAX_TOTAL_BYTES = 28 * 1024 * 1024

function ext(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/** Pulls slide text and speaker notes out of a .pptx, in slide order. */
export async function pptxToText(buf: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf)
  const slideNum = (p: string) => Number(p.match(/(\d+)\.xml$/)?.[1] ?? 0)
  const slides = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => slideNum(a) - slideNum(b))
  const out: string[] = []
  for (const path of slides) {
    const n = slideNum(path)
    const xml = await zip.file(path)!.async('string')
    const text = xmlRuns(xml)
    let notes = ''
    const notesFile = zip.file(`ppt/notesSlides/notesSlide${n}.xml`)
    if (notesFile) notes = xmlRuns(await notesFile.async('string'))
    out.push(`--- Slide ${n} ---\n${text}${notes ? `\n[Speaker notes] ${notes}` : ''}`)
  }
  return out.join('\n\n')
}

/** Joins <a:t> runs, starting a new line at each paragraph. */
function xmlRuns(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const paras = Array.from(doc.getElementsByTagNameNS('*', 'p'))
  const lines = paras
    .map((p) =>
      Array.from(p.getElementsByTagNameNS('*', 't'))
        .map((t) => t.textContent ?? '')
        .join(''),
    )
    .map((l) => l.trim())
    .filter(Boolean)
  return lines.join('\n')
}

async function docxToText(buf: ArrayBuffer): Promise<string> {
  const mammoth = await import('mammoth')
  const res = await mammoth.extractRawText({ arrayBuffer: buf })
  return res.value
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body.textContent ?? ''
}

/** Shrinks big photos so they fit the API's per-image limit and cost less. */
async function downscaleImage(file: File): Promise<{ data: string; mediaType: string; bytes: number }> {
  const maxEdge = 2000
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size < 3.5 * 1024 * 1024) {
    const buf = await file.arrayBuffer()
    return { data: toBase64(buf), mediaType: file.type, bytes: file.size }
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.85))
  const buf = await blob.arrayBuffer()
  return { data: toBase64(buf), mediaType: 'image/jpeg', bytes: blob.size }
}

async function loadPdf(buf: ArrayBuffer) {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  return pdfjs.getDocument({ data: new Uint8Array(buf) }).promise
}

/** Text of every page, with page markers, so lessons can follow the slides. `lost` is the share of its Arabic letters
 *  the file can't name (some Arabic PDFs only hold pictures of the letters). */
export async function pdfToText(buf: ArrayBuffer): Promise<{ text: string; pages: number; lost: number }> {
  const doc = await loadPdf(buf)
  const out: string[] = []
  let lost = 0
  let arabic = 0
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const tc = await page.getTextContent()
    const items = (tc.items as Partial<PdfItem>[]).filter((it): it is PdfItem => typeof it.str === 'string')
    const r = pageText(items)
    if (isArabic(r.text)) {
      arabic++
      lost += r.lost
    }
    out.push(`--- Page ${i} ---\n${r.text}`)
  }
  return { text: out.join('\n\n'), pages: doc.numPages, lost: arabic ? lost / arabic : 0 }
}

/** A PDF whose text can't be used: scanned pages, or Arabic with letters missing. Its pages are read as photos. */
export function unreadablePdf({ text, pages, lost }: { text: string; pages: number; lost: number }): boolean {
  const letters = text.replace(/--- Page \d+ ---/g, '').replace(/\s/g, '').length
  return pages > 0 && (letters / pages < 40 || lost > 0.04)
}

/** Text files come in UTF-8, UTF-16 or, for older Arabic ones, Windows-1256. */
export function decodeText(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    const ar = new TextDecoder('windows-1256').decode(buf)
    return isArabic(ar) ? ar : new TextDecoder('utf-8').decode(buf)
  }
}

/** Renders the first pages of a scanned PDF as JPEG photos, for PDFs with no text layer. */
export async function pdfToImages(buf: ArrayBuffer, maxPages = 20, onPage?: (n: number, total: number) => void): Promise<Blob[]> {
  const doc = await loadPdf(buf)
  const blobs: Blob[] = []
  const total = Math.min(doc.numPages, maxPages)
  for (let i = 1; i <= total; i++) {
    onPage?.(i, total)
    const page = await doc.getPage(i)
    const vp0 = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: Math.min(2, 1600 / Math.max(vp0.width, vp0.height)) })
    const canvas = document.createElement('canvas')
    canvas.width = vp.width
    canvas.height = vp.height
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp }).promise
    blobs.push(await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.85)))
    // Give the memory back right away: a long scan is dozens of these, and phones run out.
    canvas.width = canvas.height = 0
    page.cleanup()
  }
  return blobs
}

export function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/** One file becomes one material, except a scanned PDF (or one whose Arabic can't be read), which becomes one photo per
 *  page, up to `maxPages`. */
export async function fileToMaterials(file: File, courseId: string, maxPages = 20, onPage?: (n: number, total: number) => void): Promise<Material[]> {
  const e = ext(file.name)
  if (e === 'pdf' || file.type === 'application/pdf') {
    const buf = await file.arrayBuffer()
    const read = await pdfToText(buf.slice(0))
    const { text } = read
    if (unreadablePdf(read)) {
      // No text layer to trust: keep the pages as photos Claude can read.
      const imgs = await pdfToImages(buf.slice(0), maxPages, onPage)
      const out: Material[] = []
      for (const [i, b] of imgs.entries()) {
        out.push({
          id: uid(), courseId, name: `${file.name} · page ${i + 1}`, kind: 'image', mediaType: 'image/jpeg',
          data: toBase64(await b.arrayBuffer()), bytes: b.size, included: true, addedAt: Date.now() + i,
        })
      }
      return out
    }
    return [{ id: uid(), courseId, name: file.name, kind: 'pdf', mediaType: 'application/pdf', data: toBase64(buf), text, bytes: file.size, included: true, addedAt: Date.now() }]
  }
  return [await fileToMaterial(file, courseId)]
}

/** Plain text of a document attached in chat (PDF, PPTX, DOCX or text). Images return null. */
export async function fileToText(file: File): Promise<string | null> {
  const e = ext(file.name)
  if (IMAGE_TYPES.includes(file.type)) return null
  if (e === 'pdf' || file.type === 'application/pdf') {
    const read = await pdfToText(await file.arrayBuffer())
    // Nothing usable: the caller sends its pages as photos instead.
    return unreadablePdf(read) ? '' : read.text
  }
  const m = await fileToMaterial(file, '')
  return m.data
}

export const isImageFile = (f: File) => IMAGE_TYPES.includes(f.type)

export async function fileToMaterial(file: File, courseId: string): Promise<Material> {
  const e = ext(file.name)
  const base = { id: uid(), courseId, name: file.name, included: true, addedAt: Date.now() }

  if (IMAGE_TYPES.includes(file.type)) {
    const img = await downscaleImage(file)
    return { ...base, kind: 'image', ...img }
  }
  let text: string
  if (e === 'pptx') text = await pptxToText(await file.arrayBuffer())
  else if (e === 'docx') text = await docxToText(await file.arrayBuffer())
  else if (e === 'html' || e === 'htm') text = htmlToText(decodeText(await file.arrayBuffer()))
  else if (TEXT_EXT.includes(e) || file.type.startsWith('text/')) text = decodeText(await file.arrayBuffer())
  else throw new Error(`${file.name}: this file type isn't supported. Try PDF, PPTX, DOCX, images or text.`)

  if (!text.trim()) throw new Error(`${file.name}: no text could be read from this file.`)
  return { ...base, kind: 'text', mediaType: 'text/plain', data: text, bytes: new Blob([text]).size }
}

export function textToMaterial(name: string, text: string, courseId: string): Material {
  return {
    id: uid(),
    courseId,
    name: name || 'Pasted notes',
    kind: 'text',
    mediaType: 'text/plain',
    data: text,
    bytes: new Blob([text]).size,
    included: true,
    addedAt: Date.now(),
  }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
