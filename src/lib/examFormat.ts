// "My real exam": the shape of the student's real exam (time, how many questions of each type, marks, the units it
// covers, its style), typed in or read by Claude from a past paper or the exam's instructions. Saved on the course row
// (Course.examFormat), so it syncs and backs up with the course. The Exams page turns it into a one-click mock.
import { z } from 'zod/v4'
import { runStructured, type RunOptions } from './ai'
import { createAttempt } from './attempts'
import { type Course, db, type Lesson, type Material, type Question, type QuestionType, touchCourse, type Unit } from './db'
import { generateAndSave } from './generate'
import type { QuestionStats } from './grading'

/** The question types a real exam is described with (select-all-that-apply counts as multiple choice). */
export const FORMAT_TYPES = ['mcq', 'truefalse', 'short', 'essay'] as const
export type FormatType = (typeof FORMAT_TYPES)[number]

export const FORMAT_LABELS: Record<FormatType, string> = {
  mcq: 'Multiple choice',
  truefalse: 'True / false',
  short: 'Short answer',
  essay: 'Essay',
}
const SHORT_LABELS: Record<FormatType, [string, string]> = {
  mcq: ['MCQ', 'MCQ'],
  truefalse: ['true/false', 'true/false'],
  short: ['short answer', 'short answers'],
  essay: ['essay', 'essays'],
}

export interface ExamFormat {
  /** The time allowed, in minutes (0: untimed). */
  minutes: number
  counts: Record<FormatType, number>
  /** Total marks on the paper, when known. */
  totalMarks: number | null
  /** Units it covers; null = all of them. */
  unitIds: string[] | null
  /** How its questions are written ("case-based questions", "essays need a diagram"), one per item. */
  styleNotes: string[]
  /** Typed in, or read from a file (its name). */
  from: 'typed' | 'file'
  fileName?: string
  updatedAt: number
}

/** Most questions of one type a mock can hold (and the most time). */
export const MAX_EACH = 100
export const MAX_MINUTES = 600

export const blankFormat = (): ExamFormat => ({
  minutes: 90,
  counts: { mcq: 20, truefalse: 10, short: 5, essay: 2 },
  totalMarks: null,
  unitIds: null,
  styleNotes: [],
  from: 'typed',
  updatedAt: 0,
})

export const totalQuestions = (f: Pick<ExamFormat, 'counts'>) => FORMAT_TYPES.reduce((n, t) => n + f.counts[t], 0)

const int = (x: unknown, max: number) => {
  const n = Math.round(Number(x))
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0
}

/** Trims, drops empties and repeats (ignoring case), keeps at most `max`. */
export function cleanNotes(notes: string[], max = 6): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of notes) {
    const t = raw.replace(/^[\s\-•*·]+/, '').replace(/\s+/g, ' ').trim().slice(0, 160)
    const k = t.toLowerCase()
    if (!t || seen.has(k)) continue
    seen.add(k)
    out.push(t)
  }
  return out.slice(0, max)
}

/** A format made safe to store: whole numbers in range, units that exist (all of them = null), tidy notes. */
export function cleanFormat(f: ExamFormat, units: Pick<Unit, 'id'>[]): ExamFormat {
  const counts = Object.fromEntries(FORMAT_TYPES.map((t) => [t, int(f.counts[t], MAX_EACH)])) as Record<FormatType, number>
  const ids = f.unitIds?.filter((id) => units.some((u) => u.id === id)) ?? null
  const marks = f.totalMarks == null ? null : int(f.totalMarks, 1000)
  return {
    ...f,
    minutes: int(f.minutes, MAX_MINUTES),
    counts,
    totalMarks: marks || null,
    unitIds: !ids || !ids.length || ids.length === units.length ? null : ids,
    styleNotes: cleanNotes(f.styleNotes),
  }
}

/** A shorter mock at the same pace: every count and the time scaled (each type that has questions keeps at least one). */
export function scaleFormat(f: ExamFormat, k: number): ExamFormat {
  if (k >= 1) return f
  const counts = Object.fromEntries(FORMAT_TYPES.map((t) => [t, f.counts[t] ? Math.max(1, Math.round(f.counts[t] * k)) : 0])) as Record<FormatType, number>
  return { ...f, counts, minutes: f.minutes ? Math.max(5, Math.round(f.minutes * k)) : 0, totalMarks: f.totalMarks ? Math.round(f.totalMarks * k) : null }
}

/** "90 min · 20 MCQ · 10 true/false · 2 essays" */
export function describeFormat(f: Pick<ExamFormat, 'minutes' | 'counts'>): string {
  const parts = FORMAT_TYPES.filter((t) => f.counts[t] > 0).map((t) => `${f.counts[t]} ${SHORT_LABELS[t][f.counts[t] === 1 ? 0 : 1]}`)
  return [f.minutes ? `${f.minutes} min` : 'untimed', ...parts].join(' · ')
}

/** "Units 1, 2, 4" or "All units". */
export function describeUnits(f: Pick<ExamFormat, 'unitIds'>, units: Pick<Unit, 'id' | 'order'>[]): string {
  if (!f.unitIds) return 'All units'
  const order = [...units].sort((a, b) => a.order - b.order)
  const nums = f.unitIds
    .map((id) => order.findIndex((u) => u.id === id) + 1)
    .filter((n) => n > 0)
    .sort((a, b) => a - b)
  return nums.length === 1 ? `Unit ${nums[0]}` : `Units ${nums.join(', ')}`
}

/** The style notes as an instruction for question writing; empty when there are none. */
export function styleExtra(f: Pick<ExamFormat, 'styleNotes'> | null | undefined): string {
  const notes = f?.styleNotes.filter((x) => x.trim()) ?? []
  if (!notes.length) return ''
  return `Write these in the style of the student's real exam:\n${notes.map((n) => `- ${n}`).join('\n')}`
}

/** The units a mock covers. */
export const formatUnits = (f: Pick<ExamFormat, 'unitIds'>, units: Unit[]) => (f.unitIds ? units.filter((u) => f.unitIds!.includes(u.id)) : units)

export const MOCK_TITLE = 'Mock of my real exam'
export const isMock = (title: string) => title.startsWith(MOCK_TITLE)

// ---------- reading it from a past paper ----------

export const ReadFormatSchema = z.object({
  found: z.boolean().describe('false when the file says nothing about an exam format'),
  minutes: z.number().describe('Time allowed in minutes, 0 if not stated'),
  mcq: z.number().describe('How many multiple-choice (and choose-all-that-apply) questions the student must answer'),
  truefalse: z.number().describe('How many true/false questions'),
  short: z.number().describe('How many short-answer questions (a few lines or a short calculation)'),
  essay: z.number().describe('How many essay or long-answer questions'),
  totalMarks: z.number().describe('Total marks for the paper, 0 if not stated'),
  unitNumbers: z.array(z.number().int()).describe('1-based numbers of the course units it covers; empty when it covers all or it is unclear'),
  styleNotes: z
    .array(z.string())
    .describe('Up to 5 short notes on HOW questions are written, e.g. "questions are case-based", "essays need a labelled diagram", "calculations show working"'),
  summary: z.string().describe('One short sentence describing the paper'),
})
export type ReadFormat = z.infer<typeof ReadFormatSchema>

/** Questions the student picks from ("answer 2 of 4") count as the number they must answer: the schema asks for that. */
export function fromRead(r: ReadFormat, units: Pick<Unit, 'id' | 'order'>[], fileName: string, base: ExamFormat = blankFormat()): ExamFormat {
  const order = [...units].sort((a, b) => a.order - b.order)
  const ids = r.unitNumbers.map((n) => order[n - 1]?.id).filter((x): x is string => !!x)
  const counts = { mcq: int(r.mcq, MAX_EACH), truefalse: int(r.truefalse, MAX_EACH), short: int(r.short, MAX_EACH), essay: int(r.essay, MAX_EACH) }
  const none = !FORMAT_TYPES.some((t) => counts[t] > 0)
  return cleanFormat(
    {
      minutes: r.minutes > 0 ? r.minutes : base.minutes,
      // Nothing countable in it: keep what was there and only take the notes.
      counts: none ? base.counts : counts,
      totalMarks: r.totalMarks > 0 ? r.totalMarks : null,
      unitIds: ids.length ? [...new Set(ids)] : null,
      styleNotes: r.styleNotes.slice(0, 5),
      from: 'file',
      fileName,
      updatedAt: Date.now(),
    },
    units,
  )
}

/** Claude reads the exam's format from a past paper or the exam's instructions (photos or a PDF). */
export async function readFormat(course: Course, units: Unit[], files: Material[], opts?: RunOptions): Promise<ReadFormat> {
  const list = [...units]
    .sort((a, b) => a.order - b.order)
    .map((u, i) => `${i + 1}. ${u.title}`)
    .join('\n')
  return runStructured(
    ReadFormatSchema,
    course,
    files.map((f) => ({ ...f, included: true })),
    `TASK: Read the exam format from this past paper or exam instructions for "${course.name}".
The attached file is not course material: it is a past exam paper, a sample paper or the exam's rules. Work out the shape of the real exam so the student can sit practice mocks just like it: the time allowed, how many questions of each type the student must answer (when they choose, e.g. "answer 2 of 4", count the ones they answer), the total marks, which of the course's units it covers, and up to 5 short notes on how its questions are written (case studies, data to interpret, diagrams, calculations, quotes to discuss). Don't copy any questions.
The course's units:
${list || '(none yet)'}
Keep every text field short.`,
    opts,
  )
}

export async function saveFormat(courseId: string, f: ExamFormat | null) {
  await db.courses.update(courseId, { examFormat: f })
  await touchCourse(courseId)
}

// ---------- the mock ----------

export interface MockPlan {
  type: FormatType
  /** Bank questions to reuse (never seen before). */
  reuse: Question[]
  /** New ones to write. */
  write: number
}

const bankType = (q: Question): FormatType | null => (q.type === 'multi' ? 'mcq' : (q.type as FormatType))

/**
 * Per question type, in paper order (MCQ, true/false, short, essay): which unseen bank questions in scope to reuse
 * (when `reuse` is on) and how many new ones to write.
 */
export function planMock(f: ExamFormat, units: Unit[], lessons: Pick<Lesson, 'id' | 'unitId'>[], bank: Question[], stats: Map<string, QuestionStats>, reuse: boolean): MockPlan[] {
  const scope = new Set(formatUnits(f, units).map((u) => u.id))
  const all = !f.unitIds
  const inScope = (q: Question) => {
    const u = q.unitId ?? lessons.find((l) => l.id === q.lessonId)?.unitId ?? null
    return u ? scope.has(u) : all
  }
  return FORMAT_TYPES.filter((t) => f.counts[t] > 0).map((t) => {
    const n = f.counts[t]
    const pool = reuse ? bank.filter((q) => bankType(q) === t && !stats.has(q.id) && inScope(q)).slice(0, n) : []
    return { type: t, reuse: pool, write: n - pool.length }
  })
}

/** Writes (or picks) the questions and starts a timed mock exam. Returns the new attempt's id, or null if stopped. */
export async function startMock(
  data: { course: Course; materials: Material[]; units: Unit[]; lessons: Lesson[]; questions: Question[] },
  f: ExamFormat,
  stats: Map<string, QuestionStats>,
  { reuse, half }: { reuse: boolean; half: boolean },
  opts: Required<RunOptions>,
): Promise<string | null> {
  const fmt = half ? scaleFormat(f, 0.5) : f
  const units = formatUnits(fmt, data.units)
  const plan = planMock(fmt, data.units, data.lessons, data.questions, stats, reuse)
  const extra = styleExtra(fmt)
  const ids: string[] = []
  let known = data.questions
  for (const p of plan) {
    ids.push(...p.reuse.map((q) => q.id))
    if (!p.write) continue
    const types: QuestionType[] = p.type === 'mcq' ? ['mcq'] : [p.type]
    const fresh = await generateAndSave(
      data.course,
      data.materials,
      data.lessons,
      known,
      { units, count: p.write, types, difficulty: 'mixed', purpose: 'exam', ...(extra ? { extra } : {}) },
      opts,
    )
    if (opts.signal.aborted) return null
    known = [...known, ...fresh]
    ids.push(...fresh.slice(0, p.write).map((q) => q.id))
  }
  if (!ids.length) throw new Error('No questions came back for the mock. Try again in a moment.')
  const title = `${MOCK_TITLE}${half ? ' (half length)' : ''} · ${fmt.minutes ? `${fmt.minutes} min` : 'untimed'}`
  return createAttempt(data.course.id, 'exam', title, ids, fmt.minutes * 60)
}

/** Marks earned on a mock, out of the paper's total, when the format has one. */
export function marksOf(score: number | null, f: Pick<ExamFormat, 'totalMarks'> | null | undefined, half = false): { got: number; of: number } | null {
  if (score == null || !f?.totalMarks) return null
  const of = half ? Math.round(f.totalMarks * 0.5) : f.totalMarks
  return { got: Math.round(score * of), of }
}
