// Board lessons: the script she teaches from (parts of short steps), flattened for the player, and made the first
// time a lesson is opened.
import { generateBoard, toQuestion, type RunOptions } from './ai'
import { db, type Lesson, touchCourse, type Unit } from './db'
import { BOARD_KINDS, DIAGRAM_LAYOUTS, type Board, type BoardItem } from './schemas'
import { lineMs, speakable, toLines } from './voice'
import type { CourseData } from '../pages/CourseLayout'

export interface Step {
  part: number
  step: number
  say: string
  /** What she says, cut into the lines her voice reads one by one. */
  lines: string[]
  items: BoardItem[]
  /** The check question this step asks, if any: the lesson waits for your answer after it. */
  question: BoardItem | null
}

export interface Part {
  title: string
  steps: Step[]
}

export const lineId = (p: number, s: number, j: number) => `${p}.${s}.${j}`
export function parseLineId(id: string): { p: number; s: number; j: number } | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(id)
  return m ? { p: +m[1], s: +m[2], j: +m[3] } : null
}

/** Tidies what came back (choices in range, known kinds only) and cuts it into lines. */
export function parts(board: Board): Part[] {
  return board.parts
    .map((pt, p) => ({
      title: pt.title.trim() || `Part ${p + 1}`,
      steps: fold(pt.steps).map((st, s): Step => {
        const items = st.board.map(clean).filter((x): x is BoardItem => !!x)
        const question = items.find((x) => x.kind === 'question') ?? null
        const say = st.say.trim()
        return { part: p, step: s, say, lines: toLines(speakable(say)), items: items.filter((x) => x.kind !== 'question' || x === question), question }
      }),
    }))
    .filter((pt) => pt.steps.length)
}

/** A step with nothing to say has its writing join the step before (or after), so every step is heard. */
function fold(steps: Board['parts'][number]['steps']) {
  const out: { say: string; board: BoardItem[] }[] = []
  let carry: BoardItem[] = []
  for (const st of steps) {
    if (!st.say.trim()) {
      if (out.length) out[out.length - 1].board.push(...st.board)
      else carry.push(...st.board)
      continue
    }
    out.push({ say: st.say, board: [...carry, ...st.board] })
    carry = []
  }
  return out
}

function clean(x: BoardItem): BoardItem | null {
  const kind = BOARD_KINDS.includes(x.kind) ? x.kind : 'point'
  const items = (x.items ?? []).map((i) => String(i).trim()).filter(Boolean)
  const text = String(x.text ?? '').trim()
  if (kind === 'question') {
    if (items.length < 2 || !text) return text ? { ...x, kind: 'point', text, items: [], answer: -1 } : null
    const answer = Number.isInteger(x.answer) && x.answer >= 0 && x.answer < items.length ? x.answer : 0
    return { ...x, kind, text, items: items.slice(0, 5), answer, explain: String(x.explain ?? '').trim() }
  }
  if (kind === 'diagram') {
    const layout = DIAGRAM_LAYOUTS.includes(x.layout) && x.layout !== 'none' ? x.layout : 'flow'
    if (items.length < 2) return text ? { ...x, kind: 'point', text, items: [] } : null
    return { ...x, kind, layout, text, items: items.slice(0, 8) }
  }
  if (kind === 'table' && items.length < 2) return text ? { ...x, kind: 'point', text, items: [] } : null
  if (!text && kind !== 'table') return null
  return { ...x, kind, text, items }
}

/** How long a step takes to say at the current pace (an estimate, for the clock). */
export const stepMs = (s: Step) => s.lines.reduce((n, l) => n + lineMs(l), 0) || 1600

/** What a board item says, in words, for her when you ask about it. */
export function itemText(x: BoardItem): string {
  switch (x.kind) {
    case 'formula':
      return `formula: ${x.text}`
    case 'diagram':
      return `${x.layout} diagram${x.text ? ` "${x.text}"` : ''}: ${x.items.join(' / ')}`
    case 'table':
      return `table${x.text ? ` "${x.text}"` : ''}: ${x.items.join(' ; ')}`
    case 'question':
      return `question: ${x.text} (${x.items.join(' / ')})`
    case 'example':
      return `real-life example: ${x.text}`
    default:
      return x.text
  }
}

const making = new Map<string, Promise<void>>()
/** Makes a lesson's board once: if it is already being made (say, in the background), waits for that instead. */
export function boardFor(data: CourseData, unit: Unit, lesson: Lesson, opts: RunOptions): Promise<void> {
  const busy = making.get(lesson.id)
  if (busy) return busy
  const run = makeBoard(data, unit, lesson, opts).finally(() => making.delete(lesson.id))
  making.set(lesson.id, run)
  return run
}

/** Makes the board for a lesson and saves it. Its check questions also go in the question bank, if the lesson has
 *  none yet, so you can practise them later. */
export async function makeBoard(data: CourseData, unit: Unit, lesson: Lesson, opts: RunOptions) {
  const inUnit = data.lessons.filter((l) => l.unitId === unit.id)
  const board = await generateBoard(data.course, data.units, unit, lesson, inUnit, data.materials, opts)
  if (!parts(board).length) throw new Error("The lesson came back empty. Try again.")
  await db.lessons.update(lesson.id, { board, boardAt: null })
  const has = await db.questions.where({ lessonId: lesson.id }).count()
  if (!has) {
    const qs = parts(board)
      .flatMap((p) => p.steps)
      .map((s) => s.question)
      .filter((q): q is BoardItem => !!q)
      .map((q, i) => {
        const made = toQuestion(
          {
            type: 'mcq',
            difficulty: 'easy',
            prompt: q.text,
            choices: q.items,
            correct: [q.answer],
            explanation: q.explain,
            modelAnswer: '',
            rubric: [],
            lessonTitle: lesson.title,
          },
          data.course.id,
          data.lessons,
          unit.id,
          'lesson',
        )
        return made && { ...made, createdAt: made.createdAt + i }
      })
      .filter((q) => !!q)
    if (qs.length) await db.questions.bulkAdd(qs)
  }
  await touchCourse(data.course.id)
}
