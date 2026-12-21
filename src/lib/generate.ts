import { generateQuestions, type QuestionRequest, type RunOptions, toQuestion } from './ai'
import { type Course, db, type Lesson, type Material, type Question, touchCourse } from './db'

/** Asking for too many questions at once risks a cut-off reply, so big requests go in batches. */
const BATCH = 20

export async function generateAndSave(
  course: Course,
  materials: Material[],
  lessons: Lesson[],
  existing: Question[],
  req: Omit<QuestionRequest, 'avoid' | 'lessons'>,
  opts: RunOptions,
): Promise<Question[]> {
  const scopeLessons = lessons.filter((l) => req.units.some((u) => u.id === l.unitId))
  const avoid = existing.map((q) => q.prompt)
  const saved: Question[] = []
  let left = req.count
  while (left > 0) {
    if (opts.signal?.aborted) break
    const n = Math.min(BATCH, left)
    const gen = await generateQuestions(course, materials, { ...req, count: n, lessons: scopeLessons, avoid }, opts)
    const fallbackUnit = req.units.length === 1 ? req.units[0].id : null
    const qs = gen
      .filter((g) => req.types.includes(g.type))
      .map((g) => toQuestion(g, course.id, scopeLessons, fallbackUnit, req.purpose === 'exam' ? 'exam' : 'bank'))
      .filter((q) => q !== null)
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
