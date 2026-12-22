// The last look before an exam: everything worth seeing once more, on one page, put together from what's already made
// (no AI call): the questions you still get wrong, the traps, then each unit's key points, formulas and terms.
import type { Attempt, KeyTerm } from './db'
import { coverOrder } from './examFocus'
import { boardFormulas, type ExportData, uniqueTerms, unitPoints } from './exportDoc'
import { isWritten, questionStats } from './grading'
import { RIGHT } from './weakspots'
import type { Question, Unit } from './db'

export interface LookUnit {
  unit: Unit
  /** Its number in the course. */
  n: number
  points: string[]
  formulas: { name: string; latex: string }[]
  terms: KeyTerm[]
}
export interface LastLook {
  /** Questions you last got wrong, worst first. */
  missed: Question[]
  /** Exam tips and classic mistakes from her boards and the formula sheet. */
  traps: string[]
  /** Units that count most first (when they're ranked), else in course order. */
  units: LookUnit[]
}

export const MISSED_MAX = 12
export const TRAPS_MAX = 12
const POINTS_MAX = 8
const TERMS_MAX = 12

const flat = (t: string) => t.replace(/\s+/g, ' ').trim()
const isTip = (p: string) => p.startsWith('**Tip:**')

export function lastLook(d: ExportData & { attempts: Attempt[] }): LastLook {
  const stats = questionStats(d.attempts)
  const missed = d.questions
    .map((q) => ({ q, s: stats.get(q.id) }))
    .filter((x) => x.s?.last != null && x.s.last < RIGHT)
    .sort((a, b) => a.s!.last! - b.s!.last! || (a.s!.avg ?? 0) - (b.s!.avg ?? 0))
    .slice(0, MISSED_MAX)
    .map((x) => x.q)

  const sorted = [...d.units].sort((a, b) => a.order - b.order)
  const groups = d.course.formulaSheet?.groups ?? []
  const seen = new Set<string>()
  const traps: string[] = []
  const trap = (t: string) => {
    const x = flat(t)
    if (!x || seen.has(x.toLowerCase())) return
    seen.add(x.toLowerCase())
    traps.push(x)
  }
  const units = coverOrder(d.course, sorted).map((unit): LookUnit => {
    const lessons = d.lessons.filter((l) => l.unitId === unit.id).sort((a, b) => a.order - b.order)
    for (const b of [unit.recap, ...lessons.flatMap((l) => [l.quick, l.board])])
      for (const x of b?.parts.flatMap((p) => p.steps.flatMap((s) => s.board)) ?? []) if (x.kind === 'tip') trap(x.text)
    const sheet = groups.filter((g) => g.unitId === unit.id).flatMap((g) => g.formulas)
    for (const f of sheet) if (flat(f.gotcha)) trap(`**${flat(f.name)}:** ${f.gotcha}`)
    return {
      unit,
      n: sorted.indexOf(unit) + 1,
      points: unitPoints(unit, lessons, 40).filter((p) => !isTip(p)).slice(0, POINTS_MAX),
      formulas: sheet.length ? sheet.map((f) => ({ name: flat(f.name), latex: f.latex })) : boardFormulas(unit, lessons, 6).map((latex) => ({ name: '', latex })),
      terms: uniqueTerms(lessons).slice(0, TERMS_MAX),
    }
  })
  return { missed, traps: traps.slice(0, TRAPS_MAX), units }
}

/** The right answer, as Markdown. */
export function rightAnswer(q: Question): string {
  if (isWritten(q)) return q.modelAnswer.trim() || q.rubric.map((r) => `- ${r}`).join('\n')
  return q.correct.map((i) => q.choices[i]).filter(Boolean).join(' · ')
}
