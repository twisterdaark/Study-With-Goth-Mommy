import { z } from 'zod/v4'

// Structured-output schemas. Every field is required and arrays may be empty,
// which keeps them inside what the API's JSON schema support accepts.

export const OutlineSchema = z.object({
  courseTitle: z.string().describe('A short name for the course'),
  overview: z.string().describe('2-4 sentences on what the materials cover'),
  units: z.array(
    z.object({
      title: z.string(),
      summary: z.string(),
      objectives: z.array(z.string()).describe('What the student should be able to do after the unit'),
      lessons: z.array(
        z.object({
          title: z.string(),
          summary: z.string().describe('One or two sentences on what this lesson teaches'),
        }),
      ),
    }),
  ),
})
export type Outline = z.infer<typeof OutlineSchema>

export const GeneratedQuestionSchema = z.object({
  type: z.enum(['mcq', 'multi', 'truefalse', 'short', 'essay']),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  prompt: z.string().describe('The question, in Markdown. May include a short scenario or data.'),
  choices: z
    .array(z.string())
    .describe('mcq: 4-5 options. multi: 4-6 options. truefalse: exactly ["True","False"]. short/essay: empty.'),
  correct: z
    .array(z.number().int())
    .describe('0-based indexes of the correct choices. mcq/truefalse: exactly one. multi: one or more. short/essay: empty.'),
  explanation: z.string().describe('Why the answer is right and why tempting wrong answers are wrong'),
  modelAnswer: z.string().describe('short/essay: a full-marks answer. Others: empty string.'),
  rubric: z
    .array(z.string())
    .describe('short/essay: the specific points a grader looks for, one per item. Others: empty.'),
  lessonTitle: z.string().describe('Title of the lesson this tests, exactly as given, or empty if none fits'),
})
export type GeneratedQuestion = z.infer<typeof GeneratedQuestionSchema>

export const QuestionSetSchema = z.object({
  questions: z.array(GeneratedQuestionSchema),
})

export const LessonSchema = z.object({
  content: z.string().describe('The full lesson in Markdown'),
  keyTerms: z.array(z.object({ term: z.string(), definition: z.string() })),
  checkQuestions: z.array(GeneratedQuestionSchema).describe('3-5 quick questions to check understanding'),
})

export const GradeSchema = z.object({
  results: z.array(
    z.object({
      questionId: z.string(),
      score: z.number().describe('0 to 100: how much of the rubric the answer earned'),
      feedback: z.string().describe('What was good, what was missing or wrong, and how to fix it'),
    }),
  ),
  summary: z.string().describe('Overall feedback on the written answers, 2-4 sentences'),
})
export type GradeResult = z.infer<typeof GradeSchema>

// ---------- formula sheets ----------

export const FormulaSchema = z.object({
  name: z.string().describe('What the formula is called, e.g. "Newton\'s second law" or "Quadratic formula"'),
  latex: z.string().describe('The formula in LaTeX only, no $ signs, using the notation the materials use'),
  symbols: z
    .array(
      z.object({
        symbol: z.string().describe('The symbol in LaTeX, no $ signs'),
        meaning: z.string().describe('What it stands for, a few words'),
        units: z.string().describe('Its units (SI, or the units the materials use), or empty if it has none'),
      }),
    )
    .describe('Every symbol in the formula, once each'),
  whenToUse: z.string().describe('1-2 sentences: the situation or kind of question that calls for this formula'),
  cues: z.array(z.string()).describe('2-5 short words or phrases in a question that tell you to reach for it'),
  gotcha: z.string().describe('One common mistake or trap with it, one sentence'),
  example: z.string().describe('A tiny worked example on one line, with numbers: Markdown with $...$ for the math'),
})
export type GeneratedFormula = z.infer<typeof FormulaSchema>

export const FormulaSheetSchema = z.object({
  groups: z
    .array(
      z.object({
        topic: z.string().describe('Short name of the topic these formulas belong to'),
        unitTitle: z.string().describe('Title of the course unit this topic is in, exactly as given, or empty if none fits'),
        whichOne: z
          .string()
          .describe('"Which one do I use?": 1-3 sentences telling similar formulas in this group apart ("if... use...; if... use..."). Empty if nothing here is easy to confuse.'),
        formulas: z.array(FormulaSchema),
      }),
    )
    .describe('Topics in course order. Empty if the materials have no formulas.'),
})
export type GeneratedFormulaSheet = z.infer<typeof FormulaSheetSchema>

// ---------- board lessons ----------
// She teaches a lesson as a script: parts, each made of short steps. In each step she says a few sentences and
// writes or draws on the board. Everything is a flat, required shape so structured outputs accept it.

export const BOARD_KINDS = ['heading', 'point', 'formula', 'diagram', 'table', 'example', 'question', 'tip'] as const
export const DIAGRAM_LAYOUTS = ['none', 'flow', 'cycle', 'tree', 'layers', 'timeline', 'compare'] as const

export const BoardItemSchema = z.object({
  kind: z
    .enum(BOARD_KINDS)
    .describe(
      'heading: a sub-title. point: one short note (a few words to one line). formula: LaTeX only, no $ signs. diagram: a drawn diagram. table: a small table. example: a real-life example or analogy written as a sticky note. question: a multiple-choice check question. tip: an exam tip or common mistake.',
    ),
  text: z
    .string()
    .describe('heading/point/tip/example: the text (Markdown, $...$ for inline math, keep it short). formula: LaTeX. diagram: its caption. table: its caption or empty. question: the question.'),
  layout: z
    .enum(DIAGRAM_LAYOUTS)
    .describe('diagram only (else "none"). flow: steps left to right. cycle: steps in a loop. tree: the first item is the root and every other item is "parent > child". layers: a stack, top item first. timeline: "when: what" items in order. compare: two columns, items "left | right", the first item is the two column titles.'),
  items: z
    .array(z.string())
    .describe('diagram: its nodes (2-7, each at most 6 words). table: rows as "cell | cell | cell", the first row is the header. question: 3-4 choices. Otherwise empty.'),
  answer: z.number().int().describe('question: 0-based index of the right choice. Otherwise -1.'),
  explain: z.string().describe('question: one or two spoken sentences on why that answer is right. Otherwise empty.'),
})
export type BoardItem = z.infer<typeof BoardItemSchema>

export const BoardSchema = z.object({
  parts: z
    .array(
      z.object({
        title: z.string().describe('Short title of this part, a few words'),
        steps: z.array(
          z.object({
            say: z.string().describe('What she says aloud in this step: 1-3 short spoken sentences, no Markdown, no LaTeX, numbers and symbols in words.'),
            board: z.array(BoardItemSchema).describe('What she writes or draws while saying it: 0-2 items.'),
          }),
        ),
      }),
    )
    .describe('3-6 parts that build the lesson up one idea at a time'),
})
export type Board = z.infer<typeof BoardSchema>

/** A quick summary is a board too (same items, same player), only much shorter: the limits are in the prompt and are
 *  enforced again after it comes back (see lib/summary.ts). */
export const SummaryBoardSchema = z.object({
  parts: BoardSchema.shape.parts.describe('A few short parts with only the key ideas (the task says how many)'),
})
