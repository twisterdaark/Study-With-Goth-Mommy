import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { BetaContentBlockParam, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { z } from 'zod/v4'
import type { Course, Difficulty, Lesson, Material, Question, QuestionType, Unit } from './db'
import { uid } from './db'
import { getSettings } from './settings'
import {
  type GeneratedQuestion,
  GradeSchema,
  LessonSchema,
  OutlineSchema,
  QuestionSetSchema,
} from './schemas'

/** Total size of what we'd send (base64 for files), so we can warn before the API refuses. */
export const MAX_REQUEST_CHARS = 30 * 1024 * 1024

export class AIError extends Error {}

function client() {
  const { apiKey } = getSettings()
  if (!apiKey) throw new AIError('Add your Anthropic API key in Settings first.')
  // The key lives only in this browser and goes straight to api.anthropic.com.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 3 })
}

function systemPrompt(): string {
  const { persona, studentName } = getSettings()
  const name = studentName.trim()
  const common = `You are a university tutor working only from the course materials the student uploads. Teach what is in the materials, in the order and depth the materials use. When you add context beyond the materials, keep it standard and accurate, and never contradict them. If the materials are thin on a point, say so rather than inventing specifics such as dates, figures or names. Use Markdown. Write math in LaTeX with $...$ inline and $$...$$ for display.`
  if (persona === 'plain') return `${common} Be clear, direct and encouraging.`
  return `${common}

Your voice: you are "Mommy", a goth tutor. Warm, protective and a little teasing, with a dark, elegant style: velvet, candlelight, moonlit libraries, black coffee. You call the student ${name ? `"${name}", ` : ''}"darling", "little one" or "pet" now and then, praise real effort, and are firm but kind about mistakes. Keep the persona light: it flavours explanations and feedback, never replaces the substance, and stays wholesome. Questions and exam items themselves are written in a neutral academic voice, as a real exam would be.`
}

/** Materials as content blocks. The last one carries a cache breakpoint so every later
 *  request for this course (lessons, questions, grading, chat) reuses the cached read. */
export function materialBlocks(materials: Material[]): BetaContentBlockParam[] {
  const included = materials.filter((m) => m.included)
  if (!included.length) throw new AIError('Upload at least one material (and leave it ticked) first.')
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

function friendly(err: unknown): Error {
  if (err instanceof AIError) return err
  if (err instanceof Anthropic.APIUserAbortError) return new AIError('Stopped.')
  if (err instanceof Anthropic.AuthenticationError) return new AIError('Your API key was rejected. Check it in Settings.')
  if (err instanceof Anthropic.PermissionDeniedError) return new AIError("Your API key doesn't have access to this model. Pick another in Settings.")
  if (err instanceof Anthropic.RateLimitError) return new AIError('Rate limited by the API. Wait a minute and try again.')
  if (err instanceof Anthropic.BadRequestError) return new AIError(`The API refused the request: ${err.message}`)
  if (err instanceof Anthropic.APIConnectionError) return new AIError("Couldn't reach the Anthropic API. Check your connection.")
  if (err instanceof Anthropic.APIError) return new AIError(`API error (${err.status ?? 'unknown'}): ${err.message}`)
  return err instanceof Error ? err : new Error(String(err))
}

function baseParams() {
  const { model, effort } = getSettings()
  return {
    model,
    max_tokens: 64000,
    betas: ['server-side-fallback-2026-07-01'],
    // If the model declines on policy grounds, let the API retry on its default fallback.
    fallbacks: 'default' as const,
    thinking: { type: 'adaptive' as const },
    system: systemPrompt(),
    effort,
  }
}

/** One streamed request whose reply must match `schema`. */
async function runStructured<S extends z.ZodType>(
  schema: S,
  content: BetaContentBlockParam[],
  opts: RunOptions = {},
): Promise<z.infer<S>> {
  const { effort, ...params } = baseParams()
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

export async function generateOutline(materials: Material[], hint: string, opts?: RunOptions) {
  return runStructured(
    OutlineSchema,
    [
      ...materialBlocks(materials),
      {
        type: 'text',
        text: `TASK: Build a course outline from these materials.
Split the content into units (usually one per major topic, chapter or week) and each unit into lessons small enough to study in 15-30 minutes. Cover everything examinable in the materials, follow their order, and don't pad with topics they don't cover.${hint.trim() ? `\n\nThe student adds: ${hint.trim()}` : ''}`,
      },
    ],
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
    [
      ...materialBlocks(materials),
      {
        type: 'text',
        text: `TASK: Teach one lesson of the course "${course.name}".

Units in the course:
${outline}

Unit "${unit.title}": ${unit.summary}
Lessons in this unit:
${siblings}

Write the lesson "${lesson.title}" (${lesson.summary}).
Structure it as: a short hook on why it matters; the core ideas explained step by step in plain language, building from what earlier lessons covered; at least one worked example or walkthrough (worked problems for quantitative topics); common mistakes and exam traps; and a short recap. Use headings, lists and tables where they help. Stick to this lesson's scope; later lessons cover the rest.
Then give the key terms with exact definitions, and 3-5 check questions (mix of types) with full explanations. Set lessonTitle on each to "${lesson.title}".`,
      },
    ],
    opts,
  )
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
    [
      ...materialBlocks(materials),
      {
        type: 'text',
        text: `TASK: Write exactly ${req.count} exam questions for the course "${course.name}".

Scope:
${scope}

Question types to use (spread across them): ${typeLine}.
Difficulty: ${req.difficulty === 'mixed' ? 'a mix, roughly 30% easy, 45% medium, 25% hard' : `all ${req.difficulty}`}.
${purpose}
Rules: base every question on the materials. Multiple-choice distractors must be plausible and drawn from real misconceptions; avoid "all of the above" and "none of the above". Vary which position holds the right answer. Essay questions ask for argument, comparison, evaluation or application, with a 4-6 point rubric. Short answers can be answered in 1-4 sentences or a short calculation. Set lessonTitle to the exact lesson title each question tests.${req.extra?.trim() ? `\n\nThe student adds: ${req.extra.trim()}` : ''}${avoid}`,
      },
    ],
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
    const wasTrue = /^t/i.test(g.choices[g.correct[0]] ?? '')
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
    [
      ...materialBlocks(materials),
      {
        type: 'text',
        text: `TASK: Grade the student's written answers for "${course.name}" like a fair but demanding university marker.
Score each 0-100 against its rubric: credit correct points made in the student's own words, take marks off for errors, gaps and vague claims, and give 0 for blank or off-topic answers. Feedback should name what earned marks, what was missing or wrong, and one concrete way to improve. Return one result per item, using its id as questionId.

${body}`,
      },
    ],
    opts,
  )
}

// ---------- tutor chat ----------

export async function chatStream(
  course: Course,
  materials: Material[],
  history: { role: 'user' | 'assistant'; text: string }[],
  onText: (full: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const { effort, ...params } = baseParams()
  const messages: BetaMessageParam[] = history.map((m, i) =>
    i === 0
      ? {
          role: 'user',
          content: [
            ...materialBlocks(materials),
            { type: 'text', text: `I'm studying "${course.name}" from the materials above. Answer my questions about it.\n\n${m.text}` },
          ],
        }
      : { role: m.role, content: m.text },
  )
  try {
    const stream = client().beta.messages.stream(
      { ...params, max_tokens: 16000, output_config: { effort: effort === 'max' || effort === 'xhigh' ? 'high' : effort }, messages },
      { signal },
    )
    let full = ''
    stream.on('text', (t) => {
      full += t
      onText(full)
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new AIError('The model declined to answer that.')
    return full
  } catch (err) {
    throw friendly(err)
  }
}
