// Flashcards to take into Anki (and Quizlet): plain text files those apps import as they are.
// Anki: tab-separated with header lines (`#separator:tab`, `#html:true`, `#tags column:3`), fields as small HTML, math
// as \( \) and \[ \] (Anki renders those with MathJax), tags `course::unit`. Pure.
import { type Question, QUESTION_TYPE_LABELS } from './db'
import type { ExportData } from './exportDoc'
import { choiceLetter, choiceText, isArabic } from './lang'
import { escapeMoney, unescapeMoney } from './money'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** One level of an Anki tag: no spaces (Anki splits tags on them) and no colons (`::` is its tag tree). */
export const tagPart = (s: string) =>
  s
    .trim()
    .replace(/[^\p{L}\p{N}\s.\-+&]+/gu, ' ')
    .trim()
    .replace(/\s+/g, '_') || 'untitled'

/** A whole tag (levels joined by `::`), with nothing in it that would split it. */
export const ankiTag = (s: string) => s.split('::').map(tagPart).join('::')

/**
 * Markdown with $math$ as an Anki field: HTML-escaped, **bold**, *italic*, `code`, line breaks as <br>, $...$ as \(...\)
 * and $$...$$ as \[...\]. Never contains a tab or a raw newline, so it can't break the file's columns.
 */
export function ankiField(md: string): string {
  const math: string[] = []
  const keep = (tex: string, block: boolean) => {
    math.push(block ? `\\[${esc(tex.trim())}\\]` : `\\(${esc(tex.trim())}\\)`)
    return `\uE000${math.length - 1}\uE000`
  }
  let t = escapeMoney(md.replace(/\r\n?/g, '\n'))
  t = t.replace(/\$\$([\s\S]+?)\$\$/g, (_, x: string) => keep(x, true))
  t = t.replace(/(?<![\\$])\$([^\s$](?:[^$\n]*?[^\s\\$])?)\$(?!\d)/g, (_, x: string) => keep(x, false))
  t = esc(unescapeMoney(t))
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])/g, '<i>$1</i>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\t/g, ' ')
    .trim()
    .replace(/\n/g, '<br>')
  return t.replace(/\uE000(\d+)\uE000/g, (_, i: string) => math[+i])
}

export interface AnkiCard {
  front: string
  back: string
  tags: string[]
}

/** The tag of a lesson's or question's unit: `Course::Unit_title` (just the course when it has none). */
function unitTagger(d: ExportData) {
  const course = tagPart(d.course.name)
  const units = new Map(d.units.map((u) => [u.id, `${course}::${tagPart(`${String(u.order + 1).padStart(2, '0')} ${u.title}`)}`]))
  return (unitId: string | null) => (unitId && units.get(unitId)) || course
}

/** Every lesson's key terms (term -> definition), each term once per lesson, in course order. */
export function termCards(d: ExportData): AnkiCard[] {
  const tag = unitTagger(d)
  const uOrder = new Map(d.units.map((u) => [u.id, u.order]))
  const lessons = [...d.lessons].sort((a, b) => (uOrder.get(a.unitId) ?? 0) - (uOrder.get(b.unitId) ?? 0) || a.order - b.order)
  const out: AnkiCard[] = []
  for (const l of lessons) {
    const seen = new Set<string>()
    for (const t of l.keyTerms) {
      const k = t.term.trim().toLowerCase()
      if (!k || !t.definition.trim() || seen.has(k)) continue
      seen.add(k)
      out.push({
        front: ankiField(t.term),
        back: `${ankiField(t.definition)}<br><br><small>${esc(l.title.trim())}</small>`,
        tags: [tag(l.unitId), 'key_term'],
      })
    }
  }
  return out
}

/** A bank question as a card: the question (and its choices) in front, the answer and why on the back. */
export function questionCard(q: Question, tag: string): AnkiCard {
  const ar = isArabic(q.prompt)
  const choices = q.choices.map((c, i) => `${choiceLetter(i, ar)}. ${ankiField(choiceText(c, ar))}`).join('<br>')
  const kind = `<small>${esc(QUESTION_TYPE_LABELS[q.type])}</small>`
  const front = [ankiField(q.prompt), choices, kind].filter(Boolean).join('<br><br>')
  const right = q.correct.filter((i) => i >= 0 && i < q.choices.length)
  const answer = q.choices.length
    ? `<b>${right.map((i) => `${choiceLetter(i, ar)}. ${ankiField(choiceText(q.choices[i], ar))}`).join('<br>') || '(no answer saved)'}</b>`
    : ankiField(q.modelAnswer || '(no model answer saved)') +
      (q.rubric.length ? `<br><br>${q.rubric.map((r) => `• ${ankiField(r)}`).join('<br>')}` : '')
  const why = q.explanation.trim() ? `<br><br><i>${ankiField(q.explanation)}</i>` : ''
  return { front, back: answer + why, tags: [tag, 'question_bank'] }
}

export function bankCards(d: ExportData): AnkiCard[] {
  const tag = unitTagger(d)
  return d.questions.map((q) => questionCard(q, tag(q.unitId)))
}

/** An Arabic side of a card reads from the right. */
const side = (html: string) => (isArabic(html.replace(/<[^>]*>/g, ' ')) ? `<div dir="rtl">${html}</div>` : html)

/** The file Anki's File > Import reads: header lines, then front, back and tags separated by tabs. */
export function ankiFile(deck: string, cards: AnkiCard[]): string {
  const head = ['#separator:tab', '#html:true', '#notetype:Basic', `#deck:${deck.replace(/[\t\n\r]+/g, ' ').trim() || 'Study'}`, '#tags column:3']
  const rows = cards.map((c) => [side(c.front), side(c.back), c.tags.map(ankiTag).join(' ')].map((f) => f.replace(/[\t\r\n]+/g, ' ')).join('\t'))
  return [...head, ...rows].join('\n') + '\n'
}

/** The whole course as an Anki file: key terms, plus the question bank when asked for. */
export function ankiDeck(d: ExportData, opts: { bank?: boolean } = {}): { text: string; count: number } {
  const cards = [...termCards(d), ...(opts.bank ? bankCards(d) : [])]
  return { text: ankiFile(d.course.name, cards), count: cards.length }
}

/** Plain text for Quizlet's Import box: term, a tab, the definition, one card a line (math left as written). */
export function quizletText(d: ExportData): { text: string; count: number } {
  const one = (s: string) => s.replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
  const seen = new Set<string>()
  const rows = d.lessons
    .flatMap((l) => l.keyTerms)
    .filter((t) => t.term.trim() && t.definition.trim() && !seen.has(t.term.trim().toLowerCase()) && !!seen.add(t.term.trim().toLowerCase()))
    .map((t) => `${one(t.term)}\t${one(t.definition)}`)
  return { text: rows.join('\n') + (rows.length ? '\n' : ''), count: rows.length }
}
