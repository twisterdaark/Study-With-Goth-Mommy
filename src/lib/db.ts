import Dexie, { type EntityTable } from 'dexie'
import type { Board } from './schemas'
import type { CourseExam } from './examPlan'
import type { SrsState } from './srs'
import type { TeachLang } from './settings'
import type { ExamFormat } from './examFormat'
import type { ExamFocus } from './examFocus'
import type { TeachTry } from './teachback'
import type { SolvedProblem } from './solve'
import { IDBKeyRange as FakeKeyRange, indexedDB as fakeIndexedDB } from 'fake-indexeddb'

/** Some frames (an artifact served from an opaque origin) have no IndexedDB: keep data in memory there and let the
 *  cloud sync (lib/sync.ts) hold the real copy. */
export const memoryOnly = (() => {
  try {
    return !window.indexedDB || typeof window.indexedDB.open !== 'function'
  } catch {
    return true
  }
})()

export type QuestionType = 'mcq' | 'multi' | 'truefalse' | 'short' | 'essay'
export type Difficulty = 'easy' | 'medium' | 'hard'

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Multiple choice',
  multi: 'Select all that apply',
  truefalse: 'True / False',
  short: 'Short answer',
  essay: 'Essay',
}

export interface Course {
  id: string
  name: string
  description: string
  overview: string
  createdAt: number
  updatedAt: number
  /** Every formula in the course, grouped by topic (made on request from the Formulas tab). Kept on the course row,
   *  so it syncs and backs up with the course without a table of its own. */
  formulaSheet?: FormulaSheet | null
  /** Your exam in it (date, time, where you start from), for the exam plan (lib/examPlan.ts). */
  exam?: CourseExam | null
  /** The shape of the student's real exam (lib/examFormat.ts), for one-click mocks on the Exams page. */
  examFormat?: ExamFormat | null
  /** How much each unit is likely to count on the exam, ranked by Claude on request (lib/examFocus.ts); the exam plan
   *  orders its work by it. */
  examFocus?: ExamFocus | null
  /** Problems she solved on the board from your photos or typed questions, newest first (lib/solve.ts). */
  solved?: SolvedProblem[]
  /** The language she teaches this course in (unset: the default in Settings). */
  lang?: TeachLang | null
}

/** One symbol in a formula: `symbol` is LaTeX (no $). */
export interface FormulaSymbol {
  symbol: string
  meaning: string
  /** Empty when it has none. */
  units: string
}

export interface Formula {
  name: string
  /** LaTeX, no $ signs. */
  latex: string
  symbols: FormulaSymbol[]
  /** The situation that calls for it. */
  whenToUse: string
  /** Words or phrases in a question that tell you to reach for it. */
  cues: string[]
  gotcha: string
  /** A one-line worked example (Markdown, $...$ for math). */
  example: string
}

export interface FormulaGroup {
  topic: string
  /** The course unit it belongs to, when one fits. */
  unitId: string | null
  /** "Which one do I use?": how to tell its similar formulas apart. Empty when there's nothing to confuse. */
  whichOne: string
  formulas: Formula[]
}

export interface FormulaSheet {
  /** Empty when the materials have no formulas. */
  groups: FormulaGroup[]
  madeAt: number
}

/** A file or pasted text the student gave us. */
export interface Material {
  id: string
  courseId: string
  name: string
  /** pdf and image are sent to Claude as-is; text was extracted in the browser. */
  kind: 'pdf' | 'image' | 'text'
  mediaType: string
  /** base64 for pdf/image, plain text for text */
  data: string
  /** Text pulled out of a PDF in the browser (what Claude reads when the app runs inside Claude). */
  text?: string
  bytes: number
  included: boolean
  addedAt: number
}

export interface Unit {
  id: string
  courseId: string
  order: number
  title: string
  summary: string
  objectives: string[]
  /** The whole unit as one short summary lesson (made on request), where you got to in it, when you finished it,
   *  and the sticky notes you left on it. */
  recap?: Board | null
  recapAt?: { part: number; step: number } | null
  recapDoneAt?: number | null
  recapNotes?: MyNote[]
  /** Your last few "Teach it back" tries on the whole unit (lib/teachback.ts). */
  teachBack?: TeachTry[]
}

export interface KeyTerm {
  term: string
  definition: string
}

export interface Lesson {
  id: string
  courseId: string
  unitId: string
  order: number
  title: string
  summary: string
  /** Markdown; empty until the lesson is generated. */
  content: string
  keyTerms: KeyTerm[]
  generatedAt: number | null
  completedAt: number | null
  /** The lesson as she teaches it on the board (made the first time it is opened). */
  board?: Board | null
  /** Where you got to on the board, to pick up from there. */
  boardAt?: { part: number; step: number } | null
  /** When you last opened it (a lesson you've opened but not finished shows as in progress). */
  openedAt?: number | null
  /** Sticky notes you left on the board yourself. */
  myNotes?: MyNote[]
  /** The lesson's quick summary (about 2 minutes, made on request), where you got to in it, when you finished it,
   *  and your sticky notes on it. Finishing the summary doesn't mark the full lesson done. */
  quick?: Board | null
  quickAt?: { part: number; step: number } | null
  quickDoneAt?: number | null
  quickNotes?: MyNote[]
  /** Spaced-review state of each key-term flashcard you've studied, by term (lib/srs.ts). */
  cardSrs?: Record<string, SrsState>
  /** Your last few "Teach it back" tries on this lesson (lib/teachback.ts). */
  teachBack?: TeachTry[]
}

/** A sticky note you left on her board. */
export interface MyNote {
  id: string
  /** The part of the lesson it's on. */
  part: number
  /** The board item it sits under (`part.step.item`), or `part.top` for the top of the part. */
  at: string
  text: string
  createdAt: number
}

export interface Question {
  id: string
  courseId: string
  unitId: string | null
  lessonId: string | null
  type: QuestionType
  difficulty: Difficulty
  prompt: string
  /** Options for mcq / multi / truefalse. */
  choices: string[]
  /** Indexes into choices that are correct. */
  correct: number[]
  explanation: string
  /** For short / essay: what a full-marks answer covers. */
  modelAnswer: string
  rubric: string[]
  source: 'bank' | 'lesson' | 'exam'
  starred: boolean
  createdAt: number
  /** Spaced-review state, once you got it wrong (or starred it) and it joined the review queue (lib/srs.ts). */
  srs?: SrsState
}

export interface AnswerRecord {
  questionId: string
  /** Chosen indexes for choice questions. */
  selected: number[]
  /** Written answer for short / essay. */
  text: string
  /** 0..1, null until graded. */
  score: number | null
  feedback: string
}

export interface Attempt {
  id: string
  courseId: string
  mode: 'practice' | 'exam'
  title: string
  questionIds: string[]
  answers: AnswerRecord[]
  /** Seconds; 0 = untimed. */
  timeLimit: number
  startedAt: number
  finishedAt: number | null
  /** 0..1 overall, null until finished and graded. */
  score: number | null
  summary: string
  /** When you last opened it or answered something (unset on old rows: startedAt stands in). */
  touchedAt?: number
  /** The question you were on when you left (0-based). */
  at?: number
  /** Exam questions you flagged for review (0-based). */
  flags?: number[]
  /** The lesson or unit a quick quiz was started from ("Quiz me on this"), for the way back. */
  from?: { kind: 'lesson' | 'unit'; id: string }
}

export interface ChatMessage {
  id: string
  courseId: string
  role: 'user' | 'assistant'
  text: string
  createdAt: number
  /** Names of files or photos attached to this message. */
  attachments?: string[]
}

class StudyDB extends Dexie {
  courses!: EntityTable<Course, 'id'>
  materials!: EntityTable<Material, 'id'>
  units!: EntityTable<Unit, 'id'>
  lessons!: EntityTable<Lesson, 'id'>
  questions!: EntityTable<Question, 'id'>
  attempts!: EntityTable<Attempt, 'id'>
  chats!: EntityTable<ChatMessage, 'id'>

  constructor() {
    super('study-with-goth-mommy', memoryOnly ? { indexedDB: fakeIndexedDB, IDBKeyRange: FakeKeyRange } : undefined)
    this.version(1).stores({
      courses: 'id, updatedAt',
      materials: 'id, courseId',
      units: 'id, courseId, order',
      lessons: 'id, courseId, unitId, order',
      questions: 'id, courseId, unitId, lessonId, type',
      attempts: 'id, courseId, startedAt',
      chats: 'id, courseId, createdAt',
    })
  }
}

export const db = new StudyDB()

export const uid = () => crypto.randomUUID()

export async function touchCourse(courseId: string) {
  await db.courses.update(courseId, { updatedAt: Date.now() })
}

export async function deleteCourse(courseId: string) {
  await db.transaction('rw', [db.courses, db.materials, db.units, db.lessons, db.questions, db.attempts, db.chats], async () => {
    await db.materials.where({ courseId }).delete()
    await db.units.where({ courseId }).delete()
    await db.lessons.where({ courseId }).delete()
    await db.questions.where({ courseId }).delete()
    await db.attempts.where({ courseId }).delete()
    await db.chats.where({ courseId }).delete()
    await db.courses.delete(courseId)
  })
}
