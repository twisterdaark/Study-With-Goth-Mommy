// Arabic: which language she teaches a course in, what Claude is told about it, and small helpers that tell which way a
// piece of text reads. Text itself is never marked with a language: it is looked at when it is shown, so old courses,
// mixed courses and English terms inside Arabic all work.
import { escapeMoney } from './money'
import { type TeachLang, getSettings } from './settings'

export type { TeachLang } from './settings'

export const TEACH_LANGS: { id: TeachLang; label: string; short: string; note: string }[] = [
  { id: 'auto', label: 'Match my materials', short: 'Auto', note: 'Arabic materials or topics are taught in Arabic, English ones in English' },
  { id: 'en', label: 'English', short: 'English', note: 'She explains in English, even when the materials are in Arabic' },
  { id: 'ar', label: 'العربية الفصحى', short: 'فصحى', note: 'She explains and writes in clear standard Arabic' },
  { id: 'arz', label: 'عامية مصرية', short: 'مصري', note: 'She talks in Egyptian Arabic, and writes notes and questions in standard Arabic' },
]
export const isTeachLang = (x: unknown): x is TeachLang => TEACH_LANGS.some((l) => l.id === x)

// ---------- looking at text ----------

const AR_LETTER = /[\u0620-\u064a\u066e-\u06d3\u06fa-\u06ff\u0750-\u077f\u08a0-\u08c7\ufb50-\ufdfb\ufe70-\ufefc]/g
const LATIN_LETTER = /[a-zA-Z\u00c0-\u024f]/g
/** Math, code and links have Latin letters whatever the language around them. */
const stripped = (t: string) =>
  escapeMoney(t)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/(?<!\\)\$(?:\\.|[^$\\\n])+\$/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')

/** Is this text (mostly) Arabic? An Arabic sentence with a few English terms in it, even at its start, still is. */
export function isArabic(text: string | null | undefined): boolean {
  if (!text) return false
  const t = stripped(text)
  const ar = t.match(AR_LETTER)?.length ?? 0
  if (!ar) return false
  const la = t.match(LATIN_LETTER)?.length ?? 0
  return ar / (ar + la) >= 0.35
}

/** The `dir` for an element showing this text (undefined: left to right, as the page is). */
export const dirOf = (text: string | null | undefined): 'rtl' | undefined => (isArabic(text) ? 'rtl' : undefined)

/** Arabic letters for the choices of an Arabic question (أ ب ج د), as Arabic exams print them. */
const AR_CHOICES = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي']
export const choiceLetter = (i: number, arabic = false) => (arabic ? AR_CHOICES[i] : 'ABCDEFGHIJ'[i]) ?? String(i + 1)

/** True / False are stored in English; an Arabic question shows them in Arabic. */
export function choiceText(choice: string, arabic: boolean): string {
  if (!arabic) return choice
  return choice === 'True' ? 'صح' : choice === 'False' ? 'خطأ' : choice
}

/** Whether a true/false choice means true, in either language (null: can't tell). */
export function meansTrue(choice: string): boolean | null {
  const t = choice.replace(/[\u064b-\u0652\u0640]/g, '').trim().toLowerCase()
  if (/^(f\b|false|no\b|خط[أاإ]|غلط|خاطئ|غير|ليس|لا(\s|$))/.test(t)) return false
  if (/^(t\b|true|yes\b|صح|صواب|صائب|نعم)/.test(t)) return true
  return null
}

// ---------- the course's language ----------

interface LangCourse {
  name: string
  description?: string
  overview?: string
  lang?: TeachLang | null
}

/** What was picked for this course, else the default in Settings. */
export const pickedLang = (course: Pick<LangCourse, 'lang'>): TeachLang => course.lang ?? getSettings().teachLang

/** The language a course is really taught in: "match my materials" is settled by what the course is written in. */
export function courseLang(course: LangCourse, titles: string[] = []): Exclude<TeachLang, 'auto'> {
  const l = pickedLang(course)
  if (l !== 'auto') return l
  return isArabic([course.name, course.description, course.overview, ...titles].filter(Boolean).join(' ')) ? 'ar' : 'en'
}

/** The language of the course on screen: her own short lines ("That's right") and the microphone follow it. */
let stage: Exclude<TeachLang, 'auto'> = 'en'
export const setStage = (l: Exclude<TeachLang, 'auto'>) => {
  stage = l
}
export const stageLang = () => stage
export const stageArabic = () => stage !== 'en'

// ---------- what Claude is told ----------

const ARABIC_HOW = `When you write Arabic:
- Everything the student reads or hears is in Arabic: titles, summaries, notes on the board, diagram and table text, questions, explanations and feedback. Where these instructions give wording in English ("The problem", "Your turn", "True or false?", "x squared"), use natural Arabic wording instead. Never switch to English sentences.
- Never change what a program reads: JSON keys, the fixed values listed in a schema (question types, difficulty, kinds, layouts), the choices "True" and "False" of a true/false question, and titles or ids you are asked to repeat exactly as given.
- Text that is read aloud ("say" lines and spoken replies) is written the way it is said: numbers, units, symbols and formulas as Arabic words ("س تربيع", "أكبر من", "أربعون في المئة"). Add a vowel mark (تشكيل) only where a word would be misread without it.
- Give a technical term in Arabic, with its original English or Latin term in brackets the first time if students meet it in books or exams.
- Keep the materials' own symbols and digits. LaTeX holds math only: put Arabic words outside the $ signs, and write Arabic letter symbols (س، ص، ق) in LaTeX as \\text{س}.
- For Arabic language, literature and religious studies, quote verses, hadith, poetry and grammar examples exactly as the materials give them, with their vowel marks; never write a quotation from memory if you aren't sure of its exact words, and say so instead. When you analyse grammar (إعراب), be precise about the sign and the reason.`

const WHO: Record<'m' | 'f', string> = {
  m: 'Address the student with masculine forms (أنتَ).',
  f: 'Address the student with feminine forms (أنتِ).',
}

const EXAM_LANG = `Practice questions, exam items, their choices and model answers are written in the language the materials (and so the real exam) are in; explanations of them and feedback are in the language you teach in. Check questions inside a lesson are in the language you teach in. Accept a student's answer in either language.`

/** The language part of every prompt. Nothing at all for an English course with the default setting and no Arabic. */
export function langRule(lang: TeachLang, noMaterials = false): string {
  const you = WHO[getSettings().arabicYou]
  const exam = noMaterials ? '' : `\n${EXAM_LANG}`
  switch (lang) {
    case 'en':
      return `Language: teach in English. If the materials are in another language, still explain in English, and give the original term in brackets for each key term.${exam}`
    case 'ar':
      return `Language: teach in clear, simple Modern Standard Arabic (العربية الفصحى المبسطة), whatever language the materials or these instructions are in. ${you}\n${ARABIC_HOW}${exam}`
    case 'arz':
      return `Language: teach in Arabic, whatever language the materials or these instructions are in. Everything spoken ("say" lines, chat, calls) is in warm, natural Egyptian Arabic (العامية المصرية), the way a good Egyptian private tutor talks. Everything written for studying (titles, board notes, tables, lesson text, definitions, questions, model answers) is in clear Modern Standard Arabic, as an exam expects. ${you}\n${ARABIC_HOW}${exam}`
    default:
      return `Language: teach in the language the course is in. If the materials (or, without materials, the topic) are mainly in Arabic, teach in clear, simple Modern Standard Arabic; if they are mainly in English, in English. In a chat, answer in the language of the student's newest message. For an Arabic course: ${you}\n${ARABIC_HOW}`
  }
}
