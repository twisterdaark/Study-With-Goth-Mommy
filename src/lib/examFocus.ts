// "What matters most": Claude ranks a course's units by how much they are likely to count on the exam (from the
// syllabus, past papers or how big each unit is), kept on the course row (Course.examFocus) so it syncs and backs up.
// The exam planner reads it to order the work (high first, low last); the plan works fully without it.
import { z } from 'zod/v4'
import { runStructured, type RunOptions } from './ai'
import { type Course, db, type Lesson, type Material, touchCourse, type Unit } from './db'
import { describeFormat, describeUnits, type ExamFormat } from './examFormat'

export type FocusLevel = 'high' | 'medium' | 'low'
export const FOCUS_LEVELS: FocusLevel[] = ['high', 'medium', 'low']
export const FOCUS_LABEL: Record<FocusLevel, string> = { high: 'Counts a lot', medium: 'Counts some', low: 'Barely examined' }
/** Sort key: high first. */
export const FOCUS_RANK: Record<FocusLevel, number> = { high: 0, medium: 1, low: 2 }

export interface ExamFocus {
  /** Unit id -> how much it counts and why (a few words). Units left out count as medium. */
  units: Record<string, { level: FocusLevel; why: string }>
  /** One short line of advice. */
  tip: string
  at: number
}

export const RankUnitsSchema = z.object({
  units: z
    .array(
      z.object({
        number: z.number().int().describe('The unit number from the list'),
        weight: z.enum(['high', 'medium', 'low']).describe('high: a big share of the marks or always examined; low: barely examined'),
        why: z.string().describe('At most 8 words'),
      }),
    )
    .describe('One entry per unit'),
  tip: z.string().describe('One short sentence: where to spend the time'),
})
export type RankUnits = z.infer<typeof RankUnitsSchema>

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t
}

/** Claude's ranking made safe to store: unit numbers mapped to ids (unknown and repeated ones ignored); units the real
 *  exam doesn't cover are low whatever it said. Null when nothing usable came back. */
export function fromRanking(r: RankUnits, units: Pick<Unit, 'id' | 'order'>[], format?: Pick<ExamFormat, 'unitIds'> | null, now = Date.now()): ExamFocus | null {
  const order = [...units].sort((a, b) => a.order - b.order)
  const out: ExamFocus['units'] = {}
  for (const x of r.units) {
    const u = order[x.number - 1]
    if (!u || out[u.id]) continue
    out[u.id] = { level: x.weight, why: clip(x.why, 60) }
  }
  if (format?.unitIds) for (const u of order) if (!format.unitIds.includes(u.id)) out[u.id] = { level: 'low', why: 'Not on your exam' }
  if (!Object.keys(out).length) return null
  return { units: out, tip: clip(r.tip, 160), at: now }
}

/** How much a unit counts (medium when there's no ranking, or it isn't in it). */
export function focusOf(course: Pick<Course, 'examFocus'>, unitId: string): FocusLevel {
  return course.examFocus?.units?.[unitId]?.level ?? 'medium'
}

/** Units in the order to cover them: course order, but the barely-examined ones after the rest. */
export function coverOrder<U extends Pick<Unit, 'id' | 'order'>>(course: Pick<Course, 'examFocus'>, units: U[]): U[] {
  const sorted = [...units].sort((a, b) => a.order - b.order)
  return [...sorted.filter((u) => focusOf(course, u.id) !== 'low'), ...sorted.filter((u) => focusOf(course, u.id) === 'low')]
}

/** Units by how much they count, high first (course order within a level). */
export function byFocus<U extends Pick<Unit, 'id' | 'order'>>(course: Pick<Course, 'examFocus'>, units: U[]): U[] {
  return [...units].sort((a, b) => FOCUS_RANK[focusOf(course, a.id)] - FOCUS_RANK[focusOf(course, b.id)] || a.order - b.order)
}

/** Claude ranks the units by how much they'll count on the exam. */
export async function rankUnits(course: Course, units: Unit[], lessons: Lesson[], materials: Material[], opts?: RunOptions): Promise<RankUnits> {
  const order = [...units].sort((a, b) => a.order - b.order)
  const list = order
    .map((u, i) => {
      const ls = lessons
        .filter((l) => l.unitId === u.id)
        .sort((a, b) => a.order - b.order)
        .map((l) => l.title)
      return `${i + 1}. ${u.title}${u.summary ? `: ${clip(u.summary, 140)}` : ''}${ls.length ? ` (lessons: ${ls.join('; ')})` : ''}`
    })
    .join('\n')
  const f = course.examFormat
  const real = f
    ? `\nThe real exam: ${describeFormat(f)}; it covers ${describeUnits(f, units)}.${f.styleNotes.length ? ` Its style: ${f.styleNotes.join('; ')}.` : ''}`
    : ''
  return runStructured(
    RankUnitsSchema,
    course,
    materials,
    `TASK: Rank units for the exam of "${course.name}".
The student's exam is days away and time is short. Say how much each unit is likely to count on the exam: high, medium or low. Use what the materials say about the exam (a syllabus, learning outcomes, a mark scheme, past papers, what the lecturer stressed); when they say nothing, judge by how central and how big each unit is. Use "low" only for units that are clearly minor.${real}
The course's units:
${list}
Give every unit exactly one entry. Keep each "why" to a few words and the tip to one short sentence.`,
    opts,
  )
}

export async function saveFocus(courseId: string, f: ExamFocus | null) {
  await db.courses.update(courseId, { examFocus: f })
  await touchCourse(courseId)
}

/** The materials Claude reads for the ranking (the ticked ones). */
export async function focusMaterials(courseId: string): Promise<Material[]> {
  return db.materials.where({ courseId }).toArray()
}
