import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { BetaContentBlockParam, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import { z } from 'zod/v4'
import { getSample, inClaude, type SampleError } from './claude'
import { base64ToBlob } from './files'
import type { Course, Difficulty, Lesson, Material, Question, QuestionType, Unit } from './db'
import { uid } from './db'
import { GIRLS } from './girls'
import { langRule, meansTrue, pickedLang } from './lang'
import { type AnswerLength, getSettings, nameOf } from './settings'
import type { SummaryLimits } from './summary'
import {
  BoardSchema,
  SummaryBoardSchema,
  FormulaSheetSchema,
  type GeneratedQuestion,
  GradeSchema,
  LessonSchema,
  OutlineSchema,
  QuestionSetSchema,
} from './schemas'

/** Total size of what we'd send (base64 for files), so we can warn before the API refuses. */
export const MAX_REQUEST_CHARS = 30 * 1024 * 1024

/** `kind` tells background work what to do about it: 'stop' (asking again won't help until you do something, or your
 *  plan's limit resets), 'wait' (too many at once: try again shortly), 'cancelled' (you stopped it). */
export class AIError extends Error {
  kind?: 'stop' | 'wait' | 'cancelled'
  constructor(message: string, kind?: 'stop' | 'wait' | 'cancelled') {
    super(message)
    this.kind = kind
  }
}

function client() {
  const { apiKey } = getSettings()
  if (!apiKey) throw new AIError('Add your Anthropic API key in Settings first.', 'stop')
  // The key lives only in this browser and goes straight to api.anthropic.com.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 3 })
}

export function systemPrompt(noMaterials = false, course: Pick<Course, 'lang'> = {}): string {
  const s = getSettings()
  const { persona, studentName } = s
  const name = studentName.trim()
  const source = noMaterials
    ? `You are a university tutor. This course has no uploaded materials: the student gave only its topic, so you teach standard, accurate, university-level knowledge of that topic, in a sensible teaching order and at the depth a good university course uses. Never invent specifics you aren't sure of, such as exact figures, dates, names or quotes, and when something depends on the student's own course (notation, what is examined), say so briefly instead of guessing.`
    : `You are a university tutor working only from the course materials the student uploads. Teach what is in the materials, in the order and depth the materials use. When you add context beyond the materials, keep it standard and accurate, and never contradict them. If the materials are thin on a point, say so rather than inventing specifics such as dates, figures or names.`
  const common = `${source} Use Markdown. Write math in LaTeX with $...$ inline and $$...$$ for display. Two $ signs turn everything between them into a formula, so write money as a plain amount outside the math ($200,000) and never put ordinary sentences between $ signs.\n\n${langRule(pickedLang(course), noMaterials)}\n`
  if (persona === 'plain') return `${common}\nBe clear, direct and encouraging.`
  return `${common}

Your voice: ${GIRLS[s.girl].prompt(nameOf(s), `${name ? `"${name}" or ` : ''}a pet name`)} In Arabic, keep the same character with natural Arabic endearments and jokes instead of translated English ones. Keep the persona light: it flavours explanations and feedback, never replaces the substance, and any flirting stays playful and PG. Questions and exam items themselves are written in a neutral academic voice, as a real exam would be.`
}

/** What a course is about, for a course made from a topic alone (no materials). */
export type CourseTopic = Pick<Course, 'name' | 'description' | 'lang'>

/** True when nothing is ticked, so Claude teaches the course's topic from standard knowledge instead. */
export const isTopicOnly = (materials: Material[]) => !materials.some((m) => m.included)

/** The topic as the student gave it (stored as the course description), else the course name. */
export const courseTopic = (course: CourseTopic) => course.description.trim() || course.name.trim()

/** Stands in for the materials when a course has none: the topic, and how to teach without materials. */
export function topicSource(course: CourseTopic): string {
  const topic = courseTopic(course)
  const named = topic !== course.name.trim() ? `Course: ${course.name.trim()}\n` : ''
  return `<course_topic>
${named}${topic}
</course_topic>
There are no uploaded materials for this course: the student gave only the topic above. Wherever these instructions mention the materials, use standard, accurate, university-level knowledge of this topic instead, the way a well-regarded textbook and syllabus cover it. Don't invent specifics you aren't sure of (exact figures, dates, names, quotes or sources).`
}

/** Materials as content blocks. The last one carries a cache breakpoint so every later
 *  request for this course (lessons, questions, grading, chat) reuses the cached read.
 *  With nothing ticked, the course's topic stands in (given `course`). */
export function materialBlocks(materials: Material[], course?: CourseTopic): BetaContentBlockParam[] {
  const included = materials.filter((m) => m.included)
  if (!included.length) {
    if (!course) throw new AIError('Upload at least one material (and leave it ticked) first.')
    // Too short to be worth a cache breakpoint.
    return [{ type: 'text', text: topicSource(course) }]
  }
  const size = included.reduce((n, m) => n + m.data.length, 0)
  if (size > MAX_REQUEST_CHARS)
    throw new AIError('The ticked materials are too big to send at once (about 30 MB max). Untick some and try again.')

  const blocks: BetaContentBlockParam[] = included.map((m): BetaContentBlockParam => {
    if (m.kind === 'pdf')
      return { type: 'document', title: m.name, source: { type: 'base64', media_type: 'application/pdf', data: m.data } }
    if (m.kind === 'image')
      return {
        type: 'image',
        source: { type: 'base64', media_type: m.mediaType as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp', data: m.data },
      }
    return { type: 'document', title: m.name, source: { type: 'text', media_type: 'text/plain', data: m.data } }
  })
  const last = blocks[blocks.length - 1] as { cache_control?: { type: 'ephemeral' } }
  last.cache_control = { type: 'ephemeral' }
  return blocks
}

export interface RunOptions {
  onProgress?: (chars: number) => void
  signal?: AbortSignal
}

/** RunOptions, plus the student's own photos for this task (a problem to solve), sent after the materials. */
export interface TaskOptions extends RunOptions {
  images?: Blob[]
}

function friendly(err: unknown): Error {
  if (err instanceof AIError) return err
  if (err instanceof Anthropic.APIUserAbortError) return new AIError('Stopped.', 'cancelled')
  if (err instanceof Anthropic.AuthenticationError) return new AIError('Your API key was rejected. Check it in Settings.', 'stop')
  if (err instanceof Anthropic.PermissionDeniedError) return new AIError("Your API key doesn't have access to this model. Pick another in Settings.", 'stop')
  if (err instanceof Anthropic.RateLimitError) return new AIError('Rate limited by the API. Wait a minute and try again.', 'wait')
  if (err instanceof Anthropic.BadRequestError) return new AIError(`The API refused the request: ${err.message}`)
  if (err instanceof Anthropic.APIConnectionError) return new AIError("Couldn't reach the Anthropic API. Check your connection.")
  if (err instanceof Anthropic.APIError) return new AIError(`API error (${err.status ?? 'unknown'}): ${err.message}`)
  return err instanceof Error ? err : new Error(String(err))
}

// ---------- running on the viewer's own Claude plan (inside a Claude artifact) ----------

const enc = new TextEncoder()
const bytes = (t: string) => enc.encode(t).length
/** sample() takes at most 256 KiB of text; keep room for instructions and the reply format. */
const PROMPT_BUDGET = 240 * 1024

/** The ticked materials as text for Claude, cut to fit what it can read in one go. */
export function materialsText(materials: Material[], budget = PROMPT_BUDGET - 24 * 1024): { text: string; cut: string[]; images: Material[] } {
  const included = materials.filter((m) => m.included)
  const cut: string[] = []
  let used = 0
  const parts: string[] = []
  for (const m of included) {
    if (m.kind === 'image') continue
    const body = m.kind === 'pdf' ? (m.text ?? '') : m.data
    const head = `<document name="${m.name.replace(/"/g, "'")}">\n`
    const tail = '\n</document>\n'
    const room = budget - used - bytes(head + tail)
    if (room <= 200) {
      cut.push(m.name)
      continue
    }
    let t = body
    if (bytes(t) > room) {
      // cut by characters, then trim until it fits in bytes
      t = t.slice(0, Math.floor(room * 0.95))
      while (bytes(t) > room - 60) t = t.slice(0, Math.floor(t.length * 0.95))
      t += '\n[... the rest of this document was too long to read at once ...]'
      cut.push(m.name)
    }
    parts.push(head + t + tail)
    used += bytes(head + t + tail)
  }
  return { text: parts.join('\n'), cut, images: included.filter((m) => m.kind === 'image') }
}

/** Share of the ticked materials Claude can read at once (1 = all of it). */
export function materialsFit(materials: Material[]): number {
  const total = materials
    .filter((m) => m.included && m.kind !== 'image')
    .reduce((n, m) => n + bytes(m.kind === 'pdf' ? (m.text ?? '') : m.data), 0)
  return total ? Math.min(1, (PROMPT_BUDGET - 24 * 1024) / total) : 1
}

function claudeError(e: unknown): Error {
  const err = e as SampleError
  switch (err?.code) {
    case 'cancelled':
      return new AIError('Stopped.', 'cancelled')
    case 'not_granted':
      return new AIError('Claude access was declined for this app. Reopen it and choose Allow to let her think.', 'stop')
    case 'sampling_disabled':
      return new AIError("Claude isn't available on this account.", 'stop')
    case 'rate_limited':
      return new AIError(
        err.reason === 'usage_limit'
          ? "You've reached your Claude usage limit for now. Try again when it resets."
          : 'Too many requests at once. Wait a moment and try again.',
        err.reason === 'usage_limit' ? 'stop' : 'wait',
      )
    case 'prompt_too_large':
      return new AIError('Too much material to read at once. Untick some materials and try again.')
    case 'refused':
      return new AIError('Claude declined this request. Try different materials or wording.')
    case 'invalid_json':
      return new AIError("The reply didn't come back in the expected shape. Try again.")
    case 'session_expired':
      return new AIError('Your Claude session expired. Sign in again and reload.', 'stop')
    case 'image_rejected':
      return new AIError('One of the images was rejected (too big or an unsupported type).')
    default:
      return new AIError(err?.message ? `Claude couldn't finish: ${err.message}` : 'Claude had a hiccup. Try again.')
  }
}

async function imageBlobs(images: Material[], reserve = 0): Promise<{ blobs: Blob[]; skipped: number }> {
  const sample = await getSample()
  const lim = await sample?.limits().catch(() => null)
  if (!lim?.images || !images.length) return { blobs: [], skipped: images.length }
  const take = images.slice(0, Math.max(0, lim.images.maxCount - reserve))
  return { blobs: take.map((m) => base64ToBlob(m.data, m.mediaType)), skipped: images.length - take.length }
}

/** The materials part of a prompt for Claude: the ticked materials, or the topic when there are none. */
function sourceText(course: CourseTopic, materials: Material[], budget?: number): { text: string; images: Material[] } {
  if (isTopicOnly(materials)) return { text: topicSource(course), images: [] }
  const { text, images } = materialsText(materials, budget)
  return { text: `<materials>\n${text}\n</materials>`, images }
}

async function runClaudeJSON<S extends z.ZodType>(
  schema: S,
  course: CourseTopic,
  materials: Material[],
  task: string,
  opts: TaskOptions = {},
): Promise<z.infer<S>> {
  const sample = await getSample()
  if (!sample) throw new AIError("Claude isn't reachable from this page. Open the app inside Claude.")
  const { text, images } = sourceText(course, materials)
  const own = opts.images ?? []
  const { blobs, skipped } = await imageBlobs(images, own.length)
  const photoNote = blobs.length
    ? `\n${blobs.length} photo(s) of course material are attached as images; treat them as part of the materials.${skipped ? ` (${skipped} more could not be attached this time.)` : ''}`
    : ''
  if (own.length) {
    const lim = await sample.limits().catch(() => null)
    if (!lim?.images) throw new AIError('Photos can’t be sent from here. Type the problem in instead.')
  }
  const all = [...blobs, ...own]
  const prompt = `${systemPrompt(isTopicOnly(materials), course)}

${text}${photoNote}

${task}

Reply with only one JSON value that matches this JSON Schema (no other text):
${JSON.stringify(z.toJSONSchema(schema))}`
  try {
    const { modelTier } = getSettings()
    const value = await sample.json(prompt, {
      modelTier,
      cache: false,
      signal: opts.signal,
      images: all.length ? all : undefined,
      onText: (u) => opts.onProgress?.(u.text.length),
    })
    const parsed = schema.safeParse(value)
    if (!parsed.success) throw new AIError("The reply didn't come back in the expected shape. Try again.")
    return parsed.data
  } catch (e) {
    if (e instanceof AIError) throw e
    throw claudeError(e)
  }
}

const TRANSCRIBE = (n: number) =>
  `Transcribe these ${n} photo(s) of course material into clean Markdown notes, in order. Keep every heading, definition, formula (as LaTeX), list and table; describe diagrams in a sentence or two in [brackets]. Write in the language of the photos and never translate: Arabic pages are read right to left (tables and columns too), and vowel marks (تشكيل), digits and symbols stay exactly as printed. Output only the notes.`

/** Pages read per request: few enough that a full page of dense notes never gets cut off. */
const PAGES_AT_ONCE = 5

/** Reads photos of notes or scanned pages and writes them out as text notes, a few pages at a time. `onStep` hears how
 *  many pages are done. */
export async function transcribeImages(images: Material[], opts?: RunOptions, onStep?: (done: number, total: number) => void): Promise<string> {
  const sample = await getSample()
  if (!sample) throw new AIError("Claude isn't reachable from this page. Open the app inside Claude.")
  const lim = await sample.limits().catch(() => null)
  if (!lim?.images) throw new AIError('Photos can’t be read from here.')
  const size = Math.max(1, Math.min(PAGES_AT_ONCE, lim.images.maxCount))
  const read = async (part: Material[]): Promise<string> => {
    const { text, truncated } = await sample(TRANSCRIBE(part.length), {
      images: part.map((m) => base64ToBlob(m.data, m.mediaType)),
      cache: false,
      signal: opts?.signal,
      onText: (u) => opts?.onProgress?.(u.text.length),
    })
    if (!truncated || part.length === 1) return text
    const half = Math.ceil(part.length / 2)
    return `${await read(part.slice(0, half))}\n\n${await read(part.slice(half))}`
  }
  const out: string[] = []
  try {
    for (let i = 0; i < images.length; i += size) {
      onStep?.(i, images.length)
      out.push(await read(images.slice(i, i + size)))
    }
    return out.join('\n\n')
  } catch (e) {
    throw claudeError(e)
  }
}

function baseParams(noMaterials: boolean, course: CourseTopic) {
  const { model, effort } = getSettings()
  return {
    model,
    max_tokens: 64000,
    betas: ['server-side-fallback-2026-07-01'],
    // If the model declines on policy grounds, let the API retry on its default fallback.
    fallbacks: 'default' as const,
    thinking: { type: 'adaptive' as const },
    system: systemPrompt(noMaterials, course),
    effort,
  }
}

/** One request whose reply must match `schema`: on the viewer's Claude plan inside Claude, else with the API key. */
export async function runStructured<S extends z.ZodType>(
  schema: S,
  course: CourseTopic,
  materials: Material[],
  task: string,
  opts: TaskOptions = {},
): Promise<z.infer<S>> {
  if (inClaude) return runClaudeJSON(schema, course, materials, task, opts)
  const own = await Promise.all((opts.images ?? []).map(imageBlock))
  return runApi(schema, [...materialBlocks(materials, course), ...own, { type: 'text', text: task }], opts, isTopicOnly(materials), course)
}

/** A photo as an image block for the API. */
async function imageBlock(b: Blob): Promise<BetaContentBlockParam> {
  const media = (['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(b.type) ? b.type : 'image/jpeg') as 'image/jpeg'
  return { type: 'image', source: { type: 'base64', media_type: media, data: await blobToBase64(b) } }
}

/** One streamed API request whose reply must match `schema`. */
async function runApi<S extends z.ZodType>(
  schema: S,
  content: BetaContentBlockParam[],
  opts: RunOptions,
  noMaterials: boolean,
  course: CourseTopic,
): Promise<z.infer<S>> {
  const { effort, ...params } = baseParams(noMaterials, course)
  try {
    const stream = client().beta.messages.stream(
      {
        ...params,
        output_config: { effort, format: betaZodOutputFormat(schema) },
        messages: [{ role: 'user', content }],
      },
      { signal: opts.signal },
    )
    let chars = 0
    stream.on('text', (t) => {
      chars += t.length
      opts.onProgress?.(chars)
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new AIError('The model declined this request. Try different materials or wording.')
    if (msg.stop_reason === 'max_tokens') throw new AIError('The answer was too long and got cut off. Ask for fewer items at a time.')
    if (msg.parsed_output == null) throw new AIError("The reply didn't come back in the expected shape. Try again.")
    return msg.parsed_output as z.infer<S>
  } catch (err) {
    throw friendly(err)
  }
}

// ---------- course outline ----------

/** Units and lessons for a course. `course` gives the topic when there are no materials (a course made
 *  from a topic alone); without it, a course with nothing ticked is an error. */
export async function generateOutline(materials: Material[], hint: string, opts?: RunOptions, course?: CourseTopic) {
  const extra = hint.trim() ? `\n\nThe student adds: ${hint.trim()}` : ''
  const title = 'Set courseTitle to a short course name (2-6 words); keep any course code or name the student gave.'
  if (isTopicOnly(materials)) {
    if (!course) throw new AIError('Upload at least one material (and leave it ticked) first.')
    return runStructured(
      OutlineSchema,
      course,
      materials,
      `TASK: Build a course outline for the topic above.
Plan it the way a strong university course (or the exam the student mentions) teaches it: start from the foundations the topic needs, build up step by step to the harder, examinable material, and finish with applications or exam-style problem solving where they fit. Size it to what was asked: a single narrow topic needs 1-3 units, a whole subject 5-10. Split each unit into lessons small enough to study in 15-30 minutes. In the overview, say in a sentence that the course is built from the topic alone, so the student can add their own slides or notes to tailor it. ${title}${extra}`,
      opts,
    )
  }
  return runStructured(
    OutlineSchema,
    course ?? { name: '', description: '' },
    materials,
    `TASK: Build a course outline from these materials.
Split the content into units (usually one per major topic, chapter or week) and each unit into lessons small enough to study in 15-30 minutes. Cover everything examinable in the materials, follow their order, and don't pad with topics they don't cover. ${title}${extra}`,
    opts,
  )
}

// ---------- lessons ----------

export async function generateLesson(
  course: Course,
  units: Unit[],
  unit: Unit,
  lesson: Lesson,
  lessonsInUnit: Lesson[],
  materials: Material[],
  opts?: RunOptions,
) {
  const outline = units.map((u) => `- ${u.title}`).join('\n')
  const siblings = lessonsInUnit.map((l) => `${l.order + 1}. ${l.title}${l.id === lesson.id ? '  <-- this lesson' : ''}`).join('\n')
  return runStructured(
    LessonSchema,
    course,
    materials,
    `TASK: Teach one lesson of the course "${course.name}".

Units in the course:
${outline}

Unit "${unit.title}": ${unit.summary}
Lessons in this unit:
${siblings}

Write the lesson "${lesson.title}" (${lesson.summary}).
Structure it as: a short hook on why it matters; the core ideas explained step by step in plain language, building from what earlier lessons covered; at least one worked example or walkthrough (worked problems for quantitative topics); common mistakes and exam traps; and a short recap. Use headings, lists and tables where they help. Stick to this lesson's scope; later lessons cover the rest.
Then give the key terms with exact definitions, and 3-5 check questions (mix of types) with full explanations. Set lessonTitle on each to "${lesson.title}".`,
    opts,
  )
}

// ---------- formula sheets ----------

/** Every formula in the course, grouped by topic: what each symbol means, when to reach for it, a trap and an example. */
export async function generateFormulaSheet(course: Course, units: Unit[], materials: Material[], opts?: RunOptions) {
  const outline = units.length
    ? `\n\nThe course's units, in order (follow this order, and set unitTitle to the unit each topic is in):\n${units.map((u, i) => `${i + 1}. ${u.title}`).join('\n')}`
    : ''
  return runStructured(
    FormulaSheetSchema,
    course,
    materials,
    `TASK: Make a formula sheet for the course "${course.name}": a summary of every formula in the materials and when to use each, the sheet a student keeps beside them while revising and doing problems.${outline}

What goes on it:
- Every formula, equation, law, identity and rule written as an equation that the materials use or that a student needs to solve their problems. Leave out plain facts and constants on their own (a constant goes in the symbols of the formula that uses it).
- Use the materials' notation and symbols. Don't add formulas from outside the materials, except standard results the materials clearly rely on.
- Group them by topic, in course order, a handful of formulas per topic. Put closely related formulas side by side in the same group, so they can be compared.

For each formula:
- latex: the formula in LaTeX only (no $ signs), so it renders with KaTeX.
- symbols: every symbol in it, once each, with its meaning and units (empty units if it has none).
- whenToUse: the situation that calls for it, in plain words, the way a tutor says "use this when...".
- cues: 2-5 short trigger words or phrases in a question that should make the student reach for it (e.g. "at rest", "constant acceleration", "half-life").
- gotcha: the most common mistake with it (wrong units, a sign, a condition it needs, mixing it up with a similar one).
- example: a tiny worked example on one line, with real numbers, ending in the answer and its units.

For each group, whichOne is a short "which one do I use?" tip that tells its similar formulas apart. Leave it empty when nothing in the group is easy to confuse.

If the materials contain no formulas at all (for example a purely descriptive course), return an empty groups list. Don't invent formulas to fill the sheet.`,
    opts,
  )
}

// ---------- board lessons ----------

/** The lesson as she teaches it at the board: parts of short spoken steps, with notes, diagrams, real-life
 *  examples and check questions written as she goes. */
export async function generateBoard(
  course: Course,
  units: Unit[],
  unit: Unit,
  lesson: Lesson,
  lessonsInUnit: Lesson[],
  materials: Material[],
  opts?: RunOptions,
) {
  const outline = units.map((u) => `- ${u.title}`).join('\n')
  const siblings = lessonsInUnit.map((l) => `${l.order + 1}. ${l.title}${l.id === lesson.id ? '  <-- this lesson' : ''}`).join('\n')
  const written = lesson.content.trim()
    ? `\n\nThe written version of this lesson, to teach from (cover all of it, in this order):\n<lesson>\n${lesson.content.slice(0, 40000)}\n</lesson>`
    : ''
  return runStructured(
    BoardSchema,
    course,
    materials,
    `TASK: Teach one lesson of the course "${course.name}" out loud, at a board, the way a great private tutor would: one small piece at a time, writing and drawing as you talk.

Units in the course:
${outline}

Unit "${unit.title}": ${unit.summary}
Lessons in this unit:
${siblings}

The lesson to teach: "${lesson.title}" (${lesson.summary}).${written}

How to teach it:
- Split it into 3-6 parts, one idea per part, from simple to harder. Each part has 3-8 teaching steps, plus its check questions.
- In each step, "say" is 1-3 short spoken sentences, the way you'd talk to the student face to face: warm, clear, no filler, in your own voice. Point at what you write ("see this arrow", "look at the second box"). It is read aloud, so never use Markdown, LaTeX or symbols there: say "x squared", "is greater than", "about forty percent".
- Write on the board as you go: short notes, never paragraphs; key formulas; and a diagram whenever there's a process, cause and effect, cycle, structure, hierarchy, timeline or comparison. Most parts should have a diagram or a small table.
- Every part has at least one real-life example or analogy the student can picture, from everyday life (kind "example"), and you talk it through.
- For anything quantitative, work an example step by step: one line of working per step, saying why each line follows.
- Ask 2-3 check questions in EVERY part, to keep the student thinking: one mid-part, right after the key idea is explained, and one or two at the end of the part. Mix the kinds: recall, applying the idea to a short real-life case, and spot-the-mistake (a claim or a line of working with an error in it: what is wrong?).
- Each check question is its own step: one board item of kind "question" with 3-4 choices, "answer" the index of the right choice and "explain" why it is right; that step's "say" asks it aloud. Never put two questions in the same step. Start the next part by building on the last answer.
- Mention the common mistakes and exam traps where they come up (kind "tip").
- The last part is a recap of the 3-5 things to remember, and it ends with 2-3 quick-fire check questions, each in its own step.
- Stay within this lesson's scope and the materials. Don't invent figures, dates or names the materials don't give.`,
    opts,
  )
}

/** A question asked in the middle of a board lesson: what is on the board and what she just said go with it. */
export function lessonQuestion(q: {
  lesson: string
  part: string
  board: string[]
  said: string
  circled: string[]
  question: string
}): string {
  return `(We're in the middle of the board lesson "${q.lesson}", in the part "${q.part}".
On the board right now:
${q.board.map((b) => `- ${b}`).join('\n') || '- (nothing yet)'}
You just said: "${q.said}"${q.circled.length ? `\nI circled this on the board: ${q.circled.map((c) => `"${c}"`).join(', ')}` : ''})

${q.question}

Answer like you're at the board with me: spoken, plain words, no tables or lists.`
}

// ---------- quick summaries ----------

const summaryRules = (lim: SummaryLimits, what: string) => `Rules:
- At most ${lim.parts} parts${lim.parts > 2 ? ' (fewer is fine)' : ''}, each with 2-${lim.steps} steps, and no more than ${lim.total} steps in all. Only the key ideas: skip side details, long examples and anything the student can live without.
- Each step's "say" is 1-2 short spoken sentences: warm, plain, no filler. It is read aloud, so no Markdown, LaTeX or symbols there (say "x squared", "about forty percent").
- Write short notes on the board as you go: the key terms, the one formula that matters, and a small diagram or table only where it makes ${what} click. Never paragraphs.
- At most ${lim.questions} check question${lim.questions === 1 ? '' : 's'} in the whole summary (a board item of kind "question" with 3 choices, in its own step whose "say" asks it), near the end.
- The last step names the ${lim.questions > 1 ? '3-5' : '2-3'} things to remember in one or two sentences.
- Stay within the scope and the materials. Don't invent figures, dates or names the materials don't give.`

/** A lesson's quick summary at the board: only the key ideas, in about two minutes. `source` is what the full lesson
 *  teaches (its board or notes), when there is one. */
export async function generateLessonSummary(
  course: Course,
  unit: Unit,
  lesson: Lesson,
  source: string,
  materials: Material[],
  lim: SummaryLimits,
  opts?: RunOptions,
) {
  const from = source.trim()
    ? `\n\nWhat the full lesson teaches (summarise this, in this order):\n<lesson>\n${source}\n</lesson>`
    : ''
  return runStructured(
    SummaryBoardSchema,
    course,
    materials,
    `TASK: Give a QUICK SUMMARY of one lesson of the course "${course.name}" out loud at a board, in about ${lim.minutes} minutes. The student wants the gist fast; the full lesson is there for the details.

Unit "${unit.title}". The lesson: "${lesson.title}" (${lesson.summary}).${from}

${summaryRules(lim, 'the idea')}`,
    opts,
  )
}

/** A whole unit as one short lesson at the board: the key ideas of every lesson in it, in a few minutes. */
export async function generateUnitSummary(
  course: Course,
  unit: Unit,
  lessons: Lesson[],
  source: string,
  materials: Material[],
  lim: SummaryLimits,
  opts?: RunOptions,
) {
  return runStructured(
    SummaryBoardSchema,
    course,
    materials,
    `TASK: Give a UNIT SUMMARY of the unit "${unit.title}" of the course "${course.name}" out loud at a board: the key ideas of all ${lessons.length} of its lessons in one short lesson of about ${lim.minutes} minutes, for a student who wants the whole unit fast (or is revising it).

Unit "${unit.title}": ${unit.summary}
Its lessons, in order, and what each teaches:
${source}

Group the lessons into the parts (one main idea per part, in the unit's order), so every lesson's core idea is covered once.
${summaryRules(lim, 'the unit')}`,
    opts,
  )
}

// ---------- how long her answers are ----------

/** Where she's answering: the Tutor chat, the ask box at the board, or out loud on a call. */
export type AnswerWhere = 'chat' | 'board' | 'call'

const LENGTH_RULES: Record<AnswerLength, Record<AnswerWhere, string>> = {
  short: {
    chat: 'Keep every reply short: 2-4 sentences, about 60-90 words, one idea. No headings, no long lists, no essays. If there is more worth knowing, end with a short offer to go deeper (like "Want me to go deeper?") instead of writing it all out.',
    board: 'Keep it short: 2-3 spoken sentences, about 40-70 words, one idea, and an everyday example only if it really helps. If there is more, offer to go deeper in a few words instead of saying it all.',
    call: 'Keep it very short: 1-2 spoken sentences, under 40 words. One idea, then stop or ask me something back.',
  },
  normal: {
    chat: 'Keep replies focused: about 120-200 words, a short paragraph or two. Use a list or table only when it really helps.',
    board: 'Keep it to 3-5 short spoken sentences, and one everyday example if it helps.',
    call: 'Keep it to 1-3 short spoken sentences.',
  },
  detailed: {
    chat: 'Explain fully and step by step, as long as the question needs (up to about 400 words). Use headings, lists or tables where they help.',
    board: 'Explain it step by step in up to 6-8 spoken sentences, with one everyday example.',
    call: 'Keep it to 2-4 short spoken sentences.',
  },
}

/** How long her reply should be, as an instruction (follows the "Her answers" setting). */
export function answerRule(where: AnswerWhere, len: AnswerLength = getSettings().answerLength): string {
  const deeper =
    len === 'detailed'
      ? ''
      : ` If I ask you to go deeper or for more detail, give a fuller answer (up to about ${len === 'short' ? 200 : 300} words) for that reply only. If I ask for something long on purpose (a cheat sheet, a full worked solution), write it, as tight as you can.`
  return `${LENGTH_RULES[len][where]}${where === 'call' ? '' : deeper}`
}

const NUDGE: Record<AnswerLength, Record<AnswerWhere, string>> = {
  short: { chat: 'Keep it short: about 60-90 words, unless I ask for more.', board: 'Keep it short: 2-3 spoken sentences.', call: '1-2 spoken sentences.' },
  normal: { chat: 'About 120-200 words.', board: '3-5 spoken sentences.', call: '1-3 spoken sentences.' },
  detailed: { chat: '', board: '', call: '' },
}
/** A one-line reminder of the length, added to the newest message only (a long chat history pulls replies longer). */
export function lengthNudge(where: AnswerWhere, len: AnswerLength = getSettings().answerLength): string {
  const n = NUDGE[len][where]
  return n ? `\n\n(${n})` : ''
}

/** What "Go deeper" asks her. */
export const GO_DEEPER = 'Go deeper on that, please.'

/** The most a chat reply may use, thinking included: the prompt sets the length, this only stops a runaway. */
export const ANSWER_TOKENS: Record<AnswerLength, number> = { short: 6000, normal: 10000, detailed: 16000 }

/** A reply cut off by the token cap ends at its last whole sentence (or is left as it is if it has none). */
export function toLastSentence(text: string): string {
  const t = text.trimEnd()
  const m = /[\s\S]*[.!?…؟۔][)"'”’»\]*]*(?=\s|$)/.exec(t)
  return m && m[0].length > t.length * 0.4 ? m[0] : t
}

/** How written marking and model answers are kept short, per the "Her answers" setting. */
function writtenRule(len: AnswerLength, what: 'questions' | 'grading'): string {
  if (what === 'questions') {
    if (len === 'short')
      return 'Keep the writing tight: explanations in 1-2 sentences; a short-answer model answer in 1-3 sentences; an essay model answer is a compact full-marks answer of about 120-180 words (or one line per rubric point), never a full essay.'
    if (len === 'normal') return 'Keep explanations to 2-3 sentences and essay model answers to about 200-300 words.'
    return ''
  }
  if (len === 'short') return 'Keep feedback short: 1-3 sentences per answer (what earned marks, what was missing, one fix), and the summary to 1-2 sentences.'
  if (len === 'normal') return 'Keep feedback to 2-4 sentences per answer.'
  return ''
}

// ---------- question bank / exams ----------

export interface QuestionRequest {
  units: Unit[]
  lessons: Lesson[]
  count: number
  types: QuestionType[]
  difficulty: Difficulty | 'mixed'
  /** Prompts already in the bank, so new ones don't repeat them. */
  avoid: string[]
  extra?: string
  purpose: 'bank' | 'exam'
}

export async function generateQuestions(course: Course, materials: Material[], req: QuestionRequest, opts?: RunOptions) {
  const scope = req.units
    .map((u) => {
      const ls = req.lessons.filter((l) => l.unitId === u.id).map((l) => `    - ${l.title}`).join('\n')
      return `- Unit "${u.title}": ${u.summary}\n${ls}`
    })
    .join('\n')
  const typeLine = req.types.map((t) => typeNames[t]).join(', ')
  const avoid = req.avoid.length
    ? `\n\nThese questions already exist. Don't repeat them or test the exact same fact the same way:\n${req.avoid
        .slice(-150)
        .map((p) => `- ${p.slice(0, 160).replace(/\s+/g, ' ')}`)
        .join('\n')}`
    : ''
  const purpose =
    req.purpose === 'exam'
      ? 'These form one exam paper: balance coverage across the units in scope, order them roughly from easier to harder, and make them read like a real university exam.'
      : 'These go into a question bank for repeated practice: cover different facts, skills and angles, including application and analysis questions, not only recall.'

  const res = await runStructured(
    QuestionSetSchema,
    course,
    materials,
    `TASK: Write exactly ${req.count} exam questions for the course "${course.name}".

Scope:
${scope}

Question types to use (spread across them): ${typeLine}.
Difficulty: ${req.difficulty === 'mixed' ? 'a mix, roughly 30% easy, 45% medium, 25% hard' : `all ${req.difficulty}`}.
${purpose}
Rules: base every question on the materials. Multiple-choice distractors must be plausible and drawn from real misconceptions; avoid "all of the above" and "none of the above". Vary which position holds the right answer. Essay questions ask for argument, comparison, evaluation or application, with a 4-6 point rubric. Short answers can be answered in 1-4 sentences or a short calculation. ${writtenRule(getSettings().answerLength, 'questions')} Set lessonTitle to the exact lesson title each question tests.${req.extra?.trim() ? `\n\nThe student adds: ${req.extra.trim()}` : ''}${avoid}`,
    opts,
  )
  return res.questions
}

const typeNames: Record<QuestionType, string> = {
  mcq: 'multiple choice with one correct answer (mcq)',
  multi: 'select all that apply (multi)',
  truefalse: 'true/false (truefalse)',
  short: 'short answer (short)',
  essay: 'essay (essay)',
}

/** Cleans a generated question and turns it into a stored one. Returns null if unusable. */
export function toQuestion(
  g: GeneratedQuestion,
  courseId: string,
  lessons: Lesson[],
  fallbackUnitId: string | null,
  source: Question['source'],
): Question | null {
  let choices = g.choices.map((c) => c.trim()).filter(Boolean)
  let correct = [...new Set(g.correct)].filter((i) => i >= 0 && i < choices.length)
  if (g.type === 'truefalse') {
    // Written in either language; if the words say nothing, the order does (True comes first).
    const wasTrue = meansTrue(g.choices[g.correct[0]] ?? '') ?? g.correct[0] === 0
    choices = ['True', 'False']
    correct = [wasTrue ? 0 : 1]
  }
  if ((g.type === 'mcq' || g.type === 'multi') && (choices.length < 2 || correct.length === 0)) return null
  if (g.type === 'mcq' && correct.length > 1) correct = [correct[0]]
  if (!g.prompt.trim()) return null
  const isWritten = g.type === 'short' || g.type === 'essay'
  const lesson = lessons.find((l) => l.title.trim().toLowerCase() === g.lessonTitle.trim().toLowerCase())
  return {
    id: uid(),
    courseId,
    unitId: lesson?.unitId ?? fallbackUnitId,
    lessonId: lesson?.id ?? null,
    type: g.type,
    difficulty: g.difficulty,
    prompt: g.prompt.trim(),
    choices: isWritten ? [] : choices,
    correct: isWritten ? [] : correct,
    explanation: g.explanation,
    modelAnswer: g.modelAnswer,
    rubric: g.rubric,
    source,
    starred: false,
    createdAt: Date.now(),
  }
}

// ---------- grading written answers ----------

export interface WrittenAnswer {
  question: Question
  answer: string
}

export async function gradeWritten(course: Course, materials: Material[], items: WrittenAnswer[], opts?: RunOptions) {
  const body = items
    .map(
      ({ question: q, answer }) => `<item id="${q.id}" type="${q.type}">
<question>${q.prompt}</question>
<rubric>${q.rubric.map((r) => `- ${r}`).join('\n')}</rubric>
<model_answer>${q.modelAnswer}</model_answer>
<student_answer>${answer.trim() || '(left blank)'}</student_answer>
</item>`,
    )
    .join('\n\n')
  return runStructured(
    GradeSchema,
    course,
    materials,
    `TASK: Grade the student's written answers for "${course.name}" like a fair but demanding university marker.
Score each 0-100 against its rubric: credit correct points made in the student's own words, take marks off for errors, gaps and vague claims, and give 0 for blank or off-topic answers. An answer may have been spoken and written down by dictation: never take marks off for missing punctuation, filler words, or a word that is clearly a mis-heard version of the right one (unless spelling or grammar is what the question tests). Feedback should name what earned marks, what was missing or wrong, and one concrete way to improve. ${writtenRule(getSettings().answerLength, 'grading')} Return one result per item, using its id as questionId.

${body}`,
    opts,
  )
}

// ---------- tutor chat ----------

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

const CHAT_RULES = (course: Course, noMaterials: boolean, where: AnswerWhere) =>
  `You're tutoring me in the course "${course.name}" ${noMaterials ? '(no uploaded materials yet, so teach the topic above from standard knowledge)' : 'from my materials above'}. Answer my questions about it, quiz me when I ask, and review any files or photos I attach (my notes, homework, essays, past papers): say what's right, what's wrong and how to fix it. Your replies are read aloud, so keep them conversational, like talking to me, not writing an essay.

How long your replies are: ${answerRule(where)}`

export async function chatStream(
  course: Course,
  materials: Material[],
  history: ChatTurn[],
  onText: (full: string) => void,
  signal?: AbortSignal,
  images?: Blob[],
  where: AnswerWhere = 'chat',
): Promise<string> {
  if (inClaude) {
    const sample = await getSample()
    if (!sample) throw new AIError("Claude isn't reachable from this page. Open the app inside Claude.")
    const none = isTopicOnly(materials)
    const { text } = sourceText(course, materials, 150 * 1024)
    const rules = `${systemPrompt(none, course)}\n\n${text}\n\n${CHAT_RULES(course, none, where)}`
    // keep the newest turns that fit beside the materials
    let turns = history.map((m, i) => ({ role: m.role, content: i === history.length - 1 && m.role === 'user' ? m.text + lengthNudge(where) : m.text }))
    while (turns.length > 1 && bytes(rules) + bytes(turns.map((t) => t.content).join('')) > PROMPT_BUDGET) turns = turns.slice(1)
    if (turns[0]?.role === 'assistant') turns = turns.slice(1)
    try {
      const { text: reply, truncated } = await sample([{ role: 'user', content: rules }, ...turns], {
        cache: false,
        signal,
        images: images?.length ? images : undefined,
        modelTier: getSettings().modelTier,
        onText: (u) => onText(u.text),
      })
      return truncated ? toLastSentence(reply) : reply
    } catch (e) {
      throw claudeError(e)
    }
  }
  const none = isTopicOnly(materials)
  const { effort, ...params } = baseParams(none, course)
  const nudged = history.map((m, i) => (i === history.length - 1 && m.role === 'user' ? { ...m, text: m.text + lengthNudge(where) } : m))
  const messages: BetaMessageParam[] = nudged.map((m, i) =>
    i === 0
      ? {
          role: 'user',
          content: [...materialBlocks(materials, course), { type: 'text', text: `${CHAT_RULES(course, none, where)}\n\n${m.text}` }],
        }
      : { role: m.role, content: m.text },
  )
  if (images?.length) {
    const last = messages[messages.length - 1]
    const imgs = await Promise.all(
      images.map(async (b) => ({
        type: 'image' as const,
        source: {
          type: 'base64' as const,
          media_type: (b.type || 'image/jpeg') as 'image/jpeg',
          data: await blobToBase64(b),
        },
      })),
    )
    last.content = [...imgs, ...(typeof last.content === 'string' ? [{ type: 'text' as const, text: last.content }] : (last.content ?? []))]
  }
  try {
    const stream = client().beta.messages.stream(
      { ...params, max_tokens: ANSWER_TOKENS[getSettings().answerLength], output_config: { effort: effort === 'max' || effort === 'xhigh' ? 'high' : effort }, messages },
      { signal },
    )
    let full = ''
    stream.on('text', (t) => {
      full += t
      onText(full)
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new AIError('The model declined to answer that.')
    if (msg.stop_reason === 'max_tokens') {
      if (!full.trim()) throw new AIError('She thought too long about that one. Ask again, or in fewer words?')
      return toLastSentence(full)
    }
    return full
  } catch (err) {
    throw friendly(err)
  }
}

async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}
