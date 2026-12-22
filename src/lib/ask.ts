// Asking her while you study: about the quiz question or flashcard in front of you, or anything else on a page.
// Each thing you can ask about is a Subject with its own short conversation, so follow-ups work and moving to the
// next question starts fresh.
import { useSyncExternalStore } from 'react'
import { type ChatTurn, chatStream } from './ai'
import { type AnswerRecord, type Course, db, type Question, QUESTION_TYPE_LABELS, uid } from './db'
import { isWritten, pct } from './grading'
import { choiceLetter, isArabic } from './lang'
import { sfx } from './sfx'
import { murmur, say, setMood, stopSpeaking } from './voice'

/** One tap on the button asks `ask`. */
export interface AskChip {
  label: string
  ask: string
}

export interface Subject {
  key: string
  /** null: no course is open, she answers about studying in general. */
  courseId: string | null
  /** Finishes "Ask her about …" in the box. */
  about: string
  chips: AskChip[]
  /** What she is told about the thing on screen, sent with every question. */
  context: string
  /** The answer is on screen. What she said about it then is hidden again the next time you get the same question. */
  open?: boolean
  /** Kept in the course's "Ask her" chat too. */
  saved?: boolean
}

/** Where you are with a question: still answering it, sitting a mock exam, or it has been checked. */
export type AskStage = 'answering' | 'exam' | 'checked'

// ---------- what you can ask, and what she is told ----------

const CHIPS: Record<'en' | 'ar', Record<'hint' | 'means' | 'terms' | 'why' | 'mine' | 'simpler' | 'more', AskChip>> = {
  en: {
    hint: { label: 'Give me a hint', ask: 'Give me a hint, without telling me the answer.' },
    means: { label: 'What is it asking?', ask: 'I don’t get what this question is asking. Say it in simpler words.' },
    terms: { label: 'Explain the terms', ask: 'Explain the terms in this question to me, like I’m new to them.' },
    why: { label: 'Why is that the answer?', ask: 'Why is that the right answer?' },
    mine: { label: 'Why is mine wrong?', ask: 'Why is my answer wrong? Where did my thinking go off?' },
    simpler: { label: 'Explain it simpler', ask: 'Explain the idea behind this question more simply, with an everyday example.' },
    more: { label: 'Give me a trick for it', ask: 'Give me a quick way to remember this for the exam.' },
  },
  ar: {
    hint: { label: 'أعطيني تلميحًا', ask: 'أعطيني تلميحًا من غير أن تقولي الإجابة.' },
    means: { label: 'ما المطلوب؟', ask: 'لم أفهم المطلوب في هذا السؤال. اشرحيه بكلمات أبسط.' },
    terms: { label: 'اشرحي المصطلحات', ask: 'اشرحي لي مصطلحات هذا السؤال كأنني أسمعها لأول مرة.' },
    why: { label: 'لماذا هذه الإجابة؟', ask: 'لماذا هذه هي الإجابة الصحيحة؟' },
    mine: { label: 'أين أخطأت؟', ask: 'لماذا إجابتي خاطئة؟ أين أخطأت في التفكير؟' },
    simpler: { label: 'اشرحيها أبسط', ask: 'اشرحي فكرة السؤال بطريقة أبسط، بمثال من الحياة اليومية.' },
    more: { label: 'طريقة لحفظها', ask: 'أعطيني طريقة سريعة أتذكر بها هذا في الامتحان.' },
  },
}

const HINT_RULES = `I have NOT answered yet, so help me think without giving it away:
- Never say or imply which choice is right or wrong, never rule choices out for me, and never confirm or deny my pick, even if I ask, guess or beg.
- Do explain what the question is asking, what its terms mean, and the idea or method behind it. Use a different example from the one in the question, and end a hint with one small question that moves me forward.
- If I ask for the answer itself, tease me a little and tell me to give it a try and check it; you'll explain everything after that.`

const EXAM_RULES = `I'm sitting this as a mock exam, so act like the invigilator: only make clear what the question is asking or what an everyday word in it means. No hints, no explaining the course's ideas, no method, and nothing about which choice is right. If I ask for more, tell me warmly to do my best and that you'll go through it with me once I submit.`

/** The question as she sees it. The answer key is only in here once you have answered. */
export function questionContext(q: Question, a: AnswerRecord, stage: AskStage): string {
  const arabic = isArabic(`${q.prompt} ${q.choices.join(' ')}`)
  const pick = (is: number[]) => is.map((i) => `${choiceLetter(i, arabic)}. ${q.choices[i] ?? ''}`).join('; ')
  const written = isWritten(q)
  const mine = written ? a.text.trim() : pick(a.selected)
  const out = [`Question (${QUESTION_TYPE_LABELS[q.type]}):\n${q.prompt}`]
  if (!written) out.push(`Choices:\n${q.choices.map((c, i) => `${choiceLetter(i, arabic)}. ${c}`).join('\n')}`)
  if (stage === 'checked') {
    if (mine) out.push(`My answer: ${mine}`)
    if (a.score != null) out.push(`My mark: ${pct(a.score)}`)
    if (!written) out.push(`Correct answer: ${pick(q.correct)}`)
    if (written && q.modelAnswer) out.push(`Model answer: ${q.modelAnswer}`)
    if (written && q.rubric.length) out.push(`Marking points:\n${q.rubric.map((r) => `- ${r}`).join('\n')}`)
    if (q.explanation) out.push(`Explanation I was shown: ${q.explanation}`)
    if (a.feedback) out.push(`Feedback I was given: ${a.feedback}`)
  } else if (mine) out.push(`${written ? 'My draft so far' : 'My pick so far, not checked'}: ${mine}`)
  const rules =
    stage === 'exam'
      ? EXAM_RULES
      : stage === 'answering'
        ? HINT_RULES
        : `This one has been marked, so explain it openly. Don't just repeat the explanation I was shown: say it another way. If you think the answer key itself is wrong, say so and say why.`
  return `I'm on this quiz question and I'm asking you about it.\n\n<question>\n${out.join('\n\n')}\n</question>\n\n${rules}`
}

export function questionSubject(q: Question, a: AnswerRecord, stage: AskStage): Subject {
  const c = CHIPS[isArabic(q.prompt) ? 'ar' : 'en']
  const wrong = a.score != null && a.score < 0.999 && (a.selected.length > 0 || !!a.text.trim())
  return {
    key: `q:${q.id}`,
    courseId: q.courseId,
    about: 'this question',
    chips: stage === 'exam' ? [c.means] : stage === 'answering' ? [c.hint, c.means, c.terms] : [...(wrong ? [c.mine] : []), c.why, c.simpler, c.more],
    context: questionContext(q, a, stage),
    open: stage === 'checked',
  }
}

export function cardSubject(courseId: string, card: { term: string; definition: string }, flipped: boolean): Subject {
  const c = CHIPS[isArabic(card.term) ? 'ar' : 'en']
  return {
    key: `card:${courseId}:${card.term}`,
    courseId,
    about: 'this card',
    open: flipped,
    chips: flipped ? [c.simpler, c.more] : [{ ...c.hint, ask: isArabic(card.term) ? 'أعطيني تلميحًا لمعنى هذا المصطلح.' : 'Give me a hint for what this term means.' }],
    context: `I'm on this flashcard and I'm asking you about it.\n\n<flashcard>\nTerm: ${card.term}\nMeaning: ${card.definition}\n</flashcard>\n\n${
      flipped ? 'I have seen the meaning, so explain it openly, in other words than the card.' : "I'm still trying to remember the meaning. Give hints only: don't say it unless I ask you straight out to."
    }`,
  }
}

/** Anywhere else: the course that is open, or studying in general. */
export function pageSubject(course: Course | null): Subject {
  const ar = !!course && isArabic(course.name)
  return {
    key: `page:${course?.id ?? ''}`,
    courseId: course?.id ?? null,
    about: course ? 'this course' : 'anything',
    chips: !course
      ? []
      : ar
        ? [{ label: 'بماذا أبدأ؟', ask: 'بماذا أبدأ المذاكرة الآن في هذه المادة؟' }, { label: 'ما أهم ما سيأتي؟', ask: 'ما أهم ما يمكن أن يأتي في امتحان هذه المادة؟' }]
        : [{ label: 'What should I start with?', ask: 'What should I study first in this course?' }, { label: 'What’s likely on the exam?', ask: 'What is most likely to be on the exam in this course?' }],
    context: '',
    saved: !!course,
  }
}

const ANYTHING: Course = {
  id: 'ask-anything',
  name: 'Anything I want to study',
  description: 'A general study chat: help me with whatever subject or question I bring up.',
  overview: '',
  createdAt: 0,
  updatedAt: 0,
}

// ---------- the conversations ----------

export interface Thread {
  turns: ChatTurn[]
  /** The question she is answering now, and what she has said of it. */
  busy: { q: string; text: string } | null
  error: string
  /** Has talk in it from when the answer was showing. */
  open?: boolean
}
const EMPTY: Thread = { turns: [], busy: null, error: '' }
/** Older turns are left out: a question about one question never needs more. */
const KEEP = 10

const threads = new Map<string, Thread>()
const ctrls = new Map<string, AbortController>()
const subs = new Set<() => void>()
/** How many boxes on screen show each conversation: she only reads an answer out if you are still there. */
const seen = new Map<string, number>()
/** What the page has in front of you (a question, a card), for the ask box beside her. */
let front: Subject | null = null

const tell = () => subs.forEach((f) => f())
const sub = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
const put = (key: string, t: Partial<Thread>) => {
  threads.set(key, { ...(threads.get(key) ?? EMPTY), ...t })
  tell()
}

/** The conversation about a subject: nothing, if it would give away an answer you are working out again. */
export function threadOf(s: Subject): Thread {
  const t = threads.get(s.key) ?? EMPTY
  return t.open && !s.open ? EMPTY : t
}
export const useThread = (s: Subject) => useSyncExternalStore(sub, () => threadOf(s))
export const useFront = () => useSyncExternalStore(sub, () => front)
export function setFront(s: Subject) {
  front = s
  tell()
}
export function clearFront(key: string) {
  if (front?.key !== key) return
  front = null
  tell()
}
export function watch(key: string) {
  seen.set(key, (seen.get(key) ?? 0) + 1)
  return () => void seen.set(key, (seen.get(key) ?? 1) - 1)
}

export const stopAsking = (key: string) => ctrls.get(key)?.abort()

/** The turns that go to her: the newest few, starting with one of yours, which carries what is on screen. */
export function withContext(turns: ChatTurn[], context: string): ChatTurn[] {
  let t = turns.slice(-KEEP - 1)
  while (t[0]?.role === 'assistant') t = t.slice(1)
  return context ? t.map((x, i) => (i === 0 ? { ...x, text: `${context}\n\nMy question: ${x.text}` } : x)) : t
}

/** Ask, and get her answer into the conversation. False when it failed or was stopped. */
export async function askHer(s: Subject, question: string): Promise<boolean> {
  const q = question.trim()
  if (!q || threads.get(s.key)?.busy) return false
  const c = new AbortController()
  ctrls.set(s.key, c)
  threads.set(s.key, { ...threadOf(s), busy: { q, text: '' }, error: '', open: s.open })
  tell()
  stopSpeaking()
  sfx.send()
  setMood('thinking')
  murmur('thinking', 'thinking')
  try {
    const [course, materials, past] = await Promise.all([
      s.courseId ? db.courses.get(s.courseId) : ANYTHING,
      s.courseId ? db.materials.where({ courseId: s.courseId }).sortBy('addedAt') : [],
      s.saved && s.courseId ? db.chats.where({ courseId: s.courseId }).sortBy('createdAt') : null,
    ])
    const before: ChatTurn[] = past ? past.map((m) => ({ role: m.role, text: m.text })) : threadOf(s).turns
    const turns = withContext([...before, { role: 'user', text: q }], s.context)
    const at = Date.now()
    const reply = await chatStream(course ?? ANYTHING, materials, turns, (text) => !c.signal.aborted && put(s.key, { busy: { q, text } }), c.signal)
    if (c.signal.aborted) throw new DOMException('Stopped', 'AbortError')
    if (s.saved && s.courseId)
      await db.chats.bulkAdd([
        { id: uid(), courseId: s.courseId, role: 'user', text: q, createdAt: at },
        { id: uid(), courseId: s.courseId, role: 'assistant', text: reply, createdAt: at + 1 },
      ])
    put(s.key, { turns: [...(threads.get(s.key) ?? EMPTY).turns, { role: 'user', text: q }, { role: 'assistant', text: reply }], busy: null })
    sfx.receive()
    if (seen.get(s.key)) void say(reply, { mood: 'speaking' })
    else setMood('idle')
    return true
  } catch (e) {
    setMood('idle')
    put(s.key, { busy: null, error: c.signal.aborted ? '' : e instanceof Error ? e.message : String(e) })
    return false
  } finally {
    if (ctrls.get(s.key) === c) ctrls.delete(s.key)
  }
}

