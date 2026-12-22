// A tiny PDF writer: one JPEG picture per page (the page drawn by the browser, math and all), plus the document's
// title. Enough for crisp printable study sheets without pulling a PDF library into the app. Pure.

export interface PdfPage {
  /** The page as a baseline JPEG. */
  jpeg: Uint8Array
  /** Its size in pixels. */
  px: { w: number; h: number }
  /** The page size in points (1/72 inch). */
  pt: { w: number; h: number }
}

const enc = new TextEncoder()

/** A string for the document info: plain ASCII as (..), anything else as UTF-16 hex with a byte-order mark. */
export function pdfString(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return `(${s.replace(/[\\()]/g, (c) => `\\${c}`)})`
  let hex = 'FEFF'
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()
  return `<${hex}>`
}

const num = (n: number) => (Math.round(n * 100) / 100).toString()

/** PDF date: D:YYYYMMDDHHmmSSZ */
const pdfDate = (t: number) => `D:${new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`

export function buildPdf(pages: PdfPage[], info: { title: string; subject?: string; creator?: string; now?: number }): Uint8Array {
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const put = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x
    chunks.push(b)
    size += b.length
  }
  // object numbers: 1 catalog, 2 pages, 3 info, then 3 per page (page, contents, image)
  const pageObj = (i: number) => 4 + i * 3
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = size
    put(`${n} 0 obj\n`)
    if (typeof body === 'string') put(body)
    else body()
    put('\nendobj\n')
  }
  put('%PDF-1.4\n')
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])) // a comment of high bytes: "this file is binary"
  obj(1, '<< /Type /Catalog /Pages 2 0 R /PageMode /UseNone >>')
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] >>`)
  const now = info.now ?? Date.now()
  obj(
    3,
    `<< /Title ${pdfString(info.title)}${info.subject ? ` /Subject ${pdfString(info.subject)}` : ''} /Creator ${pdfString(info.creator ?? 'Study with Baddies')} /Producer (Study with Baddies) /CreationDate (${pdfDate(now)}) >>`,
  )
  pages.forEach((p, i) => {
    const n = pageObj(i)
    const w = num(p.pt.w)
    const h = num(p.pt.h)
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im${i} ${n + 2} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${n + 1} 0 R >>`)
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im${i} Do Q`
    obj(n + 1, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`)
    obj(n + 2, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${p.px.w} /Height ${p.px.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`)
      put(p.jpeg)
      put('\nendstream')
    })
  })
  const count = 4 + pages.length * 3
  const xref = size
  put(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) put(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

/** Width and height of a JPEG from its SOF marker (null if it isn't one). */
export function jpegSize(b: Uint8Array): { w: number; h: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const m = b[i + 1]
    const len = (b[i + 2] << 8) | b[i + 3]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] }
    i += 2 + len
  }
  return null
}
