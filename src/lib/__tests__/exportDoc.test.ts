import { describe, expect, it } from 'vitest'
import { ankiDeck, ankiField, ankiTag, quizletText, tagPart } from '../anki'
import type { Course, Lesson, Question, Unit } from '../db'
import {
  bankDoc,
  boardBlocks,
  cheatSheetDoc,
  diagramText,
  type ExportData,
  fileSafe,
  formulasDoc,
  paginate,
  rowsToTable,
  summariesDoc,
  treeToList,
  unitPoints,
} from '../exportDoc'
import { buildPdf, jpegSize, pdfString } from '../pdfWriter'
import type { Board, BoardItem } from '../schemas'

const it_ = (kind: BoardItem['kind'], text: string, extra: Partial<BoardItem> = {}): BoardItem => ({ kind, text, layout: 'none', items: [], answer: -1, explain: '', ...extra })

const board: Board = {
  parts: [
    {
      title: 'The idea',
      steps: [
        { say: 'Logs turn products into sums.', board: [it_('point', 'Magnitude in **dB**'), it_('formula', '$$|G|_{dB} = 20\\log_{10}|G|$$')] },
        { say: 'Check.', board: [it_('question', 'Slope of one pole?', { items: ['+20', '-20'], answer: 1, explain: 'It bends down.' })] },
        { say: '', board: [it_('tip', 'Corner is 3 dB down.'), it_('example', 'A dam.')] },
      ],
    },
  ],
}

const course: Course = { id: 'c1', name: 'Bode: Plots', description: '', overview: '', createdAt: 0, updatedAt: 0 }
const units: Unit[] = [
  { id: 'u2', courseId: 'c1', order: 1, title: 'Margins', summary: 'Gain and phase margin', objectives: [] },
  { id: 'u1', courseId: 'c1', order: 0, title: 'Basics', summary: 'What it shows', objectives: [], recap: board },
]
const lesson = (id: string, unitId: string, order: number, extra: Partial<Lesson> = {}): Lesson => ({
  id,
  courseId: 'c1',
  unitId,
  order,
  title: `Lesson ${id}`,
  summary: `About ${id}`,
  content: '',
  keyTerms: [],
  generatedAt: null,
  completedAt: null,
  ...extra,
})
const lessons: Lesson[] = [
  lesson('a', 'u1', 0, { keyTerms: [{ term: 'Decibel', definition: 'Gain as $20\\log_{10}|G|$' }, { term: 'decibel', definition: 'dupe' }] }),
  lesson('b', 'u2', 0, { keyTerms: [{ term: 'Phase margin', definition: 'Extra lag, "safe" <before> unstable\tok' }], quick: board }),
  lesson('c', 'u2', 1),
]
const q = (id: string, extra: Partial<Question>): Question => ({
  id,
  courseId: 'c1',
  unitId: 'u1',
  lessonId: null,
  type: 'mcq',
  difficulty: 'easy',
  prompt: `Question ${id}?`,
  choices: ['One', 'Two', 'Three'],
  correct: [1],
  explanation: 'Because.',
  modelAnswer: '',
  rubric: [],
  source: 'bank',
  starred: false,
  createdAt: 0,
  ...extra,
})
const questions = [q('q1', {}), q('q2', { unitId: null, type: 'short', choices: [], correct: [], modelAnswer: 'The answer', rubric: ['Point one'] })]
const data: ExportData = {
  course: {
    ...course,
    formulaSheet: {
      madeAt: 0,
      groups: [
        { topic: 'Decibels', unitId: 'u1', whichOne: 'Power? 10 log.', formulas: [{ name: 'Gain', latex: '$G_{dB}=20\\log G$', symbols: [{ symbol: 'G', meaning: 'gain', units: '' }], whenToUse: 'Gain to dB', cues: ['in dB'], gotcha: 'Not 10', example: '$10 \\to 20$ dB' }] },
        { topic: 'Loose', unitId: null, whichOne: '', formulas: [{ name: 'PM', latex: 'PM = 180 + \\angle G', symbols: [], whenToUse: '', cues: [], gotcha: '', example: '' }] },
      ],
    },
  },
  units,
  lessons,
  questions,
}

describe('board as notes', () => {
  it('writes each item as a block, math as display math, the check with its answer', () => {
    const b = boardBlocks(board)
    expect(b[0]).toMatchObject({ kind: 'part', md: '#### The idea', keepNext: true })
    expect(b.map((x) => x.kind)).toEqual(['part', 'text', 'point', 'formula', 'text', 'check', 'tip', 'example'])
    expect(b.find((x) => x.kind === 'formula')!.md).toBe('$$\n|G|_{dB} = 20\\log_{10}|G|\n$$')
    expect(b.find((x) => x.kind === 'check')!.md).toContain('*Answer: B. -20. It bends down.*')
    expect(boardBlocks(board, { say: false }).some((x) => x.kind === 'text')).toBe(false)
  })
  it('writes diagrams the way they read', () => {
    expect(diagramText(it_('diagram', 'Steps', { layout: 'flow', items: ['A', 'B', 'C'] }))).toBe('**Steps**\n\nA → B → C')
    expect(diagramText(it_('diagram', '', { layout: 'cycle', items: ['A', 'B'] }))).toBe('A → B → back to A')
    expect(treeToList(['Cell', 'Cell > Nucleus', 'Nucleus > DNA', 'Cell > Ribosome'])).toBe('- **Cell**\n  - Nucleus\n    - DNA\n  - Ribosome')
    expect(treeToList(['Cell > Nucleus', 'Cell > Ribosome'])).toBe('- **Cell**\n  - Nucleus\n  - Ribosome')
    // a tree whose caption is its root says it once
    expect(diagramText(it_('diagram', 'Cell', { layout: 'tree', items: ['Cell', 'Cell > Nucleus'] }))).toBe('- **Cell**\n  - Nucleus')
    expect(rowsToTable(['A | B', '1 | 2 | 3'])).toBe('| A | B |  |\n| --- | --- | --- |\n| 1 | 2 | 3 |')
  })
})

describe('the printable documents', () => {
  it('cheat sheet: units in order, key points, each term once, the unit formulas and the loose ones last', () => {
    const d = cheatSheetDoc(data, 0)
    expect(d.columns).toBe(2)
    const md = d.blocks.map((b) => b.md)
    expect(md[0]).toBe('## 1. Basics')
    expect(md).toContain('## 2. Margins')
    expect(md.filter((m) => m.startsWith('**Decibel**'))).toHaveLength(1)
    expect(md.some((m) => m.includes('G_{dB}=20\\log G'))).toBe(true)
    expect(md.indexOf('## Other formulas')).toBeGreaterThan(md.indexOf('## 2. Margins'))
    expect(d.blocks.filter((b) => b.kind === 'unit' || b.kind === 'sub').every((b) => b.keepNext)).toBe(true)
  })
  it('key points come from the unit summary, else lesson summaries, else descriptions', () => {
    expect(unitPoints(units[1], [lessons[0]])).toEqual(['Magnitude in **dB**', '**Tip:** Corner is 3 dB down.'])
    expect(unitPoints(units[0], [lessons[1], lessons[2]])).toEqual(['Magnitude in **dB**', '**Tip:** Corner is 3 dB down.', '**Lesson c:** About c'])
  })
  it('summaries: the made ones as notes, the rest as their description', () => {
    const d = summariesDoc(data, 0)
    const md = d.blocks.map((b) => b.md)
    expect(md).toContain('### 2.1 Lesson b')
    expect(md).toContain('About c')
    expect(d.intro).toContain('2 lessons without a quick summary')
  })
  it('formula sheet: null when there is none; groups in unit order', () => {
    expect(formulasDoc({ course, units })).toBeNull()
    const d = formulasDoc(data, 0)!
    expect(d.blocks[0].md).toBe('## Decibels')
    expect(d.blocks[1]).toMatchObject({ kind: 'tip' })
    expect(d.blocks[2].md).toContain('**Use it when:** Gain to dB (look for “in dB”)')
  })
  it('question bank: grouped by unit, numbered, answers after a page break', () => {
    expect(bankDoc({ ...data, questions: [] })).toBeNull()
    const d = bankDoc(data, 0)!
    const key = d.blocks.findIndex((b) => b.md === '## Answer key')
    expect(d.blocks[key].breakBefore).toBe(true)
    expect(d.blocks[1].md).toContain('**1.** Question q1?')
    expect(d.blocks[1].md).toContain('B. Two')
    expect(d.blocks.map((b) => b.md)).toContain('## Whole course')
    expect(d.blocks[key + 1].md).toBe('**1.** B. Two\n\n*Because.*')
    expect(d.blocks[key + 2].md).toBe('**2.** The answer\n\n- Point one\n\n*Because.*')
  })
  it('file names are safe', () => {
    expect(fileSafe('Bode: Plots / 2?')).toBe('Bode Plots 2')
  })
})

describe('paginate', () => {
  it('fills a column, then the next, then a new page', () => {
    expect(paginate({ heights: [40, 40, 40, 40, 40], colH: 100, cols: 2 })).toEqual([[[0, 1], [2, 3]], [[4]]])
  })
  it('keeps a heading with the block after it, and breaks before when asked', () => {
    expect(paginate({ heights: [60, 20, 30], keepNext: [false, true, false], colH: 100, cols: 1 })).toEqual([[[0]], [[1, 2]]])
    expect(paginate({ heights: [10, 10], breakBefore: [false, true], colH: 100, cols: 2 })).toEqual([[[0]], [[1]]])
  })
  it('gives page one its shorter columns, and an oversize block a column of its own', () => {
    expect(paginate({ heights: [50, 50], colH: 100, firstColH: 60, cols: 1 })).toEqual([[[0]], [[1]]])
    expect(paginate({ heights: [10, 300, 10], colH: 100, cols: 1 })).toEqual([[[0]], [[1]], [[2]]])
  })
})

describe('anki', () => {
  it('fields are HTML with math for MathJax, never a tab or newline', () => {
    expect(ankiField('Gain as $20\\log_{10}|G|$ and **bold**\nnext')).toBe('Gain as \\(20\\log_{10}|G|\\) and <b>bold</b><br>next')
    expect(ankiField('$$a<b$$ "q"\tx')).toBe('\\[a&lt;b\\] &quot;q&quot; x')
    expect(ankiField('costs $5 and $10')).toBe('costs $5 and $10')
  })
  it('tags have no spaces and keep the tree', () => {
    expect(ankiTag('Bode: Plots::01 Basics')).toBe('Bode_Plots::01_Basics')
    expect(tagPart('  ')).toBe('untitled')
    expect(tagPart('Calc I (Limits) & more')).toBe('Calc_I_Limits_&_more')
  })
  it('the file: header lines, three tab-separated fields a row, terms once, the bank when asked', () => {
    const { text, count } = ankiDeck(data)
    const lines = text.trim().split('\n')
    expect(lines.slice(0, 5)).toEqual(['#separator:tab', '#html:true', '#notetype:Basic', '#deck:Bode: Plots', '#tags column:3'])
    expect(count).toBe(2)
    const rows = lines.slice(5)
    expect(rows.every((r) => r.split('\t').length === 3)).toBe(true)
    expect(rows[0].split('\t')[2]).toBe('Bode_Plots::01_Basics key_term')
    expect(rows[1]).toContain('&quot;safe&quot; &lt;before&gt; unstable ok')
    const withBank = ankiDeck(data, { bank: true })
    expect(withBank.count).toBe(4)
    expect(withBank.text).toContain('Question q1?<br><br>A. One<br>B. Two<br>C. Three')
    expect(withBank.text).toContain('<b>B. Two</b><br><br><i>Because.</i>')
  })
  it('quizlet: term, tab, definition', () => {
    const { text, count } = quizletText(data)
    expect(count).toBe(2)
    expect(text.split('\n')[1]).toBe('Phase margin\tExtra lag, "safe" <before> unstable ok')
  })
})

describe('pdf writer', () => {
  // a minimal valid JPEG header with a SOF0 of 3 x 2
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x02, 0x00, 0x03, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9])
  it('reads a JPEG size', () => {
    expect(jpegSize(jpeg)).toEqual({ w: 3, h: 2 })
    expect(jpegSize(new Uint8Array([1, 2, 3]))).toBeNull()
  })
  it('writes strings safely', () => {
    expect(pdfString('A (b) \\c')).toBe('(A \\(b\\) \\\\c)')
    expect(pdfString('Σ')).toBe('<FEFF03A3>')
  })
  it('builds a file whose cross-reference table points at every object', () => {
    const page = { jpeg, px: { w: 3, h: 2 }, pt: { w: 595.28, h: 841.89 } }
    const bytes = buildPdf([page, page], { title: 'Test', now: 0 })
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(text).toContain('/Count 2')
    const xref = Number(text.match(/startxref\n(\d+)/)![1])
    expect(text.slice(xref, xref + 4)).toBe('xref')
    const offsets = [...text.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]))
    expect(offsets).toHaveLength(9)
    offsets.forEach((o, i) => expect(text.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
  })
})
