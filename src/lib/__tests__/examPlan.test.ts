import { describe, expect, it } from 'vitest'
import type { Attempt, Course, Lesson, Question, Unit } from '../db'
import { buildPlan, countdown, courseTasks, type CourseExam, dayKey, droppedText, nextTask, type PlanCourseData, type PlanTask } from '../examPlan'

// Monday 21 Dec 2026, 10:00 local time
const NOW = new Date(2026, 11, 21, 10, 0).getTime()
const at = (day: number, h = 9, m = 0) => new Date(2026, 11, 21 + day, h, m).getTime()

const unit = (cid: string, id: string, order: number, extra: Partial<Unit> = {}): Unit => ({ id, courseId: cid, order, title: `Topic ${id}`, summary: '', objectives: [], ...extra })
const lesson = (cid: string, id: string, unitId: string, order: number, extra: Partial<Lesson> = {}): Lesson => ({
  id, courseId: cid, unitId, order, title: `Lesson ${id}`, summary: '', content: '', keyTerms: [], generatedAt: null, completedAt: null, ...extra,
})
const question = (cid: string, id: string, unitId: string): Question => ({
  id, courseId: cid, unitId, lessonId: null, type: 'mcq', difficulty: 'easy', prompt: 'What?', choices: ['a', 'b'], correct: [0],
  explanation: '', modelAnswer: '', rubric: [], source: 'bank', starred: false, createdAt: 0,
})
const attempt = (cid: string, id: string, extra: Partial<Attempt>): Attempt => ({
  id, courseId: cid, mode: 'practice', title: 'Quiz', questionIds: [], answers: [], timeLimit: 0, startedAt: NOW, finishedAt: NOW, score: 1, summary: '', ...extra,
})

/** A course of `u` units with `l` lessons each. */
function course(cid: string, exam: Partial<CourseExam> | null, u = 3, l = 4, extra: Partial<PlanCourseData> = {}): PlanCourseData {
  const units = Array.from({ length: u }, (_, i) => unit(cid, `${cid}u${i + 1}`, i))
  const lessons = units.flatMap((x, i) => Array.from({ length: l }, (_, j) => lesson(cid, `${cid}u${i + 1}l${j + 1}`, x.id, j)))
  const c: Course = {
    id: cid, name: `Course ${cid}`, description: '', overview: '', createdAt: 0, updatedAt: 0,
    exam: exam ? { at: at(3), level: 'scratch', setAt: NOW - 60_000, ...exam } : null,
  }
  return { course: c, units, lessons, questions: [], attempts: [], ...extra }
}

const allTasks = (p: ReturnType<typeof buildPlan>) => p.days.flatMap((d) => d.tasks)
const noDayOver = (p: ReturnType<typeof buildPlan>) => p.days.every((d) => d.tasks.filter((t) => !t.done).reduce((n, t) => n + t.minutes, 0) <= d.budget)

describe('buildPlan: one exam in three days', () => {
  const plan = buildPlan({ now: NOW, courses: [course('bio', {})], minutesPerDay: 360 })

  it('runs from today to the exam day, with the countdown', () => {
    expect(plan.days.map((d) => d.key)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'])
    expect(plan.days[3].exams).toEqual(['bio'])
    expect(plan.days[2].eveOf).toEqual(['bio'])
    expect(plan.exams[0]).toMatchObject({ courseId: 'bio', daysLeft: 3, crunch: true })
    expect(countdown(at(3), NOW)).toBe('in 3 days')
  })

  it('covers every unit first, with a quiz after each, then the lessons in quick form', () => {
    const ts = allTasks(plan)
    expect(ts.slice(0, 6).map((t) => t.id)).toEqual(['bio:unit:biou1', 'bio:quiz:biou1', 'bio:unit:biou2', 'bio:quiz:biou2', 'bio:unit:biou3', 'bio:quiz:biou3'])
    expect(ts.filter((t) => t.kind === 'quick')).toHaveLength(12)
    // no full lessons until a quiz shows a weak unit
    expect(ts.some((t) => t.kind === 'full')).toBe(false)
    expect(ts.find((t) => t.kind === 'quiz')!.link).toBe('/c/bio/plan/quiz/biou1')
    expect(ts.find((t) => t.kind === 'quick')!.link).toBe('/c/bio/lesson/biou1l1?mode=summary')
  })

  it('puts the mock exam and the last look on the day before, last', () => {
    const eve = plan.days[2].tasks
    expect(eve.slice(-2).map((t) => t.kind)).toEqual(['mock', 'eve'])
    expect(plan.days[3].tasks).toHaveLength(0)
    expect(noDayOver(plan)).toBe(true)
    expect(plan.note).toBe('')
  })

  it('keeps task ids the same between rebuilds', () => {
    const again = buildPlan({ now: NOW + 5 * 60_000, courses: [course('bio', {})], minutesPerDay: 360 })
    expect(allTasks(again).map((t) => t.id).sort()).toEqual(allTasks(plan).map((t) => t.id).sort())
  })

  it('gives the next task', () => {
    expect(nextTask(plan)?.task.id).toBe('bio:unit:biou1')
  })
})

describe('done-ness', () => {
  it('comes from real progress and from ticks, and today’s done tasks show first', () => {
    const c = course('bio', { setAt: NOW - 2 * 3600_000, done: { 'bio:formulas': NOW, 'bio:quick:biou2l1': NOW - 1000 } })
    c.units[0].recapDoneAt = NOW - 30 * 60_000
    c.lessons[0].quickDoneAt = NOW - 20 * 60_000
    c.lessons[1].completedAt = at(-3) // done days ago: counts, but isn't today's
    c.attempts = [
      attempt('bio', 'a1', { from: { kind: 'unit', id: 'biou1' }, finishedAt: NOW - 10 * 60_000 }),
      // a quiz on unit 2 from before the plan started doesn't count
      attempt('bio', 'a2', { from: { kind: 'unit', id: 'biou2' }, finishedAt: at(-2) }),
    ]
    const p = buildPlan({ now: NOW, courses: [c], minutesPerDay: 360 })
    const today = p.days[0].tasks
    expect(today.filter((t) => t.done).map((t) => t.id)).toEqual(['bio:unit:biou1', 'bio:quick:biou1l1', 'bio:quiz:biou1', 'bio:quick:biou2l1'])
    const ids = allTasks(p).map((t) => t.id)
    expect(ids).not.toContain('bio:quick:biou1l2')
    expect(ids).toContain('bio:quiz:biou2')
    const ticked = today.find((t) => t.id === 'bio:quick:biou2l1')!
    expect(ticked.ticked).toBe(true)
    expect(today.find((t) => t.id === 'bio:unit:biou1')!.ticked).toBe(false)
    // the time done today comes off today's room
    expect(p.days[0].budget).toBe(360)
    expect(noDayOver(p)).toBe(true)
  })

  it('a finished exam-mode attempt ticks the mock; a mistakes quiz ticks the mistakes review', () => {
    const c = course('bio', {})
    c.attempts = [attempt('bio', 'm', { mode: 'exam', finishedAt: NOW - 1000 }), attempt('bio', 'x', { title: 'Mistakes review · Unit 1', finishedAt: NOW - 500 })]
    const t = courseTasks(c, true)
    expect(t.pins.find((x) => x.kind === 'mock')!.done).toBe(true)
    expect(t.tasks.find((x) => x.kind === 'mistakes')!.done).toBe(true)
  })
})

describe('adapting to scores', () => {
  it('adds full lessons for a unit you do badly on, and skips a strong unit’s summaries when you know some', () => {
    const c = course('bio', { level: 'some' })
    const qs = ['a', 'b', 'c', 'd'].flatMap((k) => [question('bio', `w${k}`, 'biou2'), question('bio', `s${k}`, 'biou3')])
    c.questions = qs
    c.attempts = [
      attempt('bio', 'q', {
        answers: qs.map((q) => ({ questionId: q.id, selected: [0], text: '', score: q.id.startsWith('w') ? 0 : 1, feedback: '' })),
        finishedAt: NOW - 1000,
      }),
    ]
    const p = buildPlan({ now: NOW, courses: [c], minutesPerDay: 600 })
    const ts = allTasks(p)
    const full = ts.filter((t) => t.kind === 'full')
    expect(full.map((t) => t.unitId)).toEqual(['biou2', 'biou2', 'biou2', 'biou2'])
    // weak unit's quick summaries come before the others
    const quick = ts.filter((t) => t.kind === 'quick')
    expect(quick[0].unitId).toBe('biou2')
    expect(quick.some((t) => t.unitId === 'biou3')).toBe(false)
  })
})

describe('squeezing', () => {
  it('never plans more than a day holds, and leaves out the least useful tasks with a plain note', () => {
    // 6 units x 10 lessons, exam tomorrow, 4 hours today
    const c = course('bio', { at: at(1, 9) }, 6, 10)
    const p = buildPlan({ now: NOW, courses: [c], minutesPerDay: 240 })
    expect(noDayOver(p)).toBe(true)
    const kinds = new Set(allTasks(p).map((t) => t.kind))
    // every unit is still covered, with its quiz, and the mock and the last look stay
    expect(allTasks(p).filter((t) => t.kind === 'unit')).toHaveLength(6)
    expect(allTasks(p).filter((t) => t.kind === 'quiz')).toHaveLength(6)
    expect(kinds.has('mock')).toBe(true)
    expect(kinds.has('eve')).toBe(true)
    expect(p.dropped.length).toBeGreaterThan(0)
    expect(p.dropped.every((t) => t.kind === 'quick' || t.kind === 'mistakes' || t.kind === 'full')).toBe(true)
    expect(p.note).toMatch(/^Not everything fits before the exam, so I left out \d+ quick summaries/)
  })

  it('rolls missed tasks forward on its own and says kindly what moved from yesterday', () => {
    const c = course('bio', { setAt: at(-1, 9) })
    // yesterday's plan had the first three tasks; one of them got done (a tick, yesterday)
    c.course.exam!.done = { 'bio:quiz:biou1': at(-1, 20) }
    const scheduled = { day: dayKey(at(-1)), ids: ['bio:unit:biou1', 'bio:quiz:biou1', 'bio:unit:biou2'] }
    const p = buildPlan({ now: NOW, courses: [c], minutesPerDay: 360, scheduled })
    expect(p.days[0].tasks[0].id).toBe('bio:unit:biou1')
    expect(p.carried).toEqual({ today: 2, later: 0, from: '2026-12-20' })
    expect(p.behind).toBe(2)
    expect(p.note).toBe('2 things from yesterday moved to today.')
  })

  it('counts nothing as behind without an earlier day’s plan, or with only today’s', () => {
    const c = course('bio', { setAt: at(-2, 9) }, 4, 8)
    expect(buildPlan({ now: NOW, courses: [c], minutesPerDay: 120 }).behind).toBe(0)
    const today = buildPlan({ now: NOW, courses: [c], minutesPerDay: 120, scheduled: { day: dayKey(NOW), ids: ['bio:unit:biou1'] } })
    expect(today.behind).toBe(0)
  })

  it('says where things went when some moved past today, and squeezes kindly', () => {
    // exam tomorrow, 2 hours a day: the plan made on Saturday had lots down for that day
    const c = course('bio', { at: at(1, 9), setAt: at(-2, 9) }, 4, 8)
    const ids = c.units.flatMap((u) => [`bio:unit:${u.id}`, `bio:quiz:${u.id}`])
    const p = buildPlan({ now: NOW, courses: [c], minutesPerDay: 120, scheduled: { day: dayKey(at(-2)), ids } })
    expect(p.carried.today + p.carried.later).toBe(p.behind)
    expect(p.behind).toBeGreaterThan(0)
    expect(p.note).toMatch(/^\d+ things from Saturday moved (to today|on: \d+ to today, \d+ to later days)\. To make it all fit, I left out /)
    expect(noDayOver(p)).toBe(true)
  })

  it('plans only what is left of today late at night', () => {
    const late = new Date(2026, 11, 21, 23, 0).getTime()
    const p = buildPlan({ now: late, courses: [course('bio', {})], minutesPerDay: 360 })
    expect(p.days[0].budget).toBe(90)
    expect(noDayOver(p)).toBe(true)
  })
})

describe('several exams', () => {
  const a = course('a', { at: at(2, 9) })
  const b = course('b', { at: at(4, 14) })
  const p = buildPlan({ now: NOW, courses: [b, a], minutesPerDay: 360 })
  const dayOf = (t: PlanTask) => p.days.findIndex((d) => d.tasks.includes(t))

  it('lists the nearest exam first', () => {
    expect(p.exams.map((e) => e.courseId)).toEqual(['a', 'b'])
  })
  it('keeps the day before an exam for that exam only', () => {
    expect(p.days[1].eveOf).toEqual(['a'])
    expect(p.days[1].tasks.every((t) => t.courseId === 'a')).toBe(true)
    expect(p.days[3].eveOf).toEqual(['b'])
    expect(p.days[3].tasks.every((t) => t.courseId === 'b')).toBe(true)
  })
  it('puts every task before its own exam, and the exam day has half the time', () => {
    for (const t of allTasks(p)) expect(dayOf(t)).toBeLessThan(t.courseId === 'a' ? 2 : 4)
    expect(p.days[2].budget).toBe(180)
    expect(noDayOver(p)).toBe(true)
  })
  it('gives the nearer exam the room it needs first when there isn’t enough', () => {
    const big = (cid: string, d: number) => course(cid, { at: at(d, 9) }, 6, 10)
    const q = buildPlan({ now: NOW, courses: [big('x', 3), big('y', 2)], minutesPerDay: 240 })
    expect(noDayOver(q)).toBe(true)
    const kept = (cid: string) => allTasks(q).filter((t) => t.courseId === cid).length
    expect(kept('y')).toBeGreaterThan(0)
    expect(allTasks(q).filter((t) => t.courseId === 'y' && t.kind === 'unit')).toHaveLength(6)
    expect(allTasks(q).filter((t) => t.courseId === 'x' && t.kind === 'unit')).toHaveLength(6)
  })
})

describe('edges', () => {
  it('an exam that has passed is listed as past and plans nothing', () => {
    const p = buildPlan({ now: NOW, courses: [course('bio', { at: at(-1) })], minutesPerDay: 360 })
    expect(p.days).toHaveLength(0)
    expect(p.past.map((x) => x.courseId)).toEqual(['bio'])
  })
  it('an exam later today plans nothing more for it and drops nothing', () => {
    const p = buildPlan({ now: NOW, courses: [course('bio', { at: at(0, 15) })], minutesPerDay: 360 })
    expect(p.days).toHaveLength(1)
    expect(p.days[0].exams).toEqual(['bio'])
    expect(p.dropped).toHaveLength(0)
    expect(countdown(at(0, 15), NOW)).toMatch(/^today at /)
  })
  it('courses without an exam are ignored', () => {
    expect(buildPlan({ now: NOW, courses: [course('bio', null)], minutesPerDay: 360 }).exams).toHaveLength(0)
  })
  it('a far-off exam learned from scratch gets full lessons', () => {
    const p = buildPlan({ now: NOW, courses: [course('bio', { at: at(20) }, 2, 3)], minutesPerDay: 120 })
    expect(p.exams[0].crunch).toBe(false)
    expect(allTasks(p).filter((t) => t.kind === 'full')).toHaveLength(6)
  })
  it('names what was left out', () => {
    const t = (kind: PlanTask['kind']) => ({ kind }) as PlanTask
    expect(droppedText([t('full'), t('full'), t('quick')])).toBe('2 full lessons and 1 quick summary')
  })
})

// ---------- working with reviews, weak spots, the real exam's format, exam focus and per-day hours ----------

const srs = (due: number, last = 0, ivl = 1) => ({ due, ivl, ease: 2.5, reps: 1, lapses: 0, last })

describe('reviews due today', () => {
  it('puts “Reviews due (N)” first today, sized by what is due, linked to the course’s review', () => {
    const c = course('bio', {})
    c.questions = [
      { ...question('bio', 'q1', 'biou1'), srs: srs(NOW - 3600_000) },
      { ...question('bio', 'q2', 'biou1'), type: 'essay', srs: srs(at(0, 23)) },
      { ...question('bio', 'q3', 'biou2'), srs: srs(at(2)) }, // not due today
    ]
    c.lessons[0].keyTerms = [{ term: 'Cell', definition: 'The unit of life' }, { term: 'Wall', definition: 'Around a plant cell' }] as Lesson['keyTerms']
    c.lessons[0].cardSrs = { Cell: srs(NOW - 1000), Wall: srs(at(1)) }
    const p = buildPlan({ now: NOW, courses: [c], minutesPerDay: 360 })
    const t = p.days[0].tasks[0]
    expect(t).toMatchObject({ id: 'bio:reviews:2026-12-21', kind: 'reviews', title: 'Reviews due (3)', link: '/c/bio/review', done: false })
    expect(t.sub).toBe('1 card · 2 questions · before you forget')
    // 0.5 + 1 + 4 minutes, rounded up to 5-minute steps
    expect(t.minutes).toBe(10)
    // the same id all day long, whatever is due
    const later = buildPlan({ now: NOW + 3 * 3600_000, courses: [c], minutesPerDay: 360 })
    expect(later.days[0].tasks[0].id).toBe(t.id)
    // reviews are a day's task, not part of the course plan's progress
    expect(p.exams[0].total).toBe(buildPlan({ now: NOW, courses: [course('bio', {})], minutesPerDay: 360 }).exams[0].total - 1)
  })

  it('counts as done once nothing is due any more today, and isn’t there when nothing was due', () => {
    const c = course('bio', {})
    c.questions = [{ ...question('bio', 'q1', 'biou1'), srs: srs(at(1), NOW - 600_000) }]
    const p = buildPlan({ now: NOW, courses: [c], minutesPerDay: 360 })
    const t = p.days[0].tasks.find((x) => x.kind === 'reviews')!
    expect(t).toMatchObject({ done: true, title: 'Reviews done (1)', doneAt: NOW - 600_000 })
    expect(buildPlan({ now: NOW, courses: [course('bio', {})], minutesPerDay: 360 }).days[0].tasks.some((x) => x.kind === 'reviews')).toBe(false)
  })

  it('replaces the one-off “Redo your mistakes” once the review queue has questions in it', () => {
    const fresh = courseTasks(course('bio', {}), true, NOW)
    expect(fresh.tasks.some((t) => t.kind === 'mistakes')).toBe(true)
    const c = course('bio', {})
    c.questions = [{ ...question('bio', 'q1', 'biou1'), srs: srs(at(2)) }]
    const t = courseTasks(c, true, NOW)
    expect(t.tasks.some((x) => x.kind === 'mistakes')).toBe(false)
    expect(t.tasks.some((x) => x.kind === 'reviews')).toBe(false)
  })
})

describe('the mock exam', () => {
  const fmt = (minutes: number) => ({
    minutes, counts: { mcq: 20, truefalse: 0, short: 2, essay: 1 }, totalMarks: 50, unitIds: null, styleNotes: [], from: 'typed' as const, updatedAt: 1,
  })
  it('is a mock of the real exam when its format is set, timed like it', () => {
    const c = course('bio', {})
    c.course.examFormat = fmt(90)
    const mock = courseTasks(c, true, NOW).pins[0]
    expect(mock).toMatchObject({ id: 'bio:mock', title: 'Mock of your real exam', link: '/c/bio/plan/mock', minutes: 100 })
    expect(mock.sub).toBe('90 min · 20 MCQ · 2 short answers · 1 essay · then read what you missed')
  })
  it('is half length for a long paper, and the usual timed exam without a format', () => {
    const c = course('bio', {})
    c.course.examFormat = fmt(180)
    expect(courseTasks(c, true, NOW).pins[0]).toMatchObject({ link: '/c/bio/plan/mock?half=1', minutes: 100, title: 'Mock of your real exam, half length' })
    expect(courseTasks(course('bio', {}), true, NOW).pins[0]).toMatchObject({ link: '/c/bio/exams', minutes: 60 })
  })
})

describe('ordering by weak spots and exam weight', () => {
  /** A finished quiz with `right` of `n` questions right on each unit. */
  const scored = (c: PlanCourseData, per: Record<string, [number, number]>) => {
    const qs: Question[] = []
    const answers: Attempt['answers'] = []
    for (const [u, [right, n]] of Object.entries(per))
      for (let i = 0; i < n; i++) {
        const q = question(c.course.id, `${u}q${i}`, u)
        qs.push(q)
        answers.push({ questionId: q.id, selected: [0], text: '', score: i < right ? 1 : 0, feedback: '' })
      }
    c.questions = qs
    c.attempts = [attempt(c.course.id, 'a', { answers, finishedAt: NOW - 1000 })]
  }

  it('goes deeper on the weakest unit first, as the weak-spots report ranks them', () => {
    const c = course('bio', { level: 'some' }, 4, 2)
    // unit 2 at 60%, unit 4 at 20%, unit 1 strong, unit 3 not tested
    scored(c, { biou1: [5, 5], biou2: [3, 5], biou4: [1, 5] })
    const ts = allTasks(buildPlan({ now: NOW, courses: [c], minutesPerDay: 600 }))
    expect([...new Set(ts.filter((t) => t.kind === 'full').map((t) => t.unitId))]).toEqual(['biou4', 'biou2'])
    expect([...new Set(ts.filter((t) => t.kind === 'quick').map((t) => t.unitId))]).toEqual(['biou4', 'biou2', 'biou3'])
  })

  it('a unit under 80% is weak (the report’s line), but only after 3 answers', () => {
    const c = course('bio', {}, 3, 1)
    scored(c, { biou1: [3, 4], biou2: [0, 2] })
    const full = allTasks(buildPlan({ now: NOW, courses: [c], minutesPerDay: 600 })).filter((t) => t.kind === 'full')
    expect(full.map((t) => t.unitId)).toEqual(['biou1'])
  })

  it('covers barely-examined units last and goes deeper on high-weight units first', () => {
    const c = course('bio', {}, 3, 1)
    c.course.examFocus = { units: { biou1: { level: 'low', why: '' }, biou3: { level: 'high', why: '' } }, tip: '', at: 1 }
    const ts = allTasks(buildPlan({ now: NOW, courses: [c], minutesPerDay: 600 }))
    expect(ts.filter((t) => t.kind === 'unit').map((t) => t.unitId)).toEqual(['biou2', 'biou3', 'biou1'])
    expect(ts.filter((t) => t.kind === 'quick').map((t) => t.unitId)).toEqual(['biou3', 'biou2', 'biou1'])
    // the unit numbers stay the course's own
    expect(ts.find((t) => t.unitId === 'biou1' && t.kind === 'unit')!.title).toBe('Unit 1 summary')
  })
})

describe('hours for one day', () => {
  it('a day’s own hours replace the normal amount, and an exam day you set isn’t halved', () => {
    const a = course('a', { at: at(2, 9) })
    const b = course('b', { at: at(4, 14) })
    const p = buildPlan({ now: NOW, courses: [a, b], minutesPerDay: 360, perDay: { [dayKey(at(1))]: 60, [dayKey(at(2))]: 240 } })
    expect(p.days[1].budget).toBe(60)
    expect(p.days[2].budget).toBe(240)
    expect(p.days[3].budget).toBe(360)
    expect(noDayOver(p)).toBe(true)
  })
  it('a day off plans nothing on it', () => {
    const p = buildPlan({ now: NOW, courses: [course('bio', {})], minutesPerDay: 360, perDay: { [dayKey(at(1))]: 0 } })
    expect(p.days[1].tasks).toHaveLength(0)
  })
})
