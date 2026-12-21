import { db, type Question } from './db'
import { QUESTION_TYPE_LABELS } from './db'
import { inClaude, use } from './claude'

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

/** Saves a file: through Claude's save prompt inside Claude, or a normal browser download. */
export async function download(blob: Blob, filename: string): Promise<'downloaded' | 'declined'> {
  if (inClaude) {
    const d = await use<{ save: (r: { filename: string; data: Blob }) => Promise<unknown> }>('downloads')
    if (!d) throw new Error('Saving files isn’t available here.')
    try {
      await d.save({ filename, data: blob })
      return 'downloaded'
    } catch (e) {
      if ((e as { code?: string })?.code === 'declined') return 'declined'
      throw new Error((e as { message?: string })?.message || 'The file couldn’t be saved.')
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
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
