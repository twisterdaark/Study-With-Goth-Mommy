import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import type { Question, Unit } from '../db'
import {
  blankFormat,
  cleanFormat,
  cleanNotes,
  describeFormat,
  describeUnits,
  type ExamFormat,
  fromRead,
  isMock,
  marksOf,
  MOCK_TITLE,
  planMock,
  ReadFormatSchema,
  scaleFormat,
  styleExtra,
  totalQuestions,
} from '../examFormat'

const units = [
  { id: 'b', order: 1, title: 'B' },
  { id: 'a', order: 0, title: 'A' },
  { id: 'c', order: 2, title: 'C' },
] as Unit[]
const fmt = (over: Partial<ExamFormat> = {}): ExamFormat => ({ ...blankFormat(), ...over })

describe('cleanFormat', () => {
  it('rounds and clamps numbers, drops unknown units and treats every unit as all', () => {
    const f = cleanFormat(
      fmt({ minutes: 90.4, counts: { mcq: -3, truefalse: 2.6, short: 500, essay: NaN }, totalMarks: 0, unitIds: ['a', 'zz', 'b', 'c'], styleNotes: [' - Case-based ', 'case-based', '', '• Diagrams'] }),
      units,
    )
    expect(f.minutes).toBe(90)
    expect(f.counts).toEqual({ mcq: 0, truefalse: 3, short: 100, essay: 0 })
    expect(f.totalMarks).toBeNull()
    expect(f.unitIds).toBeNull()
    expect(f.styleNotes).toEqual(['Case-based', 'Diagrams'])
    expect(cleanFormat(fmt({ unitIds: ['zz'] }), units).unitIds).toBeNull()
    expect(cleanFormat(fmt({ unitIds: ['c', 'a'] }), units).unitIds).toEqual(['c', 'a'])
  })
  it('keeps at most 6 notes', () => {
    expect(cleanNotes(['1', '2', '3', '4', '5', '6', '7'])).toHaveLength(6)
  })
})

describe('describing it', () => {
  it('reads like the paper', () => {
    expect(describeFormat(fmt({ minutes: 90, counts: { mcq: 20, truefalse: 0, short: 1, essay: 2 } }))).toBe('90 min · 20 MCQ · 1 short answer · 2 essays')
    expect(describeFormat(fmt({ minutes: 0, counts: { mcq: 0, truefalse: 1, short: 0, essay: 1 } }))).toBe('untimed · 1 true/false · 1 essay')
    expect(totalQuestions(fmt())).toBe(37)
  })
  it('names the units by their course order', () => {
    expect(describeUnits({ unitIds: null }, units)).toBe('All units')
    expect(describeUnits({ unitIds: ['c', 'a'] }, units)).toBe('Units 1, 3')
    expect(describeUnits({ unitIds: ['b'] }, units)).toBe('Unit 2')
  })
})

describe('scaleFormat', () => {
  it('halves counts, time and marks, keeping one of each type that had some', () => {
    const h = scaleFormat(fmt({ minutes: 90, counts: { mcq: 21, truefalse: 1, short: 0, essay: 3 }, totalMarks: 100 }), 0.5)
    expect(h.counts).toEqual({ mcq: 11, truefalse: 1, short: 0, essay: 2 })
    expect(h.minutes).toBe(45)
    expect(h.totalMarks).toBe(50)
    expect(scaleFormat(fmt({ minutes: 0 }), 0.5).minutes).toBe(0)
    const f = fmt()
    expect(scaleFormat(f, 1)).toBe(f)
  })
})

describe('styleExtra', () => {
  it('is empty without notes and an instruction with them', () => {
    expect(styleExtra(null)).toBe('')
    expect(styleExtra(fmt({ styleNotes: ['  '] }))).toBe('')
    expect(styleExtra(fmt({ styleNotes: ['Case-based', 'Diagrams'] }))).toBe("Write these in the style of the student's real exam:\n- Case-based\n- Diagrams")
  })
})

describe('fromRead', () => {
  const read = {
    found: true,
    minutes: 120,
    mcq: 30,
    truefalse: 0,
    short: 4.2,
    essay: 2,
    totalMarks: 100,
    unitNumbers: [3, 1, 9, 1],
    styleNotes: ['Case-based questions', 'Essays need a diagram'],
    summary: 'Two sections',
  }
  it('validates against the schema and maps unit numbers in course order', () => {
    expect(ReadFormatSchema.safeParse(read).success).toBe(true)
    expect(() => z.toJSONSchema(ReadFormatSchema)).not.toThrow()
    const f = fromRead(read, units, 'paper.pdf')
    expect(f).toMatchObject({ minutes: 120, counts: { mcq: 30, truefalse: 0, short: 4, essay: 2 }, totalMarks: 100, unitIds: ['c', 'a'], from: 'file', fileName: 'paper.pdf' })
    expect(f.styleNotes).toEqual(['Case-based questions', 'Essays need a diagram'])
  })
  it('keeps the old time and counts when the file does not say', () => {
    const base = fmt({ minutes: 50, counts: { mcq: 5, truefalse: 5, short: 0, essay: 0 } })
    const f = fromRead({ ...read, minutes: 0, mcq: 0, short: 0, essay: 0, totalMarks: 0, unitNumbers: [] }, units, 'x.png', base)
    expect(f.minutes).toBe(50)
    expect(f.counts).toEqual(base.counts)
    expect(f.totalMarks).toBeNull()
    expect(f.unitIds).toBeNull()
  })
})

describe('planMock', () => {
  let n = 0
  const q = (type: Question['type'], unitId: string | null, lessonId: string | null = null) => ({ id: `q${++n}`, type, unitId, lessonId }) as Question
  const bank = [q('mcq', 'a'), q('multi', 'a'), q('mcq', 'c'), q('essay', null, 'lb'), q('short', 'a'), q('mcq', 'a')]
  const lessons = [{ id: 'lb', unitId: 'b' }]
  const stats = new Map([[bank[5].id, { seen: 1, last: 1 } as never]])
  const f = fmt({ counts: { mcq: 3, truefalse: 1, short: 0, essay: 1 }, unitIds: ['a', 'b'] })

  it('writes everything fresh unless reuse is on', () => {
    expect(planMock(f, units, lessons, bank, stats, false).map((p) => [p.type, p.reuse.length, p.write])).toEqual([
      ['mcq', 0, 3],
      ['truefalse', 0, 1],
      ['essay', 0, 1],
    ])
  })
  it('reuses unseen in-scope bank questions of each type first (select-all counts as MCQ)', () => {
    const p = planMock(f, units, lessons, bank, stats, true)
    expect(p[0].reuse.map((x) => x.id)).toEqual([bank[0].id, bank[1].id])
    expect(p[0].write).toBe(1)
    expect(p[2].reuse.map((x) => x.id)).toEqual([bank[3].id])
    expect(p[2].write).toBe(0)
  })
})

describe('mocks', () => {
  it('knows a mock by its title and works out marks', () => {
    expect(isMock(`${MOCK_TITLE} · 90 min`)).toBe(true)
    expect(isMock('Exam · all units')).toBe(false)
    expect(marksOf(0.62, { totalMarks: 100 })).toEqual({ got: 62, of: 100 })
    expect(marksOf(0.5, { totalMarks: 100 }, true)).toEqual({ got: 25, of: 50 })
    expect(marksOf(null, { totalMarks: 100 })).toBeNull()
    expect(marksOf(0.5, { totalMarks: null })).toBeNull()
  })
})
