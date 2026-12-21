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
