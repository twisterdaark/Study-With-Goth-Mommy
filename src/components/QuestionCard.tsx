import type { ReactNode } from 'react'
import type { AnswerRecord, Question } from '../lib/db'
import { QUESTION_TYPE_LABELS } from '../lib/db'
import { isWritten, markTone, pct } from '../lib/grading'
import { choiceLetter, choiceText, dirOf, isArabic } from '../lib/lang'
import { say, stopSpeaking, useCompanion } from '../lib/voice'
import { AskQuestion } from './AskHer'
import { Markdown } from './Markdown'

interface Props {
  question: Question
  answer: AnswerRecord
  onChange?: (a: AnswerRecord) => void
  /** Show the right answer, explanation and any grade. */
  revealed: boolean
  number?: number
  onStar?: () => void
  /** Shown under the card once it is revealed (e.g. "Learn this"). */
  extra?: ReactNode
  /** Asking her about it: 'quick' shows one-tap questions (the question you are on), 'exam' only clears up wording. */
  ask?: 'quick' | 'exam'
}

/** Has her read this out, or stop. */
function ReadAloud({ text }: { text: string }) {
  const c = useCompanion()
  if (!c.voiceAvailable) return null
  const reading = c.speaking && c.line === text
  return (
    <button type="button" className="ghost tiny" onClick={() => (reading ? stopSpeaking() : void say(text, { force: true, mood: 'speaking' }))}>
      {reading ? '■ Stop' : '▶ Read it to me'}
    </button>
  )
}

export function QuestionCard({ question: q, answer, onChange, revealed, number, onStar, extra, ask }: Props) {
  const locked = revealed || !onChange
  const arabic = isArabic(`${q.prompt} ${q.type === 'truefalse' ? '' : q.choices.join(' ')}`)
  const toggle = (i: number) => {
    if (locked) return
    const selected =
      q.type === 'multi'
        ? answer.selected.includes(i)
          ? answer.selected.filter((x) => x !== i)
          : [...answer.selected, i].sort()
        : [i]
    onChange!({ ...answer, selected })
  }

  return (
    <article className="qcard">
      <header className="qhead">
        <span className="tag">{QUESTION_TYPE_LABELS[q.type]}</span>
        <span className={`tag diff-${q.difficulty}`}>{q.difficulty}</span>
        {number != null && <span className="muted small">Question {number}</span>}
        {onStar && (
          <button className="star" onClick={onStar} title={q.starred ? 'Unstar' : 'Star for review'} aria-pressed={q.starred}>
            {q.starred ? '★' : '☆'}
          </button>
        )}
      </header>
      <Markdown>{q.prompt}</Markdown>

      {!isWritten(q) && (
        <ul className="choices" dir={arabic ? 'rtl' : undefined} role={q.type === 'multi' ? 'group' : 'radiogroup'}>
          {q.choices.map((c, i) => {
            const picked = answer.selected.includes(i)
            const right = q.correct.includes(i)
            const cls = ['choice', picked && 'picked', revealed && right && 'right', revealed && picked && !right && 'wrong']
              .filter(Boolean)
              .join(' ')
            return (
              <li key={i}>
                <button
                  className={cls}
                  onClick={() => toggle(i)}
                  disabled={locked}
                  role={q.type === 'multi' ? 'checkbox' : 'radio'}
                  aria-checked={picked}
                >
                  <span className="letter">{choiceLetter(i, arabic)}</span>
                  <Markdown inline>{choiceText(c, arabic)}</Markdown>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {q.type === 'multi' && !revealed && <p className="muted small">Select every correct option.</p>}

      {isWritten(q) && (
        <textarea
          className="answer"
          dir={answer.text ? 'auto' : arabic ? 'rtl' : undefined}
          rows={q.type === 'essay' ? 12 : 4}
          placeholder={q.type === 'essay' ? 'Write your essay…' : 'Your answer…'}
          value={answer.text}
          readOnly={locked}
          onChange={(e) => onChange?.({ ...answer, text: e.target.value })}
        />
      )}

      {revealed && (
        <div className="reveal">
          {answer.score != null && (
            <p className={`verdict ${markTone(answer.score)}`}>
              {isWritten(q) ? `Score: ${pct(answer.score)}` : answer.score >= 0.999 ? 'Correct' : answer.score > 0 ? `Partly right (${pct(answer.score)})` : 'Not quite'}
            </p>
          )}
          {answer.feedback && (
            <div className="feedback">
              <h4>Feedback</h4>
              <Markdown>{answer.feedback}</Markdown>
            </div>
          )}
          {isWritten(q) && q.modelAnswer && (
            <details open={!answer.feedback}>
              <summary>Model answer</summary>
              <Markdown>{q.modelAnswer}</Markdown>
              <ReadAloud text={q.modelAnswer} />
              {q.rubric.length > 0 && (
                <>
                  <h4>Marking points</h4>
                  <ul>
                    {q.rubric.map((r, i) => (
                      <li key={i} dir={dirOf(r)}>{r}</li>
                    ))}
                  </ul>
                </>
              )}
            </details>
          )}
          {q.explanation && (
            <details open={!isWritten(q)}>
              <summary>Explanation</summary>
              <Markdown>{q.explanation}</Markdown>
              <ReadAloud text={q.explanation} />
            </details>
          )}
        </div>
      )}
      {revealed && extra && <div className="ql-foot">{extra}</div>}
      <AskQuestion key={q.id} question={q} answer={answer} quick={!!ask} stage={revealed ? 'checked' : ask === 'exam' ? 'exam' : 'answering'} />
    </article>
  )
}
