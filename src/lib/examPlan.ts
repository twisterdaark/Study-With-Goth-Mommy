// The exam planner: what to do each day until each exam, worked out from what's stored (no AI call), so it is rebuilt
// on every change and can be tested. Tasks keep the same id between rebuilds. Whatever isn't done by the end of its
// day rolls forward on its own, and when the rest no longer fits before the exam, the least useful tasks are left out
// (full lessons first) instead of overflowing a day.
//
// It reads the other study features rather than keeping its own copies: the review queue (lib/review.ts) gives a
// "Reviews due" task each day there's something due, the weak-spots report (lib/weakspots.ts) says which units are
// weak and in what order, the real exam's format (lib/examFormat.ts) shapes the mock exam, and Claude's ranking of
// the units by exam weight (lib/examFocus.ts, optional) orders the work.
import { escapeMoney } from './money'
import type { Attempt, Course, Lesson, Question, Unit } from './db'
import { byFocus, coverOrder } from './examFocus'
import { describeFormat, totalQuestions } from './examFormat'
import { dueItems, questionSrs, type ReviewItem } from './review'
import { isDue, readSrs } from './srs'
import { courseWeakSpots, WEAK } from './weakspots'

export type ExamLevel = 'scratch' | 'some' | 'revise'

/** A course's exam, kept on the course row (so it syncs and backs up with it). */
export interface CourseExam {
  /** When the exam starts. */
  at: number
  /** Where you start from. */
  level: ExamLevel
  /** When the plan was made (quizzes and mock exams count from then). */
  setAt: number
  /** Tasks ticked off by hand: task id -> when. */
  done?: Record<string, number>
}

export const LEVELS: { id: ExamLevel; label: string; note: string }[] = [
  { id: 'scratch', label: 'From scratch', note: 'I haven’t studied it yet' },
  { id: 'some', label: 'I know some', note: 'Parts of it are new to me' },
  { id: 'revise', label: 'Just revising', note: 'I’ve learned it, now I drill it' },
]

export type TaskKind = 'reviews' | 'unit' | 'quick' | 'full' | 'quiz' | 'formulas' | 'mistakes' | 'mock' | 'eve'

/** About how long each kind of task takes you (her teaching time plus a little for notes and thinking). Reviews and a
 *  mock of the real exam are sized by what's in them. */
export const TASK_MINUTES: Record<TaskKind, number> = { reviews: 10, unit: 10, quick: 5, full: 15, quiz: 10, formulas: 15, mistakes: 20, mock: 60, eve: 20 }

/** How much a task matters: 0 must happen, 5 only when there's time. The highest goes first when the plan is squeezed. */
const WEIGHT: Record<TaskKind, number> = { eve: 0, reviews: 1, unit: 1, quiz: 2, mock: 2, formulas: 3, quick: 4, mistakes: 4, full: 5 }

/** What the task list calls each kind (singular, plural). */
export const KIND_NAMES: Record<TaskKind, [string, string]> = {
  reviews: ['review session', 'review sessions'],
  unit: ['unit summary', 'unit summaries'],
  quick: ['quick summary', 'quick summaries'],
  full: ['full lesson', 'full lessons'],
  quiz: ['practice quiz', 'practice quizzes'],
  formulas: ['formula review', 'formula reviews'],
  mistakes: ['review of your mistakes', 'reviews of your mistakes'],
  mock: ['mock exam', 'mock exams'],
  eve: ['last look', 'last looks'],
}

/** The title a "redo your mistakes" quiz is saved under (finishing one ticks the task). */
export const MISTAKES_TITLE = 'Mistakes review'

export interface PlanTask {
  /** Stable across rebuilds: `<course>:<kind>:<unit or lesson>`. */
  id: string
  courseId: string
  kind: TaskKind
  title: string
  /** Where it sits, e.g. "Unit 2 · Membranes". */
  sub: string
  minutes: number
  /** The route that opens it. */
  link: string
  done: boolean
  /** When it was done (real progress or a tick), else null. */
  doneAt: number | null
  /** Done by hand only (so the tick can come off again). */
  ticked: boolean
  weight: number
  unitId?: string
}

export interface PlanCourseData {
  course: Course
  units: Unit[]
  lessons: Lesson[]
  questions: Question[]
  attempts: Attempt[]
}

export interface PlanInput {
  now: number
  /** Courses with an exam set (others are ignored). */
  courses: PlanCourseData[]
  /** How long you can study on a normal day. */
  minutesPerDay: number
  /** Other amounts for some days, by day key (YYYY-MM-DD). An exam day you set yourself isn't halved. */
  perDay?: Record<string, number>
  /** What the plan had down for the last day you had it open before today (task ids), to tell what moved on. */
  scheduled?: { day: string; ids: string[] } | null
}

export interface PlanExam {
  courseId: string
  name: string
  at: number
  level: ExamLevel
  /** Calendar days from today to the exam's day (0 = today). */
  daysLeft: number
  /** Short on time: coverage first, practice after each unit, full lessons only where you're weak. */
  crunch: boolean
  /** Tasks in its plan, and how many are done. */
  total: number
  doneCount: number
  /** Minutes of planned work still to do. */
  leftMinutes: number
}

export interface PlanDay {
  /** YYYY-MM-DD, local time. */
  key: string
  start: number
  /** Minutes you can study that day (what's left of today, half on an exam day). */
  budget: number
  /** Today's done tasks first, then what's planned, in order. */
  tasks: PlanTask[]
  /** Minutes of the tasks shown (done ones included). */
  minutes: number
  /** Courses whose exam is that day. */
  exams: string[]
  /** Courses whose exam is the next day (the day is theirs alone). */
  eveOf: string[]
}

export interface Plan {
  days: PlanDay[]
  /** Exams still ahead, nearest first. */
  exams: PlanExam[]
  /** Exams whose time has passed. */
  past: { courseId: string; name: string; at: number }[]
  /** Tasks from an earlier day's plan that still aren't done (moved on to today or later). */
  behind: number
  /** Where they went, and which day they were from (YYYY-MM-DD). */
  carried: Carried
  /** Tasks left out because they no longer fit. */
  dropped: PlanTask[]
  /** How it's going, in plain words ('' when all is well). */
  note: string
}

export interface Carried {
  today: number
  later: number
  from: string
}

// ---------- days ----------

const pad = (n: number) => String(n).padStart(2, '0')
export function dayStart(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
export function addDays(t: number, n: number): number {
  const d = new Date(t)
  d.setDate(d.getDate() + n)
  return d.getTime()
}
export function dayKey(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** Whole calendar days from `from`'s day to `to`'s day. */
export function daysBetween(from: number, to: number): number {
  return Math.round((dayStart(to) - dayStart(from)) / 86_400_000)
}

/** "today at 14:00", "tomorrow at 09:00", "in 3 days" (and "now" once it has started). */
export function countdown(at: number, now: number): string {
  if (at <= now) return 'now'
  const d = daysBetween(now, at)
  const time = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (d === 0) return `today at ${time}`
  if (d === 1) return `tomorrow at ${time}`
  return `in ${d} days`
}

/** "45 min", "2 h", "2 h 30 min". */
export function hoursText(min: number): string {
  const m = Math.max(0, Math.round(min))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

// ---------- how you're doing on each unit ----------

export interface UnitScore {
  /** 0..1 over every graded answer on the unit in finished attempts (null when none). */
  score: number | null
  /** Answers counted. */
  n: number
}

/** Answers needed before a unit is judged weak or strong (one unlucky question shouldn't add four full lessons). */
export const MIN_ANSWERS = 3
/** 85% or more is strong. Weak is the weak-spots report's line (under 80%). */
export const STRONG = 0.85

export interface Standing {
  scores: Map<string, UnitScore>
  /** Weak units, weakest first (the weak-spots report's order). */
  weak: string[]
}

/** How you stand on each unit, from the weak-spots report (lib/weakspots.ts), the one place unit scores are worked out. */
export function unitStanding(units: Unit[], lessons: Lesson[], questions: Question[], attempts: Attempt[]): Standing {
  const ws = courseWeakSpots(attempts, new Map(questions.map((q) => [q.id, q])), units, lessons)
  const scores = new Map<string, UnitScore>(units.map((u) => [u.id, { score: null, n: 0 }]))
  for (const s of ws.spots) if (scores.has(s.unitId)) scores.set(s.unitId, { score: s.score, n: s.n })
  const weak = ws.spots.filter((s) => scores.has(s.unitId) && isWeak({ score: s.score, n: s.n })).map((s) => s.unitId)
  return { scores, weak }
}
/** Enough answers to judge, and under the weak-spots line. */
export const isWeak = (s: UnitScore | undefined) => !!s && s.n >= MIN_ANSWERS && s.score != null && s.score < WEAK
/** Enough answers to judge, and 85% or more. */
export const isStrong = (s: UnitScore | undefined) => !!s && s.n >= MIN_ANSWERS && s.score != null && s.score >= STRONG

const MATHY = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\(.+?\\\)|(?<![\\$])\$[^\s$](?:[^$\n]*?[^\s\\$])?\$(?!\d)|\\frac|\\sum|\\int/
/** Worth a formula review: the sheet has formulas, or (no sheet made yet) the lessons have math in them. */
export function hasFormulas(course: Course, lessons: Lesson[]): boolean {
  const sheet = course.formulaSheet
  if (sheet) return sheet.groups.some((g) => g.formulas.length > 0)
  return lessons.some((l) => MATHY.test(escapeMoney(l.content)) || MATHY.test(escapeMoney(l.summary)))
}

// ---------- reviews due today ----------

/** About how long one review takes: a flashcard is a flip, an essay is a think. */
const REVIEW_MIN: Record<'card' | Question['type'], number> = { card: 0.5, truefalse: 0.75, mcq: 1, multi: 1.5, short: 2, essay: 4 }
const reviewMinutes = (items: ReviewItem[]) =>
  Math.min(60, Math.max(5, Math.ceil(items.reduce((n, it) => n + REVIEW_MIN[it.kind === 'card' ? 'card' : it.type], 0) / 5) * 5))

export interface ReviewLoad {
  /** Due today, quickest first. */
  due: ReviewItem[]
  /** Reviewed today and no longer due (rated, or answered right while due). */
  doneToday: number
  /** When the last of those was reviewed. */
  lastAt: number | null
  /** Has any question joined the review queue (so it is how your mistakes come back)? */
  queued: boolean
}

/** A course's review queue as of now (lib/review.ts). */
export function reviewLoad(c: Pick<PlanCourseData, 'questions' | 'lessons'>, now: number): ReviewLoad {
  const due = dueItems(c, now)
  const today = dayStart(now)
  let doneToday = 0
  let lastAt: number | null = null
  const seen = (s: ReturnType<typeof readSrs>) => {
    if (!s || s.last < today || isDue(s, now)) return
    doneToday++
    lastAt = Math.max(lastAt ?? 0, s.last)
  }
  let queued = false
  for (const q of c.questions) {
    const s = questionSrs(q)
    if (s) queued = true
    seen(s)
  }
  for (const l of c.lessons) for (const v of Object.values(l.cardSrs ?? {})) seen(readSrs(v))
  return { due, doneToday, lastAt, queued }
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

// ---------- the tasks of one course ----------

interface Lane {
  courseId: string
  name: string
  exam: CourseExam
  /** Its exam's day, counted from the first day of the schedule. */
  day: number
  /** In the order to do them. */
  tasks: PlanTask[]
  /** Mock exam and last look: on the day before the exam. */
  pins: PlanTask[]
}

/** A real exam longer than this gets a half-length mock in the plan (same pace, half the questions). */
export const MOCK_FULL_MAX = 120

/**
 * Every task of a course's plan in study order (done ones too), and the two that belong to the day before the exam.
 * Today's reviews, when there are any, come first.
 */
export function courseTasks(c: PlanCourseData, crunch: boolean, now = Date.now()): { tasks: PlanTask[]; pins: PlanTask[] } {
  const exam = c.course.exam!
  const cid = c.course.id
  const sorted = [...c.units].sort((a, b) => a.order - b.order)
  const units = coverOrder(c.course, sorted)
  const lessonsOf = (u: Unit) => c.lessons.filter((l) => l.unitId === u.id).sort((a, b) => a.order - b.order)
  const { scores, weak: weakIds } = unitStanding(sorted, c.lessons, c.questions, c.attempts)
  const ticks = exam.done ?? {}
  const after = (a: Attempt) => a.finishedAt != null && a.finishedAt >= exam.setAt
  const num = (u: Unit) => sorted.indexOf(u) + 1

  const make = (kind: TaskKind, key: string, title: string, sub: string, link: string, auto: number | null | undefined, unitId?: string, minutes = TASK_MINUTES[kind]): PlanTask => {
    const id = `${cid}:${kind}${key ? `:${key}` : ''}`
    const tick = ticks[id]
    const doneAt = auto ?? tick ?? null
    return { id, courseId: cid, kind, title, sub, minutes, link, done: doneAt != null, doneAt, ticked: !auto && tick != null, weight: WEIGHT[kind], unitId }
  }
  const unitTask = (u: Unit) => make('unit', u.id, `Unit ${num(u)} summary`, u.title, `/c/${cid}/unit/${u.id}`, u.recapDoneAt, u.id)
  const quizTask = (u: Unit) => {
    const hit = c.attempts.filter((a) => after(a) && a.from?.kind === 'unit' && a.from.id === u.id).sort((a, b) => a.finishedAt! - b.finishedAt!)[0]
    return make('quiz', u.id, `Practice quiz: Unit ${num(u)}`, u.title, `/c/${cid}/plan/quiz/${u.id}`, hit?.finishedAt, u.id)
  }
  const quickTasks = (u: Unit) =>
    lessonsOf(u).map((l) => make('quick', l.id, `Quick summary: ${l.title}`, `Unit ${num(u)} · ${u.title}`, `/c/${cid}/lesson/${l.id}?mode=summary`, l.quickDoneAt ?? l.completedAt, u.id))
  const fullTasks = (u: Unit) =>
    lessonsOf(u).map((l) => make('full', l.id, `Full lesson: ${l.title}`, `Unit ${num(u)} · ${u.title}`, `/c/${cid}/lesson/${l.id}?mode=full`, l.completedAt, u.id))
  const formulas = hasFormulas(c.course, c.lessons) ? [make('formulas', '', 'Formula sheet review', 'Every formula, when to use it, the traps', `/c/${cid}/formulas`, null)] : []

  // Today's reviews: the cards and questions due (your mistakes come back here), sized by how many there are. The id
  // is the day's, so tomorrow's reviews are a new task; it is done once nothing is due any more today.
  const load = reviewLoad(c, now)
  const reviews: PlanTask[] = []
  if (load.due.length || load.doneToday) {
    const cards = load.due.filter((x) => x.kind === 'card').length
    const qs = load.due.length - cards
    const sub = load.due.length ? `${[cards && plural(cards, 'card'), qs && plural(qs, 'question')].filter(Boolean).join(' · ')} · before you forget` : 'All caught up for today'
    const open = load.due.length > 0
    reviews.push(
      make('reviews', dayKey(now), open ? `Reviews due (${load.due.length})` : `Reviews done (${load.doneToday})`, sub, `/c/${cid}/review`, open ? null : load.lastAt, undefined, open ? reviewMinutes(load.due) : 5),
    )
  }
  // Your mistakes come back through the review queue once it has questions in it (the daily reviews above), so the
  // one-off "Redo your mistakes" quiz is only for a course whose queue is still empty.
  const mistakesDone = c.attempts.filter((a) => after(a) && a.mode === 'practice' && a.title.startsWith(MISTAKES_TITLE)).sort((a, b) => a.finishedAt! - b.finishedAt!)[0]
  const mistakes = load.queued && !mistakesDone ? [] : [make('mistakes', '', 'Redo your mistakes', 'The questions you got wrong, once more', `/c/${cid}/plan/mistakes`, mistakesDone?.finishedAt)]

  // Weak units weakest first (the weak-spots report's order); the rest by how much they count on the exam.
  const byId = new Map(sorted.map((u) => [u.id, u]))
  const weak = weakIds.map((id) => byId.get(id)!).filter(Boolean)
  const deeper = [...weak, ...byFocus(c.course, sorted.filter((u) => !weak.includes(u)))]
  let tasks: PlanTask[]
  if (exam.level === 'revise') {
    tasks = [...units.flatMap((u) => [unitTask(u), quizTask(u)]), ...formulas, ...weak.flatMap(quickTasks), ...mistakes, ...weak.flatMap(fullTasks)]
  } else if (crunch) {
    // Coverage first: every unit's summary with a quiz straight after it, then each unit's lessons in quick form
    // (weak units first; a unit you already know well is skipped when you said you know some), then full lessons
    // only where your quiz scores are low.
    const skip = (u: Unit) => exam.level === 'some' && isStrong(scores.get(u.id))
    tasks = [
      ...units.flatMap((u) => [unitTask(u), quizTask(u)]),
      ...formulas,
      ...deeper.filter((u) => !skip(u)).flatMap(quickTasks),
      ...mistakes,
      ...weak.flatMap(fullTasks),
    ]
  } else if (exam.level === 'scratch') {
    // Time enough to learn it properly: each unit's full lessons, a quiz, then its summary as a recap.
    tasks = [...units.flatMap((u) => [...fullTasks(u), quizTask(u), unitTask(u)]), ...formulas, ...mistakes]
  } else {
    tasks = [
      ...units.flatMap((u) => [unitTask(u), ...(isStrong(scores.get(u.id)) ? [] : quickTasks(u)), quizTask(u)]),
      ...formulas,
      ...weak.flatMap(fullTasks),
      ...mistakes,
    ]
  }
  // The mock: a mock of the real exam when its format is set (half length for a long paper), else a timed exam.
  const mock = c.attempts.filter((a) => after(a) && a.mode === 'exam').sort((a, b) => a.finishedAt! - b.finishedAt!)[0]
  const fmt = c.course.examFormat
  let mockTask: PlanTask
  if (fmt && totalQuestions(fmt) > 0) {
    const half = fmt.minutes > MOCK_FULL_MAX
    const mins = fmt.minutes ? (half ? Math.round(fmt.minutes / 2) : fmt.minutes) + 10 : TASK_MINUTES.mock
    mockTask = make(
      'mock',
      '',
      half ? 'Mock of your real exam, half length' : 'Mock of your real exam',
      `${describeFormat(fmt)}${half ? ' (half of it)' : ''} · then read what you missed`,
      `/c/${cid}/plan/mock${half ? '?half=1' : ''}`,
      mock?.finishedAt,
      undefined,
      mins,
    )
  } else mockTask = make('mock', '', 'Mock exam, timed like the real one', 'All units · then read what you missed', `/c/${cid}/exams`, mock?.finishedAt)
  const pins = [
    mockTask,
    make('eve', '', 'Last look, then sleep', 'Your misses, the traps and every unit on one page', `/c/${cid}/last-look`, null),
  ]
  return { tasks: [...reviews, ...tasks], pins }
}

// ---------- placing tasks on days ----------

interface DaySlot {
  key: string
  start: number
  budget: number
  exams: string[]
  eveOf: string[]
}

interface Placed {
  /** Task id -> day index. */
  at: Map<string, number>
  /** Task ids in the order they were placed. */
  order: string[]
  /** Per course, the tasks that found no day. */
  left: Map<string, PlanTask[]>
}

const sumMin = (ts: PlanTask[]) => ts.reduce((n, t) => n + t.minutes, 0)

/** The courses whose tasks may go on day `i`: exams after that day, and only the next day's exam(s) on the eve. */
function allowedOn(i: number, lanes: Lane[]): Lane[] {
  const eve = lanes.filter((l) => l.day === i + 1)
  return lanes.filter((l) => l.day > i && (!eve.length || eve.includes(l)))
}

function place(days: DaySlot[], lanes: Lane[]): Placed {
  const at = new Map<string, number>()
  const order: string[] = []
  const queue = new Map(lanes.map((l) => [l.courseId, [...l.tasks]]))
  const pinsLeft = new Map(lanes.map((l) => [l.courseId, [...l.pins]]))
  const allowed = days.map((_, i) => allowedOn(i, lanes))
  // Room on day j only one course can use (its eve, or the days after every other exam), after its pins.
  const sole = days.map((d, j) => (allowed[j].length === 1 ? Math.max(0, d.budget - (lanes.find((l) => l.day === j + 1) === allowed[j][0] ? sumMin(allowed[j][0].pins) : 0)) : 0))
  const soleAhead = (l: Lane, i: number) => {
    let n = 0
    for (let j = i + 1; j < Math.min(l.day, days.length); j++) if (allowed[j].length === 1 && allowed[j][0] === l) n += sole[j]
    return n
  }
  days.forEach((d, i) => {
    let room = d.budget
    // the day before an exam: the mock exam and the last look are kept room for first (they go last in the day)
    const pinsToday: PlanTask[] = []
    for (const l of lanes.filter((x) => x.day === i + 1)) {
      const ps = pinsLeft.get(l.courseId)!
      for (const p of [...ps])
        if (p.minutes <= room) {
          pinsToday.push(p)
          room -= p.minutes
          ps.splice(ps.indexOf(p), 1)
        }
    }
    const take = (l: Lane, more: (t: PlanTask) => boolean) => {
      const q = queue.get(l.courseId)!
      while (q.length && q[0].minutes <= room && more(q[0])) {
        const t = q.shift()!
        at.set(t.id, i)
        order.push(t.id)
        room -= t.minutes
      }
    }
    // 0. today's reviews first: they are due today and quick
    if (i === 0) for (const l of allowed[i]) take(l, (t) => t.kind === 'reviews')
    // 1. each exam takes what can't wait for the days only it can use (nearest exam first)
    for (const l of allowed[i]) {
      let need = sumMin(queue.get(l.courseId)!) - soleAhead(l, i)
      take(l, (t) => {
        if (need <= 0) return false
        need -= t.minutes
        return true
      })
    }
    // 2. whatever room is left, nearest exam first: getting ahead never hurts
    for (const l of allowed[i]) take(l, () => true)
    for (const p of pinsToday) {
      at.set(p.id, i)
      order.push(p.id)
    }
  })
  const left = new Map(lanes.map((l) => [l.courseId, [...queue.get(l.courseId)!, ...pinsLeft.get(l.courseId)!]]))
  return { at, order, left }
}

/** Places every lane's tasks, leaving out the least useful ones until everything fits. */
function fit(days: DaySlot[], lanes: Lane[]): { placed: Placed; dropped: PlanTask[] } {
  const dropped: PlanTask[] = []
  const remove = (t: PlanTask) => {
    for (const l of lanes) {
      for (const arr of [l.tasks, l.pins]) {
        const k = arr.indexOf(t)
        if (k >= 0) arr.splice(k, 1)
      }
    }
    dropped.push(t)
  }
  for (let guard = 0; guard < 5000; guard++) {
    const placed = place(days, lanes)
    const over = lanes.filter((l) => placed.left.get(l.courseId)!.length)
    if (!over.length) return { placed, dropped }
    // A mock exam or last look that doesn't fit its day can't be helped by moving anything else: it goes.
    const pin = over.flatMap((l) => placed.left.get(l.courseId)!.filter((t) => l.pins.includes(t)))
    if (pin.length) {
      pin.forEach(remove)
      continue
    }
    // The nearest exam that doesn't fit. What can go: its own tasks, and the tasks of nearer exams that sit on days it
    // could use. The least important goes first; on a tie the farther exam gives way, then the later task.
    const e = over[0]
    const cands: { t: PlanTask; day: number; seq: number }[] = []
    for (const l of lanes) {
      if (l === e) l.tasks.forEach((t, seq) => cands.push({ t, day: l.day, seq }))
      else if (l.day <= e.day)
        l.tasks.forEach((t, seq) => {
          const d = placed.at.get(t.id)
          if (d !== undefined && allowedOn(d, lanes).includes(e)) cands.push({ t, day: l.day, seq })
        })
    }
    if (!cands.length) {
      placed.left.get(e.courseId)!.forEach(remove)
      continue
    }
    cands.sort((a, b) => b.t.weight - a.t.weight || b.day - a.day || b.seq - a.seq)
    remove(cands[0].t)
  }
  return { placed: place(days, lanes), dropped }
}

// ---------- the whole plan ----------

/** Minutes left today to plan in: until half past midnight, at least nothing. */
function minutesLeftToday(now: number): number {
  return Math.max(0, Math.floor((addDays(dayStart(now), 1) + 30 * 60_000 - now) / 60_000))
}

function slots(from: number, count: number, lanes: { courseId: string; day: number }[], minutesPerDay: number, perDay: Record<string, number>): DaySlot[] {
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(from, i)
    const key = dayKey(start)
    const exams = lanes.filter((l) => l.day === i).map((l) => l.courseId)
    const own = perDay[key]
    // an exam day has half a normal day, unless you set that day's hours yourself
    const budget = own != null ? Math.max(0, own) : exams.length ? Math.round(minutesPerDay / 2) : minutesPerDay
    return { key, start, budget, exams, eveOf: lanes.filter((l) => l.day === i + 1).map((l) => l.courseId) }
  })
}

export function buildPlan(input: PlanInput): Plan {
  const { now, minutesPerDay } = input
  const perDay = input.perDay ?? {}
  const today = dayStart(now)
  const withExam = input.courses.filter((c) => c.course.exam)
  const past = withExam.filter((c) => c.course.exam!.at <= now).map((c) => ({ courseId: c.course.id, name: c.course.name, at: c.course.exam!.at }))
  const ahead = withExam.filter((c) => c.course.exam!.at > now).sort((a, b) => a.course.exam!.at - b.course.exam!.at)
  const none: Carried = { today: 0, later: 0, from: '' }
  if (!ahead.length) return { days: [], exams: [], past, behind: 0, carried: none, dropped: [], note: '' }

  const lastDay = Math.max(...ahead.map((c) => daysBetween(now, c.course.exam!.at)))
  const count = lastDay + 1
  const dayOf = (c: PlanCourseData) => daysBetween(now, c.course.exam!.at)
  const lanesFor = (pick: (c: PlanCourseData) => boolean) =>
    ahead.map((c): Lane => {
      const all = courseTasks(c, pick(c), now)
      return { courseId: c.course.id, name: c.course.name, exam: c.course.exam!, day: dayOf(c), tasks: all.tasks, pins: all.pins }
    })
  // What you did today that a plan has in it (either way of planning), so today shows it ticked and counts its time.
  const doneToday = dedupe(
    ahead.flatMap((c) => [true, false].flatMap((crunch) => Object.values(courseTasks(c, crunch, now)).flat())),
  )
    .filter((t) => t.doneAt != null && t.doneAt >= today)
    .sort((a, b) => a.doneAt! - b.doneAt!)
  const doneTodayMin = sumMin(doneToday)
  const days = slots(
    today,
    count,
    ahead.map((c) => ({ courseId: c.course.id, day: dayOf(c) })),
    minutesPerDay,
    perDay,
  )
  days[0].budget = Math.max(0, Math.min(days[0].budget - doneTodayMin, minutesLeftToday(now)))

  // Short on time: the exam is within a week, or learning it properly doesn't fit in the days you have.
  const crunchOf = new Map<string, boolean>()
  for (const c of ahead) {
    const day = daysBetween(now, c.course.exam!.at)
    if (day <= 7) {
      crunchOf.set(c.course.id, true)
      continue
    }
    const calm = courseTasks(c, false, now)
    const need = sumMin([...calm.tasks, ...calm.pins].filter((t) => !t.done))
    const room = days.slice(0, day).reduce((n, d) => n + d.budget, 0)
    crunchOf.set(c.course.id, need > room)
  }
  const lanes = lanesFor((c) => crunchOf.get(c.course.id)!)
  // an exam today has nothing left to plan
  const open = lanes.map((l) => (l.day === 0 ? { ...l, tasks: [], pins: [] } : { ...l, tasks: l.tasks.filter((t) => !t.done), pins: l.pins.filter((t) => !t.done) }))
  const { placed, dropped } = fit(days, open)

  // What the plan had down for an earlier day and still isn't done: where it has moved to now.
  const byId = new Map(lanes.flatMap((l) => [...l.tasks, ...l.pins]).map((t) => [t.id, t]))
  const carried = carriedOver(input.scheduled, now, byId, placed.at)
  const behind = carried.today + carried.later

  // The days: today's done tasks first, then what's planned.
  const outDays: PlanDay[] = days.map((d, i) => {
    const planned = placed.order.filter((id) => placed.at.get(id) === i).map((id) => byId.get(id)!)
    const tasks = i === 0 ? [...doneToday, ...planned] : planned
    return { key: d.key, start: d.start, budget: i === 0 ? d.budget + doneTodayMin : d.budget, tasks, minutes: sumMin(tasks), exams: d.exams, eveOf: d.eveOf }
  })

  const droppedIds = new Set(dropped.map((t) => t.id))
  const exams: PlanExam[] = lanes.map((l) => {
    // the course's own plan (a day's reviews come and go, so they count in the time left only)
    const all = [...l.tasks, ...l.pins].filter((t) => t.kind !== 'reviews' && !droppedIds.has(t.id) && !(t.doneAt != null && t.doneAt < l.exam.setAt))
    const reviewsLeft = l.tasks.filter((t) => t.kind === 'reviews' && !t.done && !droppedIds.has(t.id))
    const left = all.filter((t) => !t.done)
    return {
      courseId: l.courseId,
      name: l.name,
      at: l.exam.at,
      level: l.exam.level,
      daysLeft: l.day,
      crunch: crunchOf.get(l.courseId)!,
      total: all.length,
      doneCount: all.length - left.length,
      leftMinutes: sumMin(left) + sumMin(reviewsLeft),
    }
  })
  return { days: outDays, exams, past, behind, carried, dropped, note: planNote(carried, dropped, now) }
}

/**
 * The tasks the plan had down for an earlier day (the last day you had it open) that aren't done yet: how many of them
 * are on today's list now, and how many moved to later days. Tasks it no longer has (done, left out, gone) don't count.
 */
export function carriedOver(scheduled: PlanInput['scheduled'], now: number, tasks: Map<string, PlanTask>, at: Map<string, number>): Carried {
  const out: Carried = { today: 0, later: 0, from: scheduled?.day ?? '' }
  if (!scheduled || scheduled.day >= dayKey(now)) return { today: 0, later: 0, from: '' }
  for (const id of new Set(scheduled.ids)) {
    const t = tasks.get(id)
    const d = at.get(id)
    if (!t || t.done || d === undefined) continue
    if (d === 0) out.today++
    else out.later++
  }
  return out
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** "yesterday", or the weekday ("Saturday") of a day key further back. */
export function dayName(key: string, now: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const t = new Date(y, m - 1, d).getTime()
  const ago = daysBetween(t, now)
  if (ago === 1) return 'yesterday'
  return ago < 7 ? WEEKDAYS[new Date(t).getDay()] : 'earlier days'
}

function dedupe(ts: PlanTask[]): PlanTask[] {
  const seen = new Set<string>()
  return ts.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
}

/** "12 full lessons and 3 quick summaries". */
export function droppedText(ts: PlanTask[]): string {
  const n = new Map<TaskKind, number>()
  for (const t of ts) n.set(t.kind, (n.get(t.kind) ?? 0) + 1)
  const parts = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${c} ${KIND_NAMES[k][c === 1 ? 0 : 1]}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '')
}

const things = (n: number) => `${n} thing${n === 1 ? '' : 's'}`

/** "3 things from yesterday moved to today." and what was left out, in plain, kind words ('' when all is well). */
export function planNote(carried: Carried, dropped: PlanTask[], now: number): string {
  const parts: string[] = []
  const n = carried.today + carried.later
  if (n) {
    const from = dayName(carried.from, now)
    if (carried.today && carried.later) parts.push(`${things(n)} from ${from} moved on: ${carried.today} to today, ${carried.later} to later days.`)
    else if (carried.today) parts.push(`${things(carried.today)} from ${from} moved to today.`)
    else parts.push(`${things(carried.later)} from ${from} moved to later days.`)
  }
  if (dropped.length) parts.push(n ? `To make it all fit, I left out ${droppedText(dropped)}.` : `Not everything fits before the exam, so I left out ${droppedText(dropped)}. More hours a day brings them back.`)
  return parts.join(' ')
}

/** The next thing to do: today's first open task, else the first open task on a later day. */
export function nextTask(plan: Plan): { task: PlanTask; day: PlanDay } | null {
  for (const day of plan.days) {
    const task = day.tasks.find((t) => !t.done)
    if (task) return { task, day }
  }
  return null
}
