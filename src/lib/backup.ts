import { db, type Question } from './db'
import { QUESTION_TYPE_LABELS } from './db'

const TABLES = ['courses', 'materials', 'units', 'lessons', 'questions', 'attempts', 'chats'] as const

export async function exportAll(): Promise<Blob> {
  const out: Record<string, unknown> = { app: 'study-with-goth-mommy', version: 1, exportedAt: new Date().toISOString() }
  for (const t of TABLES) out[t] = await db.table(t).toArray()
  return new Blob([JSON.stringify(out)], { type: 'application/json' })
}

/** Merges a backup in; rows with the same id are replaced. */
export async function importAll(file: File): Promise<number> {
  const data = JSON.parse(await file.text())
  if (data?.app !== 'study-with-goth-mommy') throw new Error("That file isn't a backup from this app.")
  let n = 0
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const rows = Array.isArray(data[t]) ? data[t] : []
      await db.table(t).bulkPut(rows)
      n += rows.length
    }
  })
  return n
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** A printable test bank: questions, then an answer key. */
export function bankToMarkdown(title: string, questions: Question[]): string {
  const letters = 'ABCDEFGH'
  const qs = questions
    .map((q, i) => {
      const head = `**${i + 1}.** _(${QUESTION_TYPE_LABELS[q.type]}, ${q.difficulty})_\n\n${q.prompt}`
      const opts = q.choices.map((c, j) => `   ${letters[j]}. ${c}`).join('\n')
      return opts ? `${head}\n\n${opts}` : head
    })
    .join('\n\n')
  const key = questions
    .map((q, i) => {
      const ans = q.choices.length
        ? q.correct.map((j) => letters[j]).join(', ')
        : `${q.modelAnswer}${q.rubric.length ? `\n\n   Rubric:\n${q.rubric.map((r) => `   - ${r}`).join('\n')}` : ''}`
      return `**${i + 1}.** ${ans}\n\n   _${q.explanation}_`
    })
    .join('\n\n')
  return `# ${title}\n\n${qs}\n\n---\n\n## Answer key\n\n${key}\n`
}
