import type { AnswerRecord, Attempt, Question } from './db'

export const isWritten = (q: Pick<Question, 'type'>) => q.type === 'short' || q.type === 'essay'

/** Score a choice question: 1 if exactly right. "Select all" gets partial credit
 *  (right picks minus wrong picks, over the number of right answers, floored at 0). */
export function scoreChoice(q: Question, selected: number[]): number {
  const right = new Set(q.correct)
  const picked = new Set(selected)
  if (q.type !== 'multi') return picked.size === 1 && right.has(selected[0]) ? 1 : 0
  let hits = 0
  let misses = 0
  picked.forEach((i) => (right.has(i) ? hits++ : misses++))
  return Math.max(0, (hits - misses) / right.size)
}

export function emptyAnswer(questionId: string): AnswerRecord {
  return { questionId, selected: [], text: '', score: null, feedback: '' }
}

/** Mean of graded answers; ungraded ones are left out. */
export function attemptScore(answers: AnswerRecord[]): number | null {
  const graded = answers.filter((a) => a.score != null)
  if (!graded.length) return null
  return graded.reduce((n, a) => n + (a.score ?? 0), 0) / graded.length
}

/** From here on an answer or a result is a pass: never shown in red. */
export const PASS = 0.5
/** The colour of one answer's mark: green when it's all right, gold from half marks up, red below. */
export const markTone = (score: number): 'good' | 'mid' | 'bad' => (score >= 0.999 ? 'good' : score >= PASS ? 'mid' : 'bad')

export function pct(x: number | null | undefined): string {
  return x == null ? '–' : `${Math.round(x * 100)}%`
}

/** Letter grade on a common US scale. */
export function letter(x: number): string {
  const p = x * 100
  if (p >= 93) return 'A'
  if (p >= 90) return 'A-'
  if (p >= 87) return 'B+'
  if (p >= 83) return 'B'
  if (p >= 80) return 'B-'
  if (p >= 77) return 'C+'
  if (p >= 73) return 'C'
  if (p >= 70) return 'C-'
  if (p >= 60) return 'D'
  return 'F'
}

export interface QuestionStats {
  seen: number
  avg: number | null
  last: number | null
}

/** Per-question history across finished attempts. */
export function questionStats(attempts: Attempt[]): Map<string, QuestionStats> {
  const map = new Map<string, { scores: number[]; last: number | null; lastAt: number }>()
  for (const at of attempts) {
    for (const a of at.answers) {
      if (a.score == null) continue
      const s = map.get(a.questionId) ?? { scores: [], last: null, lastAt: 0 }
      s.scores.push(a.score)
      if (at.startedAt >= s.lastAt) {
        s.last = a.score
        s.lastAt = at.startedAt
      }
      map.set(a.questionId, s)
    }
  }
  const out = new Map<string, QuestionStats>()
  map.forEach((s, id) =>
    out.set(id, { seen: s.scores.length, avg: s.scores.reduce((a, b) => a + b, 0) / s.scores.length, last: s.last }),
  )
  return out
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
