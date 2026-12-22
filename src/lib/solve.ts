// "Solve my homework": the student snaps, uploads or types a problem (homework, a past-paper question) and she
// solves it step by step on her board, talking it through like a board lesson. The solution is a Board in the usual
// shape, so the lesson player plays it as it is; solved problems are kept, small, on the course row (Course.solved).
import { dropMathSigns } from './money'
import { z } from 'zod/v4'
import { AIError, runStructured, type RunOptions } from './ai'
import { parts } from './board'
import { type Course, db, type Lesson, type Material, type MyNote, type Unit } from './db'
import { isArabic } from './lang'
import { fill } from './lines'
import { BoardSchema, type Board, type BoardItem } from './schemas'
import { getSettings } from './settings'

/** One problem she solved, kept on the course (small: a thumbnail, never the full photo). */
export interface SolvedProblem {
  id: string
  /** A short name for it. */
  title: string
  /** When it was solved. */
  at: number
  /** The solution at the board. */
  board: Board
  /** The problem as she read it (Markdown, $...$ for math): shown in the list and used to solve it again. */
  problem: string
  /** The course lesson it practises, when one fits. */
  lessonId?: string | null
  /** A small JPEG data URL of the photo, when there was one. */
  thumb?: string | null
  /** Where you got to in the solution, when you finished it, and your sticky notes on it. */
  place?: { part: number; step: number } | null
  doneAt?: number | null
  notes?: MyNote[]
}

/** How many solved problems a course keeps (the oldest go first). */
export const MAX_SOLVED = 30
/** The longest typed problem we send. */
export const MAX_TEXT = 6000
/** Most photos (or PDF pages) for one problem. */
export const MAX_PHOTOS = 4

// ---------- what she's asked ----------

export const SolveSchema = z.object({
  readable: z
    .boolean()
    .describe('false only when the photo or text is too blurry, cut off, dark or unclear to solve with confidence (or has no problem in it)'),
  unclear: z
    .string()
    .describe('When readable is false: 1-2 short spoken sentences saying what you cannot read and asking for a clearer, closer photo (or to type it). Otherwise empty.'),
  title: z.string().describe('A short name for the problem, 3-8 words, e.g. "Projectile range, part b"'),
  problem: z
    .string()
    .describe('The problem exactly as you read it, in Markdown with $...$ for math, at most about 120 words. Empty when readable is false.'),
  lessonTitle: z.string().describe('Title of the course lesson this problem practises, exactly as listed, or empty if none fits'),
  parts: BoardSchema.shape.parts.describe('The solution taught at the board, in the parts the task lists. Empty when readable is false.'),
})
export type Solution = z.infer<typeof SolveSchema>

/** What the student gave: photos (or PDF pages as photos), typed text, or both (the text is then a note). */
export interface ProblemInput {
  images: Blob[]
  text: string
}

/** The TASK for solving one problem at the board. `lessons` are the course's lesson titles (to match it to one). */
export function solveTask(courseName: string, input: { photos: number; text: string }, lessons: string[]): string {
  const text = input.text.trim().slice(0, MAX_TEXT)
  const what = input.photos
    ? `The student attached ${input.photos === 1 ? 'a photo' : `${input.photos} photos`} of the problem (the last ${input.photos === 1 ? 'image' : `${input.photos} images`} attached, not course material).${text ? `\nTheir note about it: "${text}"` : ''}`
    : `The problem, as the student typed it:\n<problem>\n${text}\n</problem>`
  const list = lessons.length ? `\n\nLessons in the course (for lessonTitle):\n${lessons.slice(0, 80).map((l) => `- ${l}`).join('\n')}` : ''
  return `TASK: Solve a problem on the board.
A student in the course "${courseName}" is stuck on a homework or exam problem. Solve it for them out loud at a board, step by step, the way a great private tutor would: short spoken lines, writing each line of working as you say it. Use the course materials for the method, notation and formulas when the problem comes from this course; otherwise use standard, correct methods.

${what}${list}

First read the problem carefully. If it is too blurry, cut off or unclear to solve with confidence, set readable to false, say what you cannot read in "unclear", and leave problem and parts empty. Never guess at numbers you cannot read. If there are several questions, solve the one the note asks for, else the first one (or all of its parts a, b, c if it is one question with parts).

Otherwise set readable to true and teach the solution in these parts (a part title is a few words):
1. "The problem": restate it in a heading and one or two short points, then what is GIVEN and what is ASKED (a small table "Given | Value" or short points; symbols and units in $...$).
2. "The plan": the method: which formula, rule or idea fits and WHY (a formula item for it, and say what tells you to use it). Add a tip for the usual trap if there is one.
3. "Working it out": one step per line of working, each with its formula item (LaTeX), and "say" says why that line follows. Keep units. For a problem with parts (a, b, c) use one part per sub-question instead, each worked the same way.
4. "Answer and check": the final answer as a formula item in \\boxed{...} with its units (for a written answer, a point that starts with **Answer:**), then a quick check (a point: units, a sanity check, or plugging it back in).
5. "Your turn": one similar practice problem with different numbers, as a question item with 3-4 choices, "answer" the right index and "explain" a one-line worked answer; its "say" asks it. Then one short closing step.
For a question with no calculation (an essay, a definition, a concept), keep the same parts: the plan is how to structure the answer, the working is its key points one per step, and the answer is a short model answer in a few points.

Rules:
- "say" is 1-2 short spoken sentences, no filler. It is read aloud, so no Markdown, LaTeX or symbols there: say "x squared", "divided by", "about nine point eight".
- Board items are short: notes, never paragraphs. 0-2 items per step. Formulas are LaTeX only, no $ signs.
- 3-7 parts and about 10-24 steps in all. Be correct above all: check your arithmetic before you write it.`
}

/** Thrown when she can't read the problem: `said` is what she says about it. */
export class UnreadableError extends AIError {
  said: string
  constructor(said: string) {
    super(said)
    this.said = said
  }
}

/** What she says when a photo can't be read and she gave no reason of her own. */
export const unreadableLine = () =>
  getSettings().persona === 'plain'
    ? 'I can’t read this clearly. Please take a closer, sharper photo, or type the problem in.'
    : fill('I can’t make that one out, {you}. Get me a closer, sharper photo, or type it in for me?')

const BOXED = '\\boxed{'

/** LaTeX with every \boxed{...} taken off (its contents kept). */
export function unbox(tex: string): string {
  let out = tex
  for (let i = out.indexOf(BOXED); i >= 0; i = out.indexOf(BOXED)) {
    let depth = 0
    let end = -1
    for (let j = i + BOXED.length - 1; j < out.length; j++) {
      if (out[j] === '{') depth++
      else if (out[j] === '}' && --depth === 0) {
        end = j
        break
      }
    }
    if (end < 0) break
    out = out.slice(0, i) + out.slice(i + BOXED.length, end) + out.slice(end + 1)
  }
  return out
}

/** The boxed final answer is written as a highlighted "Answer:" line (KaTeX's box doesn't draw well on the board);
 *  any other \boxed is just unwrapped. */
function answerItem(x: BoardItem, arabic: boolean): BoardItem {
  if (!x.text.includes(BOXED)) return x
  if (x.kind === 'formula') return { ...x, kind: 'heading', text: `${arabic ? 'الإجابة' : 'Answer'}: $${unbox(x.text).replace(/^\$+|\$+$/g, '').trim()}$` }
  return { ...x, text: unbox(x.text) }
}

/** Checks what came back: unreadable becomes an UnreadableError; an empty or broken board an AIError. */
export function checkSolution(s: Solution): Solution {
  if (!s.readable) throw new UnreadableError(s.unclear.trim() || unreadableLine())
  const arabic = isArabic(`${s.title} ${s.problem} ${s.parts[0]?.title ?? ''}`)
  const board = {
    parts: s.parts.slice(0, 8).map((p) => ({ ...p, steps: p.steps.map((st) => ({ ...st, board: st.board.map((x) => answerItem(x, arabic)) })) })),
  }
  if (!parts(board).length) throw new AIError('The solution came back empty. Try again.')
  return { ...s, title: s.title.trim() || 'A problem', problem: s.problem.trim(), parts: board.parts }
}

/** The lesson a solution says it practises (matched loosely by title), if any. */
export function lessonFor(title: string, lessons: Pick<Lesson, 'id' | 'title'>[]): string | null {
  const t = title.trim().toLowerCase()
  if (!t) return null
  return lessons.find((l) => l.title.trim().toLowerCase() === t)?.id ?? null
}

/** Puts a solved problem first in the list (replacing one with the same id) and keeps the newest MAX_SOLVED. */
export function addSolved(list: SolvedProblem[] | undefined, s: SolvedProblem, max = MAX_SOLVED): SolvedProblem[] {
  return [s, ...(list ?? []).filter((x) => x.id !== s.id)].slice(0, max)
}

/** Asks her to solve it. Returns the cleaned-up solution (throws UnreadableError when she can't read it). */
export async function solveProblem(
  course: Course,
  units: Unit[],
  lessons: Lesson[],
  materials: Material[],
  input: ProblemInput,
  opts: RunOptions,
): Promise<Solution> {
  const images = input.images.slice(0, MAX_PHOTOS)
  if (!images.length && !input.text.trim()) throw new AIError('Add a photo of the problem or type it in first.')
  const ordered = units.flatMap((u) => lessons.filter((l) => l.unitId === u.id)).map((l) => l.title)
  const task = solveTask(course.name, { photos: images.length, text: input.text }, ordered)
  const raw = await runStructured(SolveSchema, course, materials, task, { ...opts, images })
  return checkSolution(raw)
}

// ---------- kept on the course ----------

/** Saves a new solution on the course (newest first, capped). */
export async function saveSolved(courseId: string, s: SolvedProblem) {
  await db.transaction('rw', db.courses, async () => {
    const c = await db.courses.get(courseId)
    if (!c) return
    await db.courses.update(courseId, { solved: addSolved(c.solved, s), updatedAt: Date.now() })
  })
}

/** Changes one solved problem (where you got to, done, notes, a new board). */
export async function updateSolved(courseId: string, id: string, patch: Partial<SolvedProblem>) {
  await db.transaction('rw', db.courses, async () => {
    const c = await db.courses.get(courseId)
    if (!c?.solved) return
    await db.courses.update(courseId, { solved: c.solved.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  })
}

export async function deleteSolved(courseId: string, id: string) {
  await db.transaction('rw', db.courses, async () => {
    const c = await db.courses.get(courseId)
    if (!c?.solved) return
    await db.courses.update(courseId, { solved: c.solved.filter((x) => x.id !== id) })
  })
}

/** A problem as one plain line for the list (its math as plain text). */
export const gist = (md: string) =>
  dropMathSigns(md)
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^}]*)\}/g, '$1')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
    .replace(/\\(?:cdot|times)/g, '×')
    .replace(/\\[,;: !]/g, ' ')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/[{}]+/g, '')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export const solveHref = (courseId: string, id?: string) => `/c/${courseId}/solve${id ? `/${id}` : ''}`

// ---------- photos ----------

/** A small JPEG of the photo for the list (about 160 px on its long edge), as a data URL. */
export async function thumbnail(img: Blob, edge = 160): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(img)
    const k = Math.min(1, edge / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(bmp.width * k))
    c.height = Math.max(1, Math.round(bmp.height * k))
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.6)
  } catch {
    return null
  }
}
