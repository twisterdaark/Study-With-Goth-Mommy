// What the home page shows besides the new-course box: the next lesson, course progress and a few
// suggestions, all worked out locally from what is stored (no AI call).
import type { Attempt, Course, Lesson, Question, Unit } from './db'
import { lastOpen } from './progress'

export interface HomeData {
  /** Newest first (by updatedAt). */
  courses: Course[]
  units: Unit[]
  lessons: Lesson[]
  questions: Question[]
  attempts: Attempt[]
}

export interface CourseStats {
  lessons: number
  done: number
  questions: number
  units: number
}

export interface NextLesson {
  course: Course
  unit: Unit
  lesson: Lesson
  /** Where in the unit list it sits, for "Unit 2". */
  unitIndex: number
  /** She already started teaching it on the board. */
  started: boolean
}

export interface Recommendation {
  id: string
  kind: 'practise' | 'continue' | 'cards' | 'exam' | 'bank' | 'setup'
  /** The small label over the title, e.g. "Practise". */
  tag: string
  title: string
  why: string
  to: string
}

export function courseStats(d: HomeData): Record<string, CourseStats> {
  const out: Record<string, CourseStats> = {}
  for (const c of d.courses) out[c.id] = { lessons: 0, done: 0, questions: 0, units: 0 }
  for (const l of d.lessons) {
    const s = out[l.courseId]
    if (!s) continue
    s.lessons++
    if (l.completedAt) s.done++
  }
  for (const q of d.questions) if (out[q.courseId]) out[q.courseId].questions++
  for (const u of d.units) if (out[u.courseId]) out[u.courseId].units++
  return out
}

/** A course's lessons in study order: by unit, then by lesson. */
function inOrder(d: HomeData, courseId: string): { unit: Unit; unitIndex: number; lesson: Lesson }[] {
  const units = d.units.filter((u) => u.courseId === courseId).sort((a, b) => a.order - b.order)
  return units.flatMap((unit, unitIndex) =>
    d.lessons
      .filter((l) => l.unitId === unit.id)
      .sort((a, b) => a.order - b.order)
      .map((lesson) => ({ unit, unitIndex, lesson })),
  )
}

/** The first unfinished lesson of a course, or null when it has none left (or no outline yet). */
export function nextInCourse(d: HomeData, course: Course): NextLesson | null {
  const hit = inOrder(d, course.id).find((x) => !x.lesson.completedAt)
  return hit ? { course, ...hit, started: !!(hit.lesson.boardAt || hit.lesson.openedAt) } : null
}

/** The next lesson across all courses: the unfinished lesson you were last in, if any (so you carry on where
 *  you left off), else the first unfinished lesson of the most recently used course. */
export function upNext(d: HomeData): NextLesson | null {
  const open = lastOpen(d.lessons)
  if (open) {
    const course = d.courses.find((c) => c.id === open.courseId)
    const hit = course && inOrder(d, course.id).find((x) => x.lesson.id === open.id)
    if (course && hit) return { course, ...hit, started: true }
  }
  for (const c of [...d.courses].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const n = nextInCourse(d, c)
    if (n) return n
  }
  return null
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const DAY = 24 * 60 * 60 * 1000

/** Two or three things worth doing next, most useful first, at most one of each kind. */
export function recommend(d: HomeData, now = Date.now(), max = 3): Recommendation[] {
  const courses = [...d.courses].sort((a, b) => b.updatedAt - a.updatedAt)
  const byId = new Map(courses.map((c) => [c.id, c]))
  const stats = courseStats(d)
  const next = upNext(d)
  const out: Recommendation[] = []

  // 1. The weakest unit, from marked answers in finished practice sets and exams.
  const qUnit = new Map(d.questions.map((q) => [q.id, q.unitId]))
  const perUnit = new Map<string, { sum: number; n: number }>()
  for (const a of d.attempts) {
    if (!a.finishedAt) continue
    for (const r of a.answers) {
      const u = qUnit.get(r.questionId)
      if (!u || r.score == null) continue
      const s = perUnit.get(u) ?? { sum: 0, n: 0 }
      s.sum += r.score
      s.n++
      perUnit.set(u, s)
    }
  }
  const weakest = d.units
    .map((u) => ({ u, s: perUnit.get(u.id) }))
    .filter((x): x is { u: Unit; s: { sum: number; n: number } } => !!x.s && x.s.n >= 3 && x.s.sum / x.s.n < 0.75)
    .sort((a, b) => a.s.sum / a.s.n - b.s.sum / b.s.n)[0]
  if (weakest && byId.has(weakest.u.courseId)) {
    const c = byId.get(weakest.u.courseId)!
    out.push({
      id: `practise-${weakest.u.id}`,
      kind: 'practise',
      tag: 'Practise',
      title: `Practise ${weakest.u.title}`,
      why: `Your weakest unit in ${c.name}: ${pct(weakest.s.sum / weakest.s.n)} over ${weakest.s.n} answers. A short set will lift it.`,
      to: `/c/${c.id}/practice`,
    })
  }

  // 2. A course that never got its units and lessons.
  const bare = courses.find((c) => stats[c.id].units === 0)
  if (bare)
    out.push({
      id: `setup-${bare.id}`,
      kind: 'setup',
      tag: 'Finish setting up',
      title: bare.name,
      why: 'It has no units or lessons yet. Build them and we can start.',
      to: `/c/${bare.id}`,
    })

  // 3. Another course with lessons left (the newest one is already "Up next").
  for (const c of courses) {
    if (c.id === next?.course.id) continue
    const n = nextInCourse(d, c)
    if (!n) continue
    const s = stats[c.id]
    out.push({
      id: `continue-${c.id}`,
      kind: 'continue',
      tag: 'Continue',
      title: c.name,
      why: `Next: ${n.lesson.title}. ${s.done} of ${s.lessons} lessons done.`,
      to: `/c/${c.id}/lesson/${n.lesson.id}`,
    })
    break
  }

  // 4. Flashcards from the key terms of lessons already studied.
  const cards = courses
    .map((c) => ({
      c,
      terms: d.lessons.filter((l) => l.courseId === c.id && l.completedAt).reduce((n, l) => n + l.keyTerms.length, 0),
    }))
    .find((x) => x.terms >= 4)
  if (cards)
    out.push({
      id: `cards-${cards.c.id}`,
      kind: 'cards',
      tag: 'Review',
      title: `${cards.terms} flashcards`,
      why: `Key terms from the lessons you've studied in ${cards.c.name}, before they fade.`,
      to: `/c/${cards.c.id}/cards`,
    })

  // 5. A practice exam when there are questions but no exam lately.
  const exam = courses.find(
    (c) =>
      stats[c.id].questions >= 10 &&
      !d.attempts.some((a) => a.courseId === c.id && a.mode === 'exam' && now - a.startedAt < 7 * DAY),
  )
  if (exam)
    out.push({
      id: `exam-${exam.id}`,
      kind: 'exam',
      tag: 'Test yourself',
      title: `A practice exam in ${exam.name}`,
      why: `${stats[exam.id].questions} questions in the bank and no exam this week. Timed, marked, honest.`,
      to: `/c/${exam.id}/exams`,
    })

  // 6. Lessons studied but no question bank yet.
  const bank = courses.find((c) => stats[c.id].done > 0 && stats[c.id].questions === 0)
  if (bank)
    out.push({
      id: `bank-${bank.id}`,
      kind: 'bank',
      tag: 'Practise',
      title: `Make questions for ${bank.name}`,
      why: `You've studied ${stats[bank.id].done} lesson${stats[bank.id].done === 1 ? '' : 's'}. A question bank turns that into marks.`,
      to: `/c/${bank.id}/bank`,
    })

  return out.slice(0, max)
}

/** Long text, or text with line breaks, is notes to keep as a material rather than a topic. */
export const isNotes = (text: string) => text.trim().length > 280 || text.trim().includes('\n')

/** A first name for a new course until Claude names it: the topic, the first line of the notes, or the first file. */
export function provisionalName(text: string, files: { name: string }[]): string {
  const t = text.trim()
  const raw = t ? t.split('\n')[0] : (files[0]?.name.replace(/\.[^.]+$/, '') ?? 'New course')
  const clean = raw.replace(/\s+/g, ' ').replace(/^[#>*\-\s]+/, '').trim() || 'New course'
  const cut = clean.length > 60 ? clean.slice(0, 60).replace(/\s+\S*$/, '') + '…' : clean
  return cut.charAt(0).toUpperCase() + cut.slice(1)
}
