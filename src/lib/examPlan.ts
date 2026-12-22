// The exam planner: what to do each day until each exam, worked out from what's stored (no AI call), so it is rebuilt
// on every change and can be tested. Tasks keep the same id between rebuilds. Whatever isn't done by the end of its
// day rolls forward on its own, and when the rest no longer fits before the exam, the least useful tasks are left out
// (full lessons first) instead of overflowing a day.
import { unitOfQuestion } from './crosslink'
import type { Attempt, Course, Lesson, Question, Unit } from './db'
import { questionStats } from './grading'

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

export type TaskKind = 'unit' | 'quick' | 'full' | 'quiz' | 'formulas' | 'mistakes' | 'mock' | 'eve'

/** About how long each kind of task takes you (her teaching time plus a little for notes and thinking). */
export const TASK_MINUTES: Record<TaskKind, number> = { unit: 10, quick: 5, full: 15, quiz: 10, formulas: 15, mistakes: 20, mock: 60, eve: 20 }

/** How much a task matters: 0 must happen, 5 only when there's time. The highest goes first when the plan is squeezed. */
const WEIGHT: Record<TaskKind, number> = { eve: 0, unit: 1, quiz: 2, mock: 2, formulas: 3, quick: 4, mistakes: 4, full: 5 }

/** What the task list calls each kind (singular, plural). */
export const KIND_NAMES: Record<TaskKind, [string, string]> = {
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
  /** Other amounts for some days, by day key (YYYY-MM-DD). */
  perDay?: Record<string, number>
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
  /** Tasks that should have been done before today and aren't. */
  behind: number
  /** Tasks left out because they no longer fit. */
  dropped: PlanTask[]
  /** How it's going, in plain words ('' when all is well). */
  note: string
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
  /** 0..1, the average of your latest answer to each question of the unit (null when none answered). */
  score: number | null
  /** Questions answered. */
  n: number
}

export function unitScores(units: Unit[], lessons: Lesson[], questions: Question[], attempts: Attempt[]): Map<string, UnitScore> {
  const stats = questionStats(attempts)
  const sums = new Map<string, { s: number; n: number }>()
  for (const q of questions) {
    const st = stats.get(q.id)
    if (!st || st.last == null) continue
    const u = unitOfQuestion(q, lessons)
    if (!u) continue
    const x = sums.get(u) ?? { s: 0, n: 0 }
    x.s += st.last
    x.n++
    sums.set(u, x)
  }
  const out = new Map<string, UnitScore>()
  for (const u of units) {
    const x = sums.get(u.id)
    out.set(u.id, x ? { score: x.s / x.n, n: x.n } : { score: null, n: 0 })
  }
  return out
}
/** Enough answers to judge, and under 70%. */
export const isWeak = (s: UnitScore | undefined) => !!s && s.n >= 3 && s.score != null && s.score < 0.7
/** Enough answers to judge, and 85% or more. */
export const isStrong = (s: UnitScore | undefined) => !!s && s.n >= 3 && s.score != null && s.score >= 0.85

const MATHY = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\(.+?\\\)|(?<![\\$])\$[^\s$](?:[^$\n]*?[^\s\\$])?\$(?!\d)|\\frac|\\sum|\\int/
/** Worth a formula review: the sheet has formulas, or (no sheet made yet) the lessons have math in them. */
export function hasFormulas(course: Course, lessons: Lesson[]): boolean {
  const sheet = course.formulaSheet
  if (sheet) return sheet.groups.some((g) => g.formulas.length > 0)
  return lessons.some((l) => MATHY.test(l.content) || MATHY.test(l.summary))
}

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

/** Every task of a course's plan in study order (done ones too), and the two that belong to the day before the exam. */
export function courseTasks(c: PlanCourseData, crunch: boolean): { tasks: PlanTask[]; pins: PlanTask[] } {
  const exam = c.course.exam!
  const cid = c.course.id
  const units = [...c.units].sort((a, b) => a.order - b.order)
  const lessonsOf = (u: Unit) => c.lessons.filter((l) => l.unitId === u.id).sort((a, b) => a.order - b.order)
  const scores = unitScores(units, c.lessons, c.questions, c.attempts)
  const ticks = exam.done ?? {}
  const after = (a: Attempt) => a.finishedAt != null && a.finishedAt >= exam.setAt
  const num = (u: Unit) => units.indexOf(u) + 1

  const make = (kind: TaskKind, key: string, title: string, sub: string, link: string, auto: number | null | undefined, unitId?: string): PlanTask => {
    const id = `${cid}:${kind}${key ? `:${key}` : ''}`
    const tick = ticks[id]
    const doneAt = auto ?? tick ?? null
    return { id, courseId: cid, kind, title, sub, minutes: TASK_MINUTES[kind], link, done: doneAt != null, doneAt, ticked: !auto && tick != null, weight: WEIGHT[kind], unitId }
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
  const mistakesDone = c.attempts.filter((a) => after(a) && a.mode === 'practice' && a.title.startsWith(MISTAKES_TITLE)).sort((a, b) => a.finishedAt! - b.finishedAt!)[0]
  const mistakes = [make('mistakes', '', 'Redo your mistakes', 'The questions you got wrong, once more', `/c/${cid}/plan/mistakes`, mistakesDone?.finishedAt)]

  const weak = units.filter((u) => isWeak(scores.get(u.id)))
  // the units to go deeper on, weakest first (then in course order)
  const deeper = [...weak, ...units.filter((u) => !weak.includes(u))]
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
  const mock = c.attempts.filter((a) => after(a) && a.mode === 'exam').sort((a, b) => a.finishedAt! - b.finishedAt!)[0]
  const pins = [
    make('mock', '', 'Mock exam, timed like the real one', 'All units · then read what you missed', `/c/${cid}/exams`, mock?.finishedAt),
    make('eve', '', 'Last look, then sleep', 'Skim your unit summaries, pack your things, bed early', formulas.length ? `/c/${cid}/formulas` : `/c/${cid}`, null),
  ]
  return { tasks, pins }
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
    const full = Math.max(0, perDay[key] ?? minutesPerDay)
    return { key, start, budget: exams.length ? Math.round(full / 2) : full, exams, eveOf: lanes.filter((l) => l.day === i + 1).map((l) => l.courseId) }
  })
}

export function buildPlan(input: PlanInput): Plan {
  const { now, minutesPerDay } = input
  const perDay = input.perDay ?? {}
  const today = dayStart(now)
  const withExam = input.courses.filter((c) => c.course.exam)
  const past = withExam.filter((c) => c.course.exam!.at <= now).map((c) => ({ courseId: c.course.id, name: c.course.name, at: c.course.exam!.at }))
  const ahead = withExam.filter((c) => c.course.exam!.at > now).sort((a, b) => a.course.exam!.at - b.course.exam!.at)
  if (!ahead.length) return { days: [], exams: [], past, behind: 0, dropped: [], note: '' }

  const lastDay = Math.max(...ahead.map((c) => daysBetween(now, c.course.exam!.at)))
  const count = lastDay + 1
  const dayOf = (c: PlanCourseData) => daysBetween(now, c.course.exam!.at)
  const lanesFor = (pick: (c: PlanCourseData) => boolean) =>
    ahead.map((c): Lane => {
      const all = courseTasks(c, pick(c))
      return { courseId: c.course.id, name: c.course.name, exam: c.course.exam!, day: dayOf(c), tasks: all.tasks, pins: all.pins }
    })
  // What you did today that a plan has in it (either way of planning), so today shows it ticked and counts its time.
  const doneToday = dedupe(
    ahead.flatMap((c) => [true, false].flatMap((crunch) => Object.values(courseTasks(c, crunch)).flat())),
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
    const calm = courseTasks(c, false)
    const need = sumMin([...calm.tasks, ...calm.pins].filter((t) => !t.done))
    const room = days.slice(0, day).reduce((n, d) => n + d.budget, 0)
    crunchOf.set(c.course.id, need > room)
  }
  const lanes = lanesFor((c) => crunchOf.get(c.course.id)!)
  // an exam today has nothing left to plan
  const open = lanes.map((l) => (l.day === 0 ? { ...l, tasks: [], pins: [] } : { ...l, tasks: l.tasks.filter((t) => !t.done), pins: l.pins.filter((t) => !t.done) }))
  const { placed, dropped } = fit(days, open)

  // Behind: what the plan, as made on its first day, had down for the days before today and still isn't done.
  let behind = 0
  const startDay = Math.min(...ahead.map((c) => dayStart(c.course.exam!.setAt)))
  const ago = daysBetween(startDay, now)
  if (ago > 0) {
    const was = lanes.map((l) => ({
      ...l,
      day: l.day + ago,
      tasks: l.tasks.filter((t) => !(t.doneAt != null && t.doneAt < l.exam.setAt)),
      pins: [...l.pins],
    }))
    const wasDays = slots(startDay, count + ago, was, minutesPerDay, perDay)
    const then = place(wasDays, was)
    for (const l of was) for (const t of [...l.tasks, ...l.pins]) if (!t.done && (then.at.get(t.id) ?? Infinity) < ago) behind++
  }

  // The days: today's done tasks first, then what's planned.
  const byId = new Map(lanes.flatMap((l) => [...l.tasks, ...l.pins]).map((t) => [t.id, t]))
  const outDays: PlanDay[] = days.map((d, i) => {
    const planned = placed.order.filter((id) => placed.at.get(id) === i).map((id) => byId.get(id)!)
    const tasks = i === 0 ? [...doneToday, ...planned] : planned
    return { key: d.key, start: d.start, budget: i === 0 ? d.budget + doneTodayMin : d.budget, tasks, minutes: sumMin(tasks), exams: d.exams, eveOf: d.eveOf }
  })

  const droppedIds = new Set(dropped.map((t) => t.id))
  const exams: PlanExam[] = lanes.map((l) => {
    const all = [...l.tasks, ...l.pins].filter((t) => !droppedIds.has(t.id) && !(t.doneAt != null && t.doneAt < l.exam.setAt))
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
      leftMinutes: sumMin(left),
    }
  })
  return { days: outDays, exams, past, behind, dropped, note: planNote(behind, dropped) }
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

export function planNote(behind: number, dropped: PlanTask[]): string {
  const tasks = (n: number) => `${n} task${n === 1 ? '' : 's'}`
  if (behind && dropped.length) return `You’re ${tasks(behind)} behind: plan squeezed. Left out ${droppedText(dropped)}.`
  if (behind) return `You’re ${tasks(behind)} behind. I moved ${behind === 1 ? 'it' : 'them'} to the next days.`
  if (dropped.length) return `Not everything fits before the exam, so I left out ${droppedText(dropped)}. More hours a day brings them back.`
  return ''
}

/** The next thing to do: today's first open task, else the first open task on a later day. */
export function nextTask(plan: Plan): { task: PlanTask; day: PlanDay } | null {
  for (const day of plan.days) {
    const task = day.tasks.find((t) => !t.done)
    if (task) return { task, day }
  }
  return null
}
