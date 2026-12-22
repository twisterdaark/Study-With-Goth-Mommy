// What goes into the printable exports (cheat sheet, summaries, formula sheet, question bank): each is a list of small
// Markdown blocks ($...$ for math), so the PDF maker can measure them one by one and flow them onto pages and columns
// without cutting a line in half. Pure: no DOM, no AI calls.
import { bareLatex } from './formulas'
import { type Course, type FormulaGroup, type Lesson, type Question, QUESTION_TYPE_LABELS, type Unit } from './db'
import { choiceLetter, choiceText, isArabic } from './lang'
import type { Board, BoardItem } from './schemas'

export type BlockKind =
  | 'unit' // a unit's title
  | 'lesson' // a lesson's title
  | 'sub' // a small heading inside a unit ("Key terms")
  | 'part' // a part of a summary board
  | 'lead' // a unit's or lesson's one-line description
  | 'text' // plain text (what she says)
  | 'point' // one bullet
  | 'term' // a key term and its definition
  | 'formula' // a named formula, written out
  | 'fcard' // a formula sheet entry (formula, symbols, when to use, gotcha)
  | 'tip' // an exam tip or a callout
  | 'example' // a real-life example
  | 'figure' // a diagram or table, as text
  | 'check' // a check question with its answer
  | 'q' // a question bank question
  | 'ans' // its answer in the answer key
  | 'note' // a muted note

export interface PrintBlock {
  kind: BlockKind
  /** Markdown, $...$ / $$...$$ for math. */
  md: string
  /** Never leave it at the bottom of a column on its own (headings). */
  keepNext?: boolean
  /** Starts a new page (the answer key). */
  breakBefore?: boolean
}

export interface PrintDoc {
  /** "Cheat sheet", "Summaries", ... */
  title: string
  course: string
  /** 1 or 2 columns on a paper page (a phone page always has one). */
  columns: 1 | 2
  /** A line under the title on page one. */
  intro: string
  blocks: PrintBlock[]
  /** For the file name. */
  slug: string
  /** Mostly in Arabic: the pages are laid out from the right. */
  rtl?: boolean
}

/** The course data the exports read (the same shape as the course tab's data). */
export interface ExportData {
  course: Course
  units: Unit[]
  lessons: Lesson[]
  questions: Question[]
}

const flat = (t: string) => t.replace(/\s+/g, ' ').trim()

const ARABIC = {
  'Key points': 'أهم النقاط',
  'Key terms': 'المصطلحات',
  Formulas: 'القوانين',
  'Other formulas': 'قوانين أخرى',
  'Unit summary': 'ملخص الوحدة',
  'No summary yet.': 'لا يوجد ملخص بعد.',
  'Whole course': 'المقرر كله',
  'Answer key': 'الإجابات',
  'Cheat sheet': 'ورقة المراجعة',
  Summaries: 'الملخصات',
  'Formula sheet': 'ورقة القوانين',
  'Question bank': 'بنك الأسئلة',
  Example: 'مثال',
  Tip: 'نصيحة',
  Check: 'سؤال',
  Answer: 'الإجابة',
  'Use it when': 'متى نستخدمه',
  'look for': 'الكلمات الدالة',
  'Watch out': 'انتبه',
  'Which one do I use?': 'أي قانون أستخدم؟',
  'back to': 'ثم نعود إلى',
  '(no answer saved)': '(لا توجد إجابة محفوظة)',
  '(no model answer saved)': '(لا توجد إجابة نموذجية)',
  mcq: 'اختيار من متعدد',
  multi: 'أكثر من إجابة صحيحة',
  truefalse: 'صح أم خطأ',
  short: 'إجابة قصيرة',
  essay: 'مقال',
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'صعب',
}
/** One of the sheet's own words, in the language of the text it goes with. */
const word = (en: keyof typeof ARABIC, beside: string) => (isArabic(beside) ? ARABIC[en] : en)
/** The course's language as its units and lessons are written, for the sheet's titles. */
const courseText = (d: { course: Course; units: Unit[]; lessons?: Lesson[] }) =>
  [d.course.name, ...d.units.map((u) => u.title), ...(d.lessons ?? []).map((l) => l.title)].join(' ')
const norm = (s: string) => flat(s).toLowerCase()

/** Display math on its own lines (remark-math wants $$ on separate lines for a block). */
export const displayMath = (latex: string) => `$$\n${bareLatex(latex)}\n$$`

/** Text that goes into a Markdown table cell: no pipes or line breaks. */
const cell = (t: string) => flat(t).replace(/\|/g, '\\|')

/** "a | b | c" rows (the first is the header) as a GFM table. */
export function rowsToTable(rows: string[]): string {
  const split = rows.map((r) => r.split('|').map((c) => c.trim()))
  const n = Math.max(1, ...split.map((r) => r.length))
  const line = (r: string[]) => `| ${Array.from({ length: n }, (_, i) => cell(r[i] ?? '')).join(' | ')} |`
  const [head = [], ...body] = split
  return [line(head), `|${' --- |'.repeat(n)}`, ...body.map(line)].join('\n')
}

/** "parent > child" items under the root (the first item) as a nested list. */
export function treeToList(items: string[]): string {
  let [root = '', ...rest] = items.map(flat)
  // when even the first item is "parent > child", its parent is the root
  if (root.includes('>')) {
    rest = [root, ...rest]
    root = root.split('>')[0].trim()
  }
  const kids = new Map<string, string[]>()
  for (const it of rest) {
    const [p, c] = it.split('>').map((x) => x.trim())
    const parent = c ? p : root
    const child = c ?? p
    if (!child) continue
    kids.set(norm(parent), [...(kids.get(norm(parent)) ?? []), child])
  }
  const out: string[] = []
  const seen = new Set<string>()
  const walk = (name: string, depth: number) => {
    if (seen.has(norm(name)) || depth > 6) return
    seen.add(norm(name))
    out.push(`${'  '.repeat(depth)}- ${depth === 0 ? `**${name}**` : name}`)
    for (const k of kids.get(norm(name)) ?? []) walk(k, depth + 1)
  }
  walk(root, 0)
  // anything whose parent never showed up still gets a line
  for (const [p, ks] of kids) if (!seen.has(p)) for (const k of ks) if (!seen.has(norm(k))) out.push(`- ${k}`)
  return out.join('\n')
}

/** A drawn diagram, written out as text that reads the same way. */
export function diagramText(x: Pick<BoardItem, 'text' | 'layout' | 'items'>): string {
  const items = x.items.map(flat).filter(Boolean)
  // a tree's caption is often its root again: say it once
  const same = x.layout === 'tree' && norm(x.text) === norm(items[0] ?? '')
  const cap = flat(x.text) && !same ? `**${flat(x.text)}**` : ''
  let body: string
  switch (x.layout) {
    case 'flow':
      body = items.join(isArabic(items.join(' ')) ? ' ← ' : ' → ')
      break
    case 'cycle':
      body = items.length ? [...items, `${word('back to', items.join(' '))} ${items[0]}`].join(isArabic(items.join(' ')) ? ' ← ' : ' → ') : ''
      break
    case 'tree':
      body = treeToList(items)
      break
    case 'layers':
      body = items.map((it, i) => `${i + 1}. ${it}`).join('\n')
      break
    case 'timeline':
      body = items
        .map((it) => {
          const i = it.indexOf(':')
          return i > 0 ? `- **${it.slice(0, i).trim()}**: ${it.slice(i + 1).trim()}` : `- ${it}`
        })
        .join('\n')
      break
    case 'compare':
      body = items.length ? rowsToTable(items) : ''
      break
    default:
      body = items.map((it) => `- ${it}`).join('\n')
  }
  return [cap, body].filter(Boolean).join('\n\n')
}

/** A check question with its choices and the answer under it. */
function checkText(x: BoardItem): string {
  const ar = isArabic(`${x.text} ${x.items.join(' ')}`)
  const choices = x.items.map((c, i) => `${choiceLetter(i, ar)}. ${flat(choiceText(c, ar))}`).join('  \n')
  const right = x.answer >= 0 && x.answer < x.items.length ? `${choiceLetter(x.answer, ar)}. ${flat(choiceText(x.items[x.answer], ar))}` : ''
  const ans = right ? `\n\n*${ar ? ARABIC.Answer : 'Answer'}: ${right}.${x.explain.trim() ? ` ${flat(x.explain)}` : ''}*` : ''
  return `**${ar ? ARABIC.Check : 'Check'}:** ${flat(x.text)}${choices ? `\n\n${choices}` : ''}${ans}`
}

/** One board item as a printable block (null for an empty one). */
export function itemBlock(x: BoardItem): PrintBlock | null {
  const text = x.text.trim()
  switch (x.kind) {
    case 'heading':
      return text ? { kind: 'point', md: `**${flat(text)}**` } : null
    case 'point':
      return text ? { kind: 'point', md: `- ${flat(text)}` } : null
    case 'formula':
      return text ? { kind: 'formula', md: displayMath(text) } : null
    case 'diagram': {
      const md = diagramText(x)
      return md ? { kind: 'figure', md } : null
    }
    case 'table': {
      const rows = x.items.filter((r) => r.trim())
      if (!rows.length) return text ? { kind: 'point', md: `- ${flat(text)}` } : null
      return { kind: 'figure', md: [text ? `**${flat(text)}**` : '', rowsToTable(rows)].filter(Boolean).join('\n\n') }
    }
    case 'example':
      return text ? { kind: 'example', md: `*${word('Example', text)}:* ${flat(text)}` } : null
    case 'tip':
      return text ? { kind: 'tip', md: `**${word('Tip', text)}:** ${flat(text)}` } : null
    case 'question':
      return text ? { kind: 'check', md: checkText(x) } : null
  }
  return null
}

/** A summary board as readable notes: each part's title, then what she says and what she writes, step by step. */
export function boardBlocks(board: Board, opts: { say?: boolean } = {}): PrintBlock[] {
  const say = opts.say ?? true
  const out: PrintBlock[] = []
  for (const pt of board.parts) {
    if (flat(pt.title)) out.push({ kind: 'part', md: `#### ${flat(pt.title)}`, keepNext: true })
    for (const st of pt.steps) {
      if (say && flat(st.say)) out.push({ kind: 'text', md: flat(st.say) })
      for (const x of st.board) {
        const b = itemBlock(x)
        if (b) out.push(b)
      }
    }
  }
  return out
}

const unitHead = (u: Unit, i: number): PrintBlock => ({ kind: 'unit', md: `## ${i + 1}. ${flat(u.title)}`, keepNext: true })
const sub = (t: string): PrintBlock => ({ kind: 'sub', md: `### ${t}`, keepNext: true })
const lessonsOf = (d: ExportData, u: Unit) => d.lessons.filter((l) => l.unitId === u.id).sort((a, b) => a.order - b.order)
const sortedUnits = (d: ExportData) => [...d.units].sort((a, b) => a.order - b.order)

/** Each term once (first definition wins), in lesson order. */
export function uniqueTerms(lessons: Lesson[]) {
  const seen = new Set<string>()
  return lessons.flatMap((l) => l.keyTerms).filter((t) => t.term.trim() && !seen.has(norm(t.term)) && !!seen.add(norm(t.term)))
}

/** The key points of a unit: its summary board's notes and tips when it's made, else each lesson's summary board, else
 *  each lesson's one-line description. At most `max`. */
export function unitPoints(unit: Unit, lessons: Lesson[], max = 14): string[] {
  const fromBoard = (b: Board) =>
    b.parts
      .flatMap((p) => p.steps.flatMap((s) => s.board))
      .filter((x) => x.kind === 'point' || x.kind === 'tip')
      .map((x) => (x.kind === 'tip' ? `**${word('Tip', x.text)}:** ${flat(x.text)}` : flat(x.text)))
      .filter(Boolean)
  let pts: string[]
  if (unit.recap) pts = fromBoard(unit.recap)
  else
    pts = lessons.flatMap((l) => {
      const own = l.quick ? fromBoard(l.quick).slice(0, 4) : []
      if (own.length) return own
      return flat(l.summary) ? [`**${flat(l.title)}:** ${flat(l.summary)}`] : [`**${flat(l.title)}**`]
    })
  const seen = new Set<string>()
  return pts.filter((p) => !seen.has(norm(p)) && !!seen.add(norm(p))).slice(0, max)
}

/** The formulas a unit's boards write down (when there's no formula sheet), each once. */
export function boardFormulas(unit: Unit, lessons: Lesson[], max = 10): string[] {
  const boards = [unit.recap, ...lessons.flatMap((l) => [l.quick, l.board])].filter((b): b is Board => !!b)
  const seen = new Set<string>()
  return boards
    .flatMap((b) => b.parts.flatMap((p) => p.steps.flatMap((s) => s.board)))
    .filter((x) => x.kind === 'formula' && x.text.trim())
    .map((x) => bareLatex(x.text))
    .filter((t) => !seen.has(t.replace(/\s+/g, '')) && !!seen.add(t.replace(/\s+/g, '')))
    .slice(0, max)
}

const sheetFormula = (name: string, latex: string): PrintBlock => ({
  kind: 'formula',
  md: `${name ? `**${flat(name)}**\n\n` : ''}${displayMath(latex)}`,
})

const today = (now: number, arabic = false) => new Date(now).toLocaleDateString(arabic ? 'ar-EG-u-nu-latn' : undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Safe for a file name. */
export const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'course'

/** (a) Every unit's key points, key terms and formulas, compact, two columns. */
export function cheatSheetDoc(d: ExportData, now = Date.now()): PrintDoc {
  const blocks: PrintBlock[] = []
  const all = courseText(d)
  const groups = d.course.formulaSheet?.groups ?? []
  const unitIds = new Set(d.units.map((u) => u.id))
  sortedUnits(d).forEach((u, i) => {
    const ls = lessonsOf(d, u)
    blocks.push(unitHead(u, i))
    const pts = unitPoints(u, ls)
    if (pts.length) {
      blocks.push(sub(word('Key points', all)))
      for (const p of pts) blocks.push({ kind: 'point', md: `- ${p}` })
    }
    const terms = uniqueTerms(ls)
    if (terms.length) {
      blocks.push(sub(word('Key terms', all)))
      for (const t of terms) blocks.push({ kind: 'term', md: `**${flat(t.term)}**: ${flat(t.definition)}` })
    }
    const mine = groups.filter((g) => g.unitId === u.id).flatMap((g) => g.formulas)
    const fs = mine.length ? mine.map((f) => sheetFormula(f.name, f.latex)) : boardFormulas(u, ls).map((t) => sheetFormula('', t))
    if (fs.length) {
      blocks.push(sub(word('Formulas', all)))
      blocks.push(...fs)
    }
  })
  const loose = groups.filter((g) => !g.unitId || !unitIds.has(g.unitId))
  if (loose.length) {
    blocks.push({ kind: 'unit', md: `## ${word('Other formulas', all)}`, keepNext: true })
    for (const g of loose) {
      blocks.push(sub(flat(g.topic)))
      for (const f of g.formulas) blocks.push(sheetFormula(f.name, f.latex))
    }
  }
  return {
    title: word('Cheat sheet', all),
    rtl: isArabic(all),
    course: d.course.name,
    columns: 2,
    intro: isArabic(all) ? `أهم النقاط والمصطلحات والقوانين في كل وحدة · ${today(now, true)}` : `Key points, key terms and formulas of every unit · ${today(now)}`,
    blocks,
    slug: 'cheat sheet',
  }
}

/** How many of the summaries are made, out of how many. */
export function summaryCounts(d: ExportData) {
  return {
    lessons: d.lessons.length,
    lessonsMade: d.lessons.filter((l) => !!l.quick).length,
    units: d.units.length,
    unitsMade: d.units.filter((u) => !!u.recap).length,
  }
}

/** (b) Each unit's summary and each lesson's quick summary as notes (the short description where one isn't made). */
export function summariesDoc(d: ExportData, now = Date.now()): PrintDoc {
  const all = courseText(d)
  const blocks: PrintBlock[] = []
  sortedUnits(d).forEach((u, i) => {
    blocks.push(unitHead(u, i))
    if (u.recap) {
      blocks.push(sub(word('Unit summary', all)))
      blocks.push(...boardBlocks(u.recap))
    } else if (flat(u.summary)) blocks.push({ kind: 'lead', md: flat(u.summary) })
    lessonsOf(d, u).forEach((l, j) => {
      blocks.push({ kind: 'lesson', md: `### ${i + 1}.${j + 1} ${flat(l.title)}`, keepNext: true })
      if (l.quick) blocks.push(...boardBlocks(l.quick))
      else {
        if (flat(l.summary)) blocks.push({ kind: 'lead', md: flat(l.summary) })
        for (const t of l.keyTerms.filter((t) => t.term.trim())) blocks.push({ kind: 'term', md: `**${flat(t.term)}**: ${flat(t.definition)}` })
        if (!flat(l.summary) && !l.keyTerms.length) blocks.push({ kind: 'note', md: `*${word('No summary yet.', all)}*` })
      }
    })
  })
  const c = summaryCounts(d)
  const missing = c.lessons - c.lessonsMade
  return {
    title: word('Summaries', all),
    rtl: isArabic(all),
    course: d.course.name,
    columns: 1,
    intro: isArabic(all) ? `كل وحدة وكل درس باختصار · ${today(now, true)}` : `Every unit and lesson in short · ${today(now)}${missing ? ` · ${missing} lesson${missing === 1 ? '' : 's'} without a quick summary yet show${missing === 1 ? 's' : ''} its description` : ''}`,
    blocks,
    slug: 'summaries',
  }
}

/** A formula sheet entry: the formula, its symbols, when to use it, the classic mistake and an example. */
export function formulaCard(f: FormulaGroup['formulas'][number]): string {
  const out = [`**${flat(f.name)}**`, displayMath(f.latex)]
  if (f.symbols.length) out.push(f.symbols.map((s) => `$${bareLatex(s.symbol)}$ ${flat(s.meaning)}${s.units ? ` (${flat(s.units)})` : ''}`).join(' · '))
  if (flat(f.whenToUse)) out.push(`**${word('Use it when', f.whenToUse)}:** ${flat(f.whenToUse)}${f.cues.length ? ` (${word('look for', f.whenToUse)}${isArabic(f.whenToUse) ? ':' : ''} ${f.cues.map((c) => `“${flat(c)}”`).join(', ')})` : ''}`)
  if (flat(f.gotcha)) out.push(`**${word('Watch out', f.gotcha)}:** ${flat(f.gotcha)}`)
  if (flat(f.example)) out.push(`**${word('Example', f.example)}:** ${flat(f.example)}`)
  return out.join('\n\n')
}

/** (c) The formula sheet alone (null when it isn't made or is empty). */
export function formulasDoc(d: Pick<ExportData, 'course' | 'units'>, now = Date.now()): PrintDoc | null {
  const groups = d.course.formulaSheet?.groups ?? []
  if (!groups.some((g) => g.formulas.length)) return null
  const all = courseText(d)
  const order = new Map(d.units.map((u) => [u.id, u.order]))
  const sorted = [...groups].sort((a, b) => (order.get(a.unitId ?? '') ?? 1e9) - (order.get(b.unitId ?? '') ?? 1e9))
  const blocks: PrintBlock[] = []
  for (const g of sorted) {
    if (!g.formulas.length) continue
    blocks.push({ kind: 'unit', md: `## ${flat(g.topic)}`, keepNext: true })
    if (flat(g.whichOne)) blocks.push({ kind: 'tip', md: `**${word('Which one do I use?', g.whichOne)}** ${flat(g.whichOne)}` })
    for (const f of g.formulas) blocks.push({ kind: 'fcard', md: formulaCard(f) })
  }
  const n = groups.reduce((s, g) => s + g.formulas.length, 0)
  return { title: word('Formula sheet', all), rtl: isArabic(all), course: d.course.name, columns: 2, intro: isArabic(all) ? `عدد القوانين: ${n} · ${today(now, true)}` : `${n} formula${n === 1 ? '' : 's'} · ${today(now)}`, blocks, slug: 'formula sheet' }
}

/** A question as printed: its number, type and difficulty, the question, then its choices. */
export function questionMd(q: Question, n: number): string {
  const head = `**${n}.** ${q.prompt.trim()}`
  const ar = isArabic(q.prompt)
  const tag = `*${ar ? ARABIC[q.type] : QUESTION_TYPE_LABELS[q.type]} · ${word(q.difficulty, q.prompt)}*`
  const choices = q.choices.map((c, i) => `${choiceLetter(i, ar)}. ${choiceText(c.trim(), ar)}`).join('  \n')
  return [head, choices, tag].filter(Boolean).join('\n\n')
}

/** Its answer for the answer key. */
export function answerMd(q: Question, n: number): string {
  const out: string[] = []
  const ar = isArabic(q.prompt)
  if (q.choices.length) {
    const right = q.correct.filter((i) => i >= 0 && i < q.choices.length)
    out.push(`**${n}.** ${right.map((i) => `${choiceLetter(i, ar)}. ${choiceText(q.choices[i].trim(), ar)}`).join(' · ') || word('(no answer saved)', q.prompt)}`)
  } else out.push(`**${n}.** ${q.modelAnswer.trim() || word('(no model answer saved)', q.prompt)}`)
  if (!q.choices.length && q.rubric.length) out.push(q.rubric.map((r) => `- ${flat(r)}`).join('\n'))
  if (q.explanation.trim()) out.push(`*${flat(q.explanation)}*`)
  return out.join('\n\n')
}

/** (d) The question bank, grouped by unit, with the answer key at the end. */
export function bankDoc(d: ExportData, now = Date.now()): PrintDoc | null {
  if (!d.questions.length) return null
  const all = courseText(d)
  const units = sortedUnits(d)
  const byUnit = new Map<string, Question[]>()
  for (const q of d.questions) {
    const k = q.unitId && units.some((u) => u.id === q.unitId) ? q.unitId : ''
    byUnit.set(k, [...(byUnit.get(k) ?? []), q])
  }
  const sections: [string, Question[]][] = [
    ...units.map((u, i): [string, Question[]] => [`${i + 1}. ${flat(u.title)}`, byUnit.get(u.id) ?? []]),
    [word('Whole course', all), byUnit.get('') ?? []],
  ].filter(([, qs]) => qs.length) as [string, Question[]][]
  const blocks: PrintBlock[] = []
  const order: Question[] = []
  for (const [title, qs] of sections) {
    blocks.push({ kind: 'unit', md: `## ${title}`, keepNext: true })
    for (const q of qs) {
      order.push(q)
      blocks.push({ kind: 'q', md: questionMd(q, order.length) })
    }
  }
  blocks.push({ kind: 'unit', md: `## ${word('Answer key', all)}`, keepNext: true, breakBefore: true })
  order.forEach((q, i) => blocks.push({ kind: 'ans', md: answerMd(q, i + 1) }))
  return {
    title: word('Question bank', all),
    rtl: isArabic(all),
    course: d.course.name,
    columns: 1,
    intro: isArabic(all) ? `عدد الأسئلة: ${order.length}، والإجابات في آخر الملف · ${today(now, true)}` : `${order.length} question${order.length === 1 ? '' : 's'}, answers at the end · ${today(now)}`,
    blocks,
    slug: 'question bank',
  }
}

// ---------- flowing blocks onto pages ----------

export interface Flow {
  /** Height of each block (in the column's width). */
  heights: number[]
  keepNext?: boolean[]
  breakBefore?: boolean[]
  /** Height of a column, and of a column on page one (under the title). */
  colH: number
  firstColH?: number
  cols: number
}

/**
 * Lays blocks into columns and pages in order, without splitting one: a block that doesn't fit goes to the next column,
 * a heading is never left at the foot of a column (it moves on with the block after it), and `breakBefore` starts a new
 * page. A block taller than a whole column gets a column of its own. Returns pages -> columns -> block indexes.
 */
export function paginate(f: Flow): number[][][] {
  const { heights, cols } = f
  const pages: number[][][] = []
  let page: number[][] = [[]]
  let used = 0
  const cap = () => (pages.length === 0 ? (f.firstColH ?? f.colH) : f.colH)
  const nextCol = () => {
    if (page.length < cols) page.push([])
    else {
      pages.push(page)
      page = [[]]
    }
    used = 0
  }
  const nextPage = () => {
    pages.push(page)
    page = [[]]
    used = 0
  }
  const col = () => page[page.length - 1]
  for (let i = 0; i < heights.length; i++) {
    if (f.breakBefore?.[i] && (page.length > 1 || col().length)) nextPage()
    // a heading takes the block after it along
    let need = heights[i]
    if (f.keepNext?.[i]) {
      let j = i
      while (f.keepNext?.[j] && j + 1 < heights.length && !f.breakBefore?.[j + 1]) need += heights[++j]
    }
    const room = cap()
    if (col().length && used + Math.min(need, room) > room) nextCol()
    col().push(i)
    used += heights[i]
  }
  if (page.some((c) => c.length) || !pages.length) pages.push(page)
  return pages
}
