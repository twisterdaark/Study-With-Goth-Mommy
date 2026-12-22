// What she says once a question is checked: whether you got it, then the explanation, read out.
import type { Question } from './db'
import { line } from './lines'
import { type Mood, say } from './voice'

/** Her reaction and the explanation. `moment` is a reward or penance line, which takes the reaction's place. */
export function explained(q: Pick<Question, 'explanation'>, right: boolean, moment?: string): string {
  const why = q.explanation.trim()
  // "Here's why" when she is about to say why; "read why below" would send you off to read it yourself.
  const react = moment ?? line(why ? (right ? 'boardRight' : 'boardWrong') : right ? 'right' : 'wrong')
  return why ? `${react}\n\n${why}` : react
}

export function explainAloud(q: Pick<Question, 'explanation'>, right: boolean, m?: { text: string; mood: Mood } | null) {
  void say(explained(q, right, m?.text), { mood: m?.mood ?? (right ? 'proud' : 'gentle') })
}
