// Teach it back (the Feynman technique): you explain a lesson or a whole unit to her as if you were teaching it, she
// marks what you got right and what's missing or wrong (each gap with the right idea in one line) and asks one
// follow-up. The last few tries live on the Lesson / Unit row (`teachBack`), so they sync and back up with no new
// table; the gaps can join the spaced-review queue as short questions (Question.srs).
import { dropMathSigns } from './money'
import { z } from 'zod/v4'
import { runStructured, type RunOptions } from './ai'
import { type Course, db, type Lesson, type Material, type Question, touchCourse, type Unit, uid } from './db'
import { newSrs, STEP_MS } from './srs'
import { lessonSource, unitSource } from './summary'
import type { Mood } from './voice'

/** One teach-back: when, the score (0-100) and the gaps she found (one line each). */
export interface TeachTry {
  at: number
  score: number
  gaps: string[]
}

/** Tries kept per lesson or unit. */
export const KEEP_TRIES = 5

export type TeachScope = { kind: 'lesson'; lesson: Lesson } | { kind: 'unit'; unit: Unit }

export const scopeId = (s: TeachScope) => (s.kind === 'lesson' ? s.lesson.id : s.unit.id)
export const scopeTitle = (s: TeachScope) => (s.kind === 'lesson' ? s.lesson.title : s.unit.title)
export const triesOf = (s: TeachScope): TeachTry[] => readTries(s.kind === 'lesson' ? s.lesson.teachBack : s.unit.teachBack)

/** Where "Teach it back" lives for a lesson or a unit (the course's Teach it back tab, with the topic picked). */
export const teachHref = (courseId: string, s: { kind: 'lesson' | 'unit'; id: string }) => `/c/${courseId}/teach?${s.kind}=${s.id}`

// ---------- what she sends back ----------

export const TeachGradeSchema = z.object({
  score: z.number().describe('0-100: how completely and correctly the key ideas were explained.'),
  right: z.array(z.string()).describe('What they explained correctly: 1-4 short bullets.'),
  gaps: z
    .array(
      z.object({
        point: z.string().describe("What's missing or wrong, in a few words."),
        fix: z.string().describe('The correct idea, in one plain sentence.'),
        ask: z.string().describe('A short review question whose answer is the fix.'),
      }),
    )
    .describe('The most important things missing or wrong, most important first (0-4).'),
  followUp: z.string().describe('One short question that probes their weakest point.'),
  verdict: z.string().describe('One short spoken line about how they did, in your voice.'),
})
export type TeachGrade = z.infer<typeof TeachGradeSchema>

const one = (s: unknown, max: number) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

/** Tidies a reply: the score clamped to 0-100, empty lines dropped, at most 4 of each, every line kept short. */
export function cleanGrade(g: TeachGrade): TeachGrade {
  const score = Number.isFinite(g.score) ? Math.round(Math.min(100, Math.max(0, g.score))) : 0
  return {
    score,
    right: g.right.map((r) => one(r, 160)).filter(Boolean).slice(0, 4),
    gaps: g.gaps
      .map((x) => ({ point: one(x.point, 160), fix: one(x.fix, 260), ask: one(x.ask, 200) }))
      .filter((x) => x.point || x.fix)
      .slice(0, 4),
    followUp: one(g.followUp, 240),
    verdict: one(g.verdict, 220),
  }
}

/** Her face while she reads the verdict. */
export function moodFor(score: number): Mood {
  if (score >= 85) return 'proud'
  if (score >= 65) return 'happy'
  if (score >= 40) return 'gentle'
  return 'pout'
}

/** A word for the score, for the badge. */
export function bandLabel(score: number): string {
  if (score >= 85) return 'You could teach this'
  if (score >= 65) return 'Nearly there'
  if (score >= 40) return 'Half of it'
  return 'Not yet'
}

// ---------- the tries kept on the row ----------

/** Stored tries, checked (rows come back from sync and backups). */
export function readTries(x: unknown): TeachTry[] {
  if (!Array.isArray(x)) return []
  return x
    .filter((t): t is TeachTry => !!t && typeof t === 'object' && Number.isFinite((t as TeachTry).at) && Number.isFinite((t as TeachTry).score))
    .map((t) => ({ at: t.at, score: Math.round(Math.min(100, Math.max(0, t.score))), gaps: Array.isArray(t.gaps) ? t.gaps.filter((g) => typeof g === 'string') : [] }))
}

/** The tries with a new one added, the last KEEP_TRIES only. */
export function addTry(prev: unknown, t: TeachTry, keep = KEEP_TRIES): TeachTry[] {
  return [...readTries(prev), t].slice(-keep)
}

/** Your best score so far (null: never tried). */
export function bestOf(tries: TeachTry[]): number | null {
  return tries.length ? Math.max(...tries.map((t) => t.score)) : null
}

export async function saveTry(scope: TeachScope, t: TeachTry, courseId: string) {
  if (scope.kind === 'lesson') {
    const row = await db.lessons.get(scope.lesson.id)
    await db.lessons.update(scope.lesson.id, { teachBack: addTry(row?.teachBack, t) })
  } else {
    const row = await db.units.get(scope.unit.id)
    await db.units.update(scope.unit.id, { teachBack: addTry(row?.teachBack, t) })
  }
  await touchCourse(courseId)
}

// ---------- what a full explanation covers ----------

const GENERIC = ['What it is, in plain words', 'Why it matters, or when you use it', 'An example you can picture', 'A mistake people make with it']
const RECAPPY = /^(recap|summary|wrap[- ]?up|review|remember|quick[- ]?fire|to remember)\b|^(ال)?(ملخص|خلاصة|مراجعة|تذكر|تلخيص)/i
const clip = (s: string) => dropMathSigns(s).replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90)

/** 2-4 things a full explanation covers (shown as hints): the lesson's parts, its key terms or its headings; a unit's
 *  objectives or its lessons. Topped up with general prompts when there's little to go on. */
export function coverPoints(scope: TeachScope, lessons: Pick<Lesson, 'unitId' | 'title' | 'order'>[] = []): string[] {
  let pts: string[] = []
  if (scope.kind === 'lesson') {
    const l = scope.lesson
    const parts = (l.board?.parts ?? []).map((p) => clip(p.title)).filter((t) => t && !RECAPPY.test(t))
    const terms = l.keyTerms.map((k) => clip(k.term)).filter(Boolean)
    const heads = [...l.content.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => clip(m[1])).filter((t) => t && !RECAPPY.test(t))
    if (parts.length >= 2) pts = parts
    else if (terms.length >= 2) pts = terms.map((t) => `What “${t}” means`)
    else if (heads.length >= 2) pts = heads
    else if (parts.length) pts = parts
  } else {
    const u = scope.unit
    const objs = u.objectives.map(clip).filter(Boolean)
    const ls = lessons
      .filter((l) => l.unitId === u.id)
      .sort((a, b) => a.order - b.order)
      .map((l) => clip(l.title))
      .filter(Boolean)
    pts = objs.length >= 2 ? objs : ls.length ? ls : objs
  }
  pts = [...new Set(pts)].slice(0, 4)
  for (const g of GENERIC) {
    if (pts.length >= 2) break
    pts.push(g)
  }
  return pts
}

// ---------- marking it ----------

/** What the lesson or unit teaches, for marking against (its board or notes; a unit's summary and lessons). */
export function teachSource(scope: TeachScope, lessons: Lesson[]): string {
  if (scope.kind === 'lesson') {
    const l = scope.lesson
    const body = lessonSource(l, 9000)
    return `${l.summary}${body ? `\n${body}` : ''}`
  }
  const u = scope.unit
  const mine = lessons.filter((l) => l.unitId === u.id).sort((a, b) => a.order - b.order)
  return `${u.summary}\n${u.objectives.length ? `Objectives:\n${u.objectives.map((o) => `- ${o}`).join('\n')}\n` : ''}${unitSource(mine, 16000)}`
}

/** One AI call: the student's explanation marked against the lesson or unit and the course materials. */
export async function gradeTeachBack(
  course: Course,
  materials: Material[],
  scope: TeachScope,
  lessons: Lesson[],
  explanation: string,
  opts?: RunOptions,
): Promise<TeachGrade> {
  const what = scope.kind === 'lesson' ? 'the lesson' : 'the whole unit'
  const points = coverPoints(scope, lessons)
  const raw = await runStructured(
    TeachGradeSchema,
    course,
    materials,
    `TASK: Grade a teach-back.
The student is explaining ${what} "${scopeTitle(scope)}" of the course "${course.name}" in their own words, as if teaching it to you (the Feynman technique), to find the gaps in their understanding before an exam.

What ${what} teaches (mark against this and the materials):
<taught>
${teachSource(scope, lessons)}
</taught>

A full explanation covers:
${points.map((p) => `- ${p}`).join('\n')}

The student's explanation (it may be dictated speech: ignore filler words, spelling and grammar):
<explanation>
${explanation.trim().slice(0, 12000)}
</explanation>

Mark it like a fair, demanding examiner:
- score: 0-100 for how completely and correctly the key ideas were explained. 0 if blank or off-topic; 90+ only if a classmate could learn it from this with nothing important missing or wrong.
- right: 1-4 short bullets (under 12 words each) of what they got right. Empty if nothing.
- gaps: the 0-4 most important things missing or wrong, most important first. point: what's missing or wrong (under 12 words). fix: the correct idea in one plain sentence (under 25 words). ask: a short review question (under 15 words) whose answer is the fix.
- followUp: one short question (under 20 words) that probes their weakest point.
- verdict: one spoken line to the student about how they did (under 20 words, no Markdown, no LaTeX, no symbols).
Keep every field short. Base everything on the lesson and the materials; don't invent facts they don't give.`,
    opts,
  )
  return cleanGrade(raw)
}

// ---------- gaps into the review queue ----------

/** Each gap as a short question, due in the next review sitting (10 minutes from now). */
export function gapQuestions(grade: Pick<TeachGrade, 'gaps'>, scope: TeachScope, courseId: string, now = Date.now()): Question[] {
  const unitId = scope.kind === 'lesson' ? scope.lesson.unitId : scope.unit.id
  const lessonId = scope.kind === 'lesson' ? scope.lesson.id : null
  return grade.gaps
    .filter((g) => g.fix)
    .map((g, i) => ({
      id: uid(),
      courseId,
      unitId,
      lessonId,
      type: 'short' as const,
      difficulty: 'medium' as const,
      prompt: g.ask || `Explain: ${g.point}`,
      choices: [],
      correct: [],
      explanation: g.fix,
      modelAnswer: g.fix,
      rubric: [g.fix],
      source: 'bank' as const,
      starred: false,
      createdAt: now + i,
      srs: { ...newSrs(now), due: now + STEP_MS },
    }))
}

export async function addGapsToReview(grade: Pick<TeachGrade, 'gaps'>, scope: TeachScope, courseId: string): Promise<number> {
  const qs = gapQuestions(grade, scope, courseId)
  if (qs.length) await db.questions.bulkAdd(qs)
  await touchCourse(courseId)
  return qs.length
}

// ---------- what to teach back next ----------

/** Where to start: a lesson you've studied but never taught back (the latest first), else your weakest one under 65%,
 *  else the first lesson you haven't tried, else one that's nearly there (under 85%). Null when all are at 85%+. */
export function nextToTeach(lessons: Lesson[]): Lesson | null {
  const best = (l: Lesson) => bestOf(readTries(l.teachBack))
  const seen = (l: Lesson) => Math.max(l.completedAt ?? 0, l.quickDoneAt ?? 0, l.openedAt ?? 0)
  const studied = lessons.filter((l) => best(l) == null && seen(l) > 0).sort((a, b) => seen(b) - seen(a))
  if (studied.length) return studied[0]
  const under = (n: number) => lessons.filter((l) => (best(l) ?? 100) < n).sort((a, b) => (best(a) ?? 0) - (best(b) ?? 0))
  return under(65)[0] ?? lessons.find((l) => best(l) == null) ?? under(85)[0] ?? null
}
