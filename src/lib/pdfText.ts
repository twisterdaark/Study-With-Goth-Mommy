// Putting the text of a PDF page back in reading order. Latin PDFs come out fine as they are. Arabic ones often don't:
// the pieces arrive in the order they sit on the page (left to right, sometimes letter by letter), with odd spaces
// inside words, letters in their joined shapes, or letters missing altogether because the font doesn't say what they are.
import { isArabic } from './lang'

/** The parts of a pdf.js text item this needs. */
export interface PdfItem {
  str: string
  width: number
  height?: number
  transform: number[]
  hasEOL?: boolean
}

const AR = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufefc]/
const LATIN = /[A-Za-z\u00c0-\u024f]/
// oxlint-disable-next-line no-control-regex
const JUNK = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\ue000-\uf8ff\ufffd]/g
/** Characters a page shows but the font can't name. */
// oxlint-disable-next-line no-control-regex
const LOST = /[\u0000-\u0008\u000b-\u001f\ue000-\uf8ff\ufffd]/

/** Joined letter shapes back to plain letters, and the "لا" some files turn round at the start of a word. */
export function plainArabic(t: string): string {
  return t
    .replace(/[\ufb50-\ufdff\ufe70-\ufefc]+/g, (c) => c.normalize('NFKC').replace(/ (?=[\u064b-\u0652])/g, ''))
    .replace(/(^|[^\u0621-\u064a])([وفبك]?)ا([اأإآ])ل(?=[\u0621-\u064a])/g, '$1$2ال$3')
    .replace(/\u0640+/g, '')
}

/** Old Arabic files read as Western text ("ÇááÛÉ") come back as Arabic; anything else is left alone. */
export function fixOldArabic(t: string): string {
  const letters = t.match(/[A-Za-z\u00c0-\u00ff]/g)?.length ?? 0
  const high = t.match(/[\u00c0-\u00ff]/g)?.length ?? 0
  if (high < 12 || high / letters < 0.45) return t
  try {
    const dec = new TextDecoder('windows-1256')
    const out = t.replace(/[\u0080-\u00ff]+/g, (s) => dec.decode(Uint8Array.from(s, (c) => c.charCodeAt(0))))
    return isArabic(out) ? out : t
  } catch {
    return t
  }
}

/** Vowel marks no Arabic word can have (ٌ inside a word, a vowel and a sukun on one letter): the file put its marks on
 *  the wrong letters. */
const WRONG_MARKS = /[\u064c\u064d](?=[\u0621-\u064a])|[\u064b-\u0650]\u0652|\u0652[\u064b-\u0650]/
const MARK = /[\u064b-\u0652]/g

const MARKS_ONLY = /^[\u064b-\u0655\u0670]+$/
const TURNED: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«', '<': '>', '>': '<' }

interface Piece {
  s: string
  x: number
  end: number
}

/** Neighbouring pieces as text: a gap is a space, a wide one the next column of a table. */
function joinPieces(ps: Piece[], em: number): string {
  let text = ''
  let prev: Piece | null = null
  for (const p of ps) {
    if (prev) {
      const space = Math.max(prev.x, p.x) - Math.min(prev.end, p.end)
      if (space > 2.5 * em) text += ' | '
      else if (space > 0.16 * em && !/\s$/.test(text) && !/^\s/.test(p.s)) text += ' '
    }
    text += p.s
    prev = p
  }
  return text
}

/** One line of pieces, read from the right, with English words and numbers kept left to right. */
function readLine(ps: Piece[], em: number): string {
  // Vowel marks are drawn over their letters: put each right after the letter it sits on.
  const marks = ps.filter((p) => MARKS_ONLY.test(p.s))
  const base = ps.filter((p) => !MARKS_ONLY.test(p.s)).map((p) => ({ ...p }))
  for (const m of marks) {
    const c = (m.x + m.end) / 2
    const off = (p: Piece) => (c < p.x ? p.x - c : c > p.end ? c - p.end : 0)
    const under = base.reduce<Piece | null>((b, p) => (!b || off(p) < off(b) ? p : b), null)
    if (under && AR.test(under.s) && off(under) < 0.5 * em) under.s += m.s
  }
  const sorted = base.sort((a, b) => b.end - a.end)
  const gap = (a: Piece, b: Piece) => a.x - b.end
  // Runs of Latin words, or digits standing together, read left to right.
  const out: Piece[] = []
  for (let i = 0; i < sorted.length; ) {
    const strong = (p: Piece) => !AR.test(p.s) && /[A-Za-z\u00c0-\u024f0-9%]/.test(p.s)
    if (!strong(sorted[i])) {
      // A bracket on its own is drawn turned round in right-to-left text.
      const p = sorted[i++]
      out.push({ ...p, s: /^[()[\]{}«»<>]+$/.test(p.s) ? p.s.replace(/./g, (c) => TURNED[c] ?? c) : p.s })
      continue
    }
    let end = i
    let latin = LATIN.test(sorted[i].s)
    for (let j = i + 1; j < sorted.length && !AR.test(sorted[j].s); j++) {
      const near = gap(sorted[j - 1], sorted[j]) < 0.15 * em
      if (!near && !(latin && LATIN.test(sorted.slice(j).find((p) => strong(p) || AR.test(p.s))?.s ?? ''))) break
      if (strong(sorted[j])) end = j
      if (LATIN.test(sorted[j].s)) latin = true
    }
    // One piece from here on, so the gaps on both sides of it are the ones on the page.
    const run = sorted.slice(i, end + 1).reverse()
    out.push({ s: joinPieces(run, em), x: run[0].x, end: Math.max(...run.map((p) => p.end)) })
    i = end + 1
  }
  return joinPieces(out, em).replace(/\s+/g, ' ').trim()
}

/** The text of one page. `lost` is the share of its Arabic letters the file can't name (0: all of it was read). */
export function pageText(items: PdfItem[]): { text: string; lost: number } {
  const all = items.map((i) => i.str).join('')
  const arabic = (all.match(new RegExp(AR.source, 'g'))?.length ?? 0) >= Math.max(8, (all.match(new RegExp(LATIN.source, 'g'))?.length ?? 0) * 0.15)
  if (!arabic) {
    let line = ''
    const lines: string[] = []
    for (const it of items) {
      line += it.str
      if (it.hasEOL) {
        lines.push(line.trim())
        line = ''
      } else line += ' '
    }
    if (line.trim()) lines.push(line.trim())
    return { text: fixOldArabic(lines.filter(Boolean).join('\n')), lost: 0 }
  }
  const lines: string[] = []
  let cur: Piece[] = []
  let y = NaN
  let em = 12
  let lost = 0
  let letters = 0
  const flush = () => {
    if (cur.length) lines.push(plainArabic(readLine(cur, em)))
    cur = []
  }
  for (const it of items) {
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || em
    const [x, iy] = [it.transform[4], it.transform[5]]
    if (it.width > 0.12 * size && LOST.test(it.str)) lost += it.str.match(new RegExp(LOST.source, 'g'))!.length
    letters += it.str.match(new RegExp(AR.source, 'g'))?.length ?? 0
    const s = it.str.replace(JUNK, '')
    if (!s.trim()) continue
    if (cur.length && Math.abs(iy - y) > 0.62 * Math.max(size, em)) flush()
    if (!cur.length) {
      y = iy
      em = size
    }
    // Turning a letter and its mark round leaves the mark in front: a word never starts with one.
    cur.push({ s: s.trim().replace(/^([\u064b-\u0652]+)([\u0621-\u064a])/, '$2$1'), x, end: x + it.width })
  }
  flush()
  // In right-to-left text "45%" is drawn with its sign on the left.
  const text = lines.filter(Boolean).join('\n').replace(/(^|[^\d%])%(\d+(?:[.,]\d+)?)(?![\d%])/g, '$1$2%')
  if (WRONG_MARKS.test(text)) {
    // A wrong ending teaches wrong grammar: better none, or for a text that is mostly vowelled, a look at the page itself.
    const plain = text.replace(MARK, '')
    const marks = text.length - plain.length
    return { text: plain, lost: marks > 0.2 * letters ? 1 : lost / Math.max(1, lost + letters) }
  }
  return { text, lost: lost / Math.max(1, lost + letters) }
}
