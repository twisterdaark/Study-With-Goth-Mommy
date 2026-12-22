import { escapeMoney } from './money'
import { useSyncExternalStore } from 'react'
import { generateFormulaSheet, type RunOptions } from './ai'
import { type Course, db, type Formula, type FormulaGroup, type FormulaSheet, type Material, type Unit } from './db'
import type { GeneratedFormulaSheet } from './schemas'

/** A formula's LaTeX without the delimiters a model sometimes wraps it in ($$..$$, $..$, \[..\], \(..\)). */
export function bareLatex(s: string): string {
  let t = s.trim()
  for (const [a, b] of [
    ['$$', '$$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
    ['$', '$'],
  ]) {
    if (t.length > a.length + b.length && t.startsWith(a) && t.endsWith(b)) {
      t = t.slice(a.length, t.length - b.length).trim()
      break
    }
  }
  return t
}

const norm = (s: string) => s.trim().toLowerCase()
/** First of each, ignoring case. */
const dedupe = (xs: string[]) => {
  const seen = new Set<string>()
  return xs.filter((x) => !seen.has(norm(x)) && !!seen.add(norm(x)))
}

/** Tidies a generated sheet into a stored one: trims everything, drops formulas with no formula, empty groups and
 *  repeated cues, and links each group to its unit by title. */
export function cleanSheet(raw: GeneratedFormulaSheet, units: Pick<Unit, 'id' | 'title'>[], madeAt = Date.now()): FormulaSheet {
  const groups: FormulaGroup[] = []
  for (const g of raw.groups) {
    const formulas: Formula[] = g.formulas
      .map((f) => ({
        name: f.name.trim(),
        latex: bareLatex(f.latex),
        symbols: f.symbols
          .map((s) => ({ symbol: bareLatex(s.symbol), meaning: s.meaning.trim(), units: s.units.trim() }))
          .filter((s) => s.symbol && s.meaning),
        whenToUse: f.whenToUse.trim(),
        cues: dedupe(f.cues.map((c) => c.trim().replace(/^["“‘']+|["”’']+$/g, '').trim()).filter(Boolean)),
        gotcha: f.gotcha.trim(),
        example: f.example.trim(),
      }))
      .filter((f) => f.latex)
      .map((f) => ({ ...f, name: f.name || 'Formula' }))
    if (!formulas.length) continue
    const unit = g.unitTitle.trim() ? units.find((u) => norm(u.title) === norm(g.unitTitle)) : undefined
    groups.push({ topic: g.topic.trim() || 'Formulas', unitId: unit?.id ?? null, whichOne: g.whichOne.trim(), formulas })
  }
  return { groups, madeAt }
}

export const formulaCount = (sheet: FormulaSheet | null | undefined) => sheet?.groups.reduce((n, g) => n + g.formulas.length, 0) ?? 0

/** Everything a search can match in one formula. */
function haystack(f: Formula, g: FormulaGroup): string {
  return [g.topic, f.name, f.latex, f.whenToUse, f.cues.join(' '), f.gotcha, f.example, ...f.symbols.map((s) => `${s.symbol} ${s.meaning} ${s.units}`)]
    .join(' ')
    .toLowerCase()
}

/** The groups and formulas that match a search (every word must appear somewhere), optionally within one unit. */
export function filterSheet(groups: FormulaGroup[], query: string, unitId?: string | null): FormulaGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return groups
    .filter((g) => !unitId || g.unitId === unitId)
    .map((g) => (words.length ? { ...g, formulas: g.formulas.filter((f) => words.every((w) => haystack(f, g).includes(w))) } : g))
    .filter((g) => g.formulas.length > 0)
}

/** The sheet as Markdown (math kept as $...$), to copy into notes or save as a file. */
export function sheetToText(title: string, groups: FormulaGroup[]): string {
  const out = [`# ${title}`, '']
  for (const g of groups) {
    out.push(`## ${g.topic}`, '')
    if (g.whichOne) out.push(`> **Which one do I use?** ${g.whichOne}`, '')
    for (const f of g.formulas) {
      out.push(`### ${f.name}`, '', `$$${f.latex}$$`, '')
      if (f.whenToUse || f.cues.length)
        out.push(`- **Use it when:** ${f.whenToUse}${f.cues.length ? ` (look for: ${f.cues.map((c) => `"${c}"`).join(', ')})` : ''}`)
      if (f.symbols.length) out.push(`- **Symbols:** ${f.symbols.map((s) => `$${s.symbol}$ ${s.meaning}${s.units ? ` (${s.units})` : ''}`).join('; ')}`)
      if (f.gotcha) out.push(`- **Watch out:** ${f.gotcha}`)
      if (f.example) out.push(`- **Example:** ${f.example}`)
      out.push('')
    }
  }
  return out.join('\n').trimEnd() + '\n'
}

/** Does this text have math in it (LaTeX between $ signs, or display math)? Used to offer a formula sheet. */
export function looksMathy(text: string): boolean {
  // inline math is $...$ hugging its contents and not followed by a digit, so prices ("$5 and $10") don't count
  return /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\(.+?\\\)|(?<![\\$])\$[^\s$](?:[^$\n]*?[^\s\\$])?\$(?!\d)/.test(escapeMoney(text))
}

// Courses whose sheet is being made right now, so leaving the tab and coming back shows it's still on its way.
const making = new Set<string>()
const subs = new Set<() => void>()
const changed = () => subs.forEach((f) => f())
export function useMakingSheet(courseId: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => making.has(courseId),
  )
}

/** Reads the course and saves its formula sheet on the course. */
export async function makeFormulaSheet(
  data: { course: Course; units: Unit[]; materials: Material[] },
  opts: RunOptions,
): Promise<FormulaSheet> {
  const id = data.course.id
  making.add(id)
  changed()
  try {
    const raw = await generateFormulaSheet(data.course, data.units, data.materials, opts)
    const sheet = cleanSheet(raw, data.units)
    await db.courses.update(id, { formulaSheet: sheet, updatedAt: Date.now() })
    return sheet
  } finally {
    making.delete(id)
    changed()
  }
}
