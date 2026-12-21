import { generateQuestions, type QuestionRequest, type RunOptions, toQuestion } from './ai'
import { type Course, db, type Lesson, type Material, type Question, touchCourse } from './db'

/** Asking for too many questions at once risks a cut-off reply, so big requests go in batches. */
const BATCH = 20

export async function generateAndSave(
  course: Course,
  materials: Material[],
  lessons: Lesson[],
  existing: Question[],
  req: Omit<QuestionRequest, 'avoid' | 'lessons'> & {
    /** Only these lessons (a quiz on one lesson): the questions test just what they teach. */
    onlyLessons?: Lesson[]
  },
  opts: RunOptions,
): Promise<Question[]> {
  const { onlyLessons, ...ask } = req
  const scopeLessons = onlyLessons?.length ? onlyLessons : lessons.filter((l) => req.units.some((u) => u.id === l.unitId))
  if (onlyLessons?.length) {
    const only = `Test only what the lesson${onlyLessons.length > 1 ? 's' : ''} ${onlyLessons.map((l) => `"${l.title}"`).join(', ')} teach${onlyLessons.length > 1 ? '' : 'es'}, and set lessonTitle to ${onlyLessons.length > 1 ? 'the right one' : 'it'}.`
    req = { ...ask, extra: [ask.extra, only].filter(Boolean).join('\n') }
  }
  const avoid = existing.map((q) => q.prompt)
  const saved: Question[] = []
  let left = req.count
  while (left > 0) {
    if (opts.signal?.aborted) break
    const n = Math.min(BATCH, left)
    const gen = await generateQuestions(course, materials, { ...req, count: n, lessons: scopeLessons, avoid }, opts)
    const fallbackUnit = req.units.length === 1 ? req.units[0].id : null
    // A quiz on one lesson: a question whose lessonTitle came back changed still belongs to that lesson.
    const fallbackLesson = onlyLessons?.length === 1 ? onlyLessons[0] : null
    const qs = gen
      .filter((g) => req.types.includes(g.type))
      .map((g) => toQuestion(g, course.id, scopeLessons, fallbackUnit, req.purpose === 'exam' ? 'exam' : 'bank'))
      .filter((q) => q !== null)
      .map((q) => (fallbackLesson && !q.lessonId ? { ...q, lessonId: fallbackLesson.id, unitId: fallbackLesson.unitId } : q))
      // Distinct timestamps keep the bank in the order the questions were written.
      .map((q, i) => ({ ...q, createdAt: q.createdAt + i }))
    await db.questions.bulkAdd(qs)
    saved.push(...qs)
    avoid.push(...qs.map((q) => q.prompt))
    left -= n
  }
  await touchCourse(course.id)
  return saved
}
