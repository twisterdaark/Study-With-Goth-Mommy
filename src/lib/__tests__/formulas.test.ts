import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { bareLatex, cleanSheet, filterSheet, formulaCount, looksMathy, sheetToText } from '../formulas'
import { FormulaSheetSchema, type GeneratedFormulaSheet } from '../schemas'

const raw: GeneratedFormulaSheet = {
  groups: [
    {
      topic: ' Motion ',
      unitTitle: 'kinematics',
      whichOne: 'No time given? Use the one without $t$.',
      formulas: [
        {
          name: 'Velocity–time',
          latex: '$$v = u + at$$',
          symbols: [
            { symbol: '$v$', meaning: 'final velocity', units: 'm/s' },
            { symbol: 'a', meaning: 'acceleration', units: ' m/s^2 ' },
            { symbol: '', meaning: 'nothing', units: '' },
          ],
          whenToUse: 'Constant acceleration and you know the time.',
          cues: ['"uniformly accelerates"', 'from rest', 'Uniformly Accelerates'],
          gotcha: 'Only for constant acceleration.',
          example: 'From rest at $2\\ \\text{m/s}^2$ for 3 s: $v = 6$ m/s',
        },
        { name: 'Empty', latex: '  ', symbols: [], whenToUse: '', cues: [], gotcha: '', example: '' },
      ],
    },
    { topic: 'Nothing here', unitTitle: '', whichOne: '', formulas: [] },
    {
      topic: 'Energy',
      unitTitle: 'Not a unit',
      whichOne: '',
      formulas: [{ name: '', latex: '\\[E_k = \\tfrac12 mv^2\\]', symbols: [{ symbol: 'm', meaning: 'mass', units: 'kg' }], whenToUse: 'Speed and mass known.', cues: ['moving'], gotcha: '', example: '' }],
    },
  ],
}

const units = [
  { id: 'U1', title: 'Kinematics' },
  { id: 'U2', title: 'Energy' },
]

describe('the formula sheet schema', () => {
  it('accepts an empty sheet (materials with no formulas) and a full one', () => {
    expect(FormulaSheetSchema.safeParse({ groups: [] }).success).toBe(true)
    expect(FormulaSheetSchema.safeParse(raw).success).toBe(true)
    expect(FormulaSheetSchema.safeParse({ groups: [{ topic: 'x', formulas: [] }] }).success).toBe(false)
  })
  it('makes every field required, as structured outputs need', () => {
    const json = z.toJSONSchema(FormulaSheetSchema) as unknown as {
      properties: { groups: { items: { required: string[]; properties: { formulas: { items: { required: string[]; properties: { symbols: { items: { required: string[] } } } } } } } } }
    }
    const group = json.properties.groups.items
    expect(group.required.sort()).toEqual(['formulas', 'topic', 'unitTitle', 'whichOne'])
    expect(group.properties.formulas.items.required.sort()).toEqual(['cues', 'example', 'gotcha', 'latex', 'name', 'symbols', 'whenToUse'])
    expect(group.properties.formulas.items.properties.symbols.items.required.sort()).toEqual(['meaning', 'symbol', 'units'])
  })
})

describe('cleanSheet', () => {
  const sheet = cleanSheet(raw, units, 42)
  it('drops formulas with no formula and groups left empty', () => {
    expect(sheet.groups.map((g) => g.topic)).toEqual(['Motion', 'Energy'])
    expect(formulaCount(sheet)).toBe(2)
    expect(sheet.madeAt).toBe(42)
  })
  it('strips math delimiters from formulas and symbols, and drops blank symbols', () => {
    const [v] = sheet.groups[0].formulas
    expect(v.latex).toBe('v = u + at')
    expect(v.symbols.map((s) => s.symbol)).toEqual(['v', 'a'])
    expect(v.symbols[1].units).toBe('m/s^2')
    expect(sheet.groups[1].formulas[0].latex).toBe('E_k = \\tfrac12 mv^2')
  })
  it('dedupes cues, ignoring quotes and case', () => {
    expect(sheet.groups[0].formulas[0].cues).toEqual(['uniformly accelerates', 'from rest'])
  })
  it('links groups to units by title, case-insensitively', () => {
    expect(sheet.groups[0].unitId).toBe('U1')
    expect(sheet.groups[1].unitId).toBeNull()
  })
  it('names a nameless formula', () => {
    expect(sheet.groups[1].formulas[0].name).toBe('Formula')
  })
  it('handles a sheet with no groups', () => {
    expect(cleanSheet({ groups: [] }, units).groups).toEqual([])
    expect(formulaCount(null)).toBe(0)
  })
})

describe('bareLatex', () => {
  it('leaves plain LaTeX alone and unwraps one layer of delimiters', () => {
    expect(bareLatex('F = ma')).toBe('F = ma')
    expect(bareLatex('$F = ma$')).toBe('F = ma')
    expect(bareLatex('\\(x^2\\)')).toBe('x^2')
    expect(bareLatex('$')).toBe('$')
  })
})

describe('filterSheet', () => {
  const { groups } = cleanSheet(raw, units)
  it('returns everything for an empty search', () => {
    expect(filterSheet(groups, '  ')).toEqual(groups)
  })
  it('matches cues, symbols and topics, needing every word', () => {
    expect(filterSheet(groups, 'from rest').map((g) => g.topic)).toEqual(['Motion'])
    expect(filterSheet(groups, 'MASS').map((g) => g.topic)).toEqual(['Energy'])
    expect(filterSheet(groups, 'motion acceleration')[0].formulas).toHaveLength(1)
    expect(filterSheet(groups, 'motion mass')).toEqual([])
  })
  it('keeps one unit when asked', () => {
    expect(filterSheet(groups, '', 'U1').map((g) => g.topic)).toEqual(['Motion'])
    expect(filterSheet(groups, '', 'U2')).toEqual([])
  })
})

describe('sheetToText', () => {
  it('writes the sheet as Markdown with the math kept', () => {
    const text = sheetToText('Physics: formula sheet', cleanSheet(raw, units).groups)
    expect(text).toContain('# Physics: formula sheet')
    expect(text).toContain('## Motion')
    expect(text).toContain('> **Which one do I use?** No time given?')
    expect(text).toContain('$$v = u + at$$')
    expect(text).toContain('- **Use it when:** Constant acceleration and you know the time. (look for: "uniformly accelerates", "from rest")')
    expect(text).toContain('- **Symbols:** $v$ final velocity (m/s); $a$ acceleration (m/s^2)')
    expect(text).toContain('- **Watch out:** Only for constant acceleration.')
    expect(text.endsWith('\n')).toBe(true)
  })
})

describe('looksMathy', () => {
  it('spots inline and display math', () => {
    expect(looksMathy('Newton says $F = ma$.')).toBe(true)
    expect(looksMathy('where $x$ is the input')).toBe(true)
    expect(looksMathy('$$\\Delta G = \\Delta H - T\\Delta S$$')).toBe(true)
    expect(looksMathy('so \\(a^2 + b^2\\)')).toBe(true)
  })
  it('ignores prices and plain prose', () => {
    expect(looksMathy('It cost $5 and later $10.')).toBe(false)
    expect(looksMathy('The French Revolution began in 1789.')).toBe(false)
  })
})
