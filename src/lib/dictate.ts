// Talking an answer into a text box: where the spoken words go. The live guess is already part of the text (so nothing
// you said is lost if you hand in, or time runs out, mid-sentence) and is swapped for the settled words when they come.

export interface Spot {
  /** The text on either side of where the words go. */
  before: string
  after: string
  /** The live guess for the phrase being spoken. */
  pending: string
  /** You edited the guess itself: your edit stands, and the rest of that phrase is ignored. */
  skip: boolean
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n))

/** Start at the caret, or at the end. */
export function spotAt(text: string, caret = text.length): Spot {
  const c = clamp(caret, text.length)
  return { before: text.slice(0, c), after: text.slice(c), pending: '', skip: false }
}

const NO_SPACE_BEFORE = /^[\s,.;:!?)\]،؛؟]/

/** `before` with the words added, spaced as they should be. */
function add(before: string, words: string): string {
  if (!words) return before
  if (words.startsWith('\n')) return before.trimEnd() ? before.trimEnd() + words : ''
  return before && !/\s$/.test(before) && !NO_SPACE_BEFORE.test(words) ? `${before} ${words}` : before + words
}

const head = (s: Spot) => add(s.before, s.pending)
export function textOf(s: Spot): string {
  const h = head(s)
  return h && s.after && h !== s.before && !/\s$/.test(h) && !NO_SPACE_BEFORE.test(s.after) ? `${h} ${s.after}` : h + s.after
}
export const caretOf = (s: Spot) => head(s).length

/** A new live guess. An empty one only says the phrase is settling: its words follow. */
export function hear(s: Spot, guess: string): Spot {
  const g = guess.trim()
  return s.skip || !g ? s : { ...s, pending: g }
}

/**
 * "New paragraph" at the start or end of a phrase, and "new line" said on its own, break the text. Elsewhere, and after
 * "a" or "the", they are ordinary words.
 */
export function spokenBreaks(phrase: string): string {
  const t = phrase.trim()
  if (/^(new line|سطر جديد)[.,،]?$/i.test(t)) return '\n'
  return t
    .replace(/^(new paragraph|فقرة جديدة)(?=$|[\s.,،:])[\s.,،:]*/i, '\n\n')
    .replace(/(?<!\b(?:a|an|the|this|that|each|every|one|another))\s+(new paragraph|فقرة جديدة)[.,،]?$/i, '\n\n')
}

/** The settled words of the phrase. */
export function settle(s: Spot, phrase: string): Spot {
  if (s.skip) return { ...s, skip: false, pending: '' }
  const before = add(s.before, spokenBreaks(phrase))
  const next = { ...s, before, pending: '' }
  return before !== s.before && s.after && !/\s$/.test(before) && !NO_SPACE_BEFORE.test(s.after) ? { ...next, after: ` ${s.after}` } : next
}

/** Listening ended: a guess that never settled is kept as it is. */
export const finish = (s: Spot): Spot => spotAt(textOf(s), caretOf(s))

/** You typed while talking. */
export function edited(s: Spot, text: string, caret: number): Spot {
  if (s.skip) return { ...spotAt(text, caret), skip: true }
  if (!s.pending) return spotAt(text, caret)
  // Is the guess still there, untouched? Take the copy nearest to where it was.
  const was = head(s).length - s.pending.length
  let at = -1
  for (let i = text.indexOf(s.pending); i >= 0; i = text.indexOf(s.pending, i + 1)) if (at < 0 || Math.abs(i - was) < Math.abs(at - was)) at = i
  if (at < 0) return { ...spotAt(text, caret), skip: true }
  return { before: text.slice(0, at), after: text.slice(at + s.pending.length), pending: s.pending, skip: false }
}
