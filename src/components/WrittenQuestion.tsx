// A written question outside a quiz (lesson checks, reviews): answer it, then have her mark it or just see the model
// answer. Seeing the model answer first doesn't take marking away.
import { type ReactNode, useEffect } from 'react'
import { gradeText } from '../lib/attempts'
import { type AnswerRecord, db, type Question } from '../lib/db'
import { sfx } from '../lib/sfx'
import { releaseMic, say } from '../lib/voice'
import { JobStatus, useJob } from './Job'
import { QuestionCard } from './QuestionCard'

interface Props {
  question: Question
  answer: AnswerRecord
  onAnswer: (a: AnswerRecord) => void
  /** The model answer is showing. */
  shown: boolean
  onShow: () => void
  number?: number
  onStar?: () => void
  ask?: 'quick'
  /** Shown beside the buttons before anything is revealed. */
  hint?: string
  /** Shown under the card once the model answer or the mark is there. */
  children?: ReactNode
}

export function WrittenQuestion({ question: q, answer, onAnswer, shown, onShow, number, onStar, ask, hint, children }: Props) {
  const job = useJob()
  const marked = answer.score != null
  const { stop } = job
  // Moving on stops the marking, so she doesn't read out a mark for a question you have left.
  useEffect(() => stop, [stop])

  const mark = () =>
    void job.run('Marking your answer', async (opts) => {
      releaseMic()
      const course = await db.courses.get(q.courseId)
      if (!course) return
      const materials = await db.materials.where({ courseId: q.courseId }).toArray()
      const g = await gradeText(q, answer.text, course, materials, opts)
      if (opts.signal.aborted) return
      onAnswer({ ...answer, ...g })
      const good = g.score >= 0.7
      if (good) sfx.right()
      else sfx.wrong()
      void say(`${Math.round(g.score * 100)} out of 100. ${g.feedback}`, { mood: good ? 'proud' : 'gentle' })
    })

  const open = shown || marked
  return (
    <div className="stack">
      <QuestionCard
        ask={ask}
        question={q}
        number={number}
        answer={answer}
        // The text being marked stays as it is until the mark is in.
        onChange={job.busy ? undefined : onAnswer}
        revealed={open}
        onStar={onStar}
      />
      <JobStatus job={job} />
      {!marked && !job.busy && (
        <div className="row wrap">
          {(!open || !!answer.text.trim()) && (
            <button type="button" onClick={mark} disabled={!answer.text.trim()} title={answer.text.trim() ? undefined : 'Write or say an answer first'}>
              Mark my answer
            </button>
          )}
          {!open && (
            <button type="button" className="secondary" onClick={onShow}>
              Show model answer
            </button>
          )}
          {!open && hint && <span className="muted small">{hint}</span>}
        </div>
      )}
      {open && !job.busy && children}
    </div>
  )
}
