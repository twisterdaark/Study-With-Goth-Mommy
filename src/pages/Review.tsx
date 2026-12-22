// A spaced-review sitting: the flashcards and questions due today (one course, or all of them), quickest first.
// Cards flip and you rate them; choice questions are checked in place and rate themselves; written ones show the
// model answer and you rate yourself (no AI call). Anything you miss comes back later in the same sitting.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAskFront } from '../components/AskHer'
import { Markdown } from '../components/Markdown'
import { cardSubject } from '../lib/ask'
import { QuestionCard } from '../components/QuestionCard'
import { momentLine } from '../components/Rewards'
import { type AnswerRecord, db, type Question } from '../lib/db'
import { explainAloud } from '../lib/explain'
import { emptyAnswer, isWritten, scoreChoice } from '../lib/grading'
import { fill } from '../lib/lines'
import { cardSrsOf, dueItems, mistakesOf, questionSrs, rateCard, rateQuestion, type ReviewItem } from '../lib/review'
import { rewardEvent } from '../lib/rewards'
import { getSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { examAtOf, gapLabel, preview, type Rating, RATINGS, type SrsState } from '../lib/srs'
import { say, stopSpeaking } from '../lib/voice'
import './review.css'

const LABEL: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }

/** Her short praise when the pile is cleared (PG, a little teasing). */
const PRAISE = [
  'All caught up, {you}. That’s exactly how it sticks.',
  'Pile cleared. I do like it when you keep your promises, {you}.',
  'Done already? Look at you, beating the forgetting curve.',
  'Every one reviewed. Your exam doesn’t stand a chance, {you}.',
  'That’s my good student. Same time tomorrow?',
]
const PLAIN_PRAISE = ['All reviews done. Nice work.', 'Queue cleared. That’s how it sticks.', 'Done for today. Well done.']
const CAUGHT_UP = ['Nothing due right now, {you}. Go learn something new and I’ll quiz you on it later.', 'All caught up. Get a few wrong in practice and I’ll bring them back for you.']

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const praiseLine = () => fill(pick(getSettings().persona === 'plain' ? PLAIN_PRAISE : PRAISE))

/** `/review` (every course) and `/c/:courseId/review` (one course; `?attempt=<id>` goes over that attempt's mistakes). */
export function ReviewPage() {
  const { courseId } = useParams()
  const [sp] = useSearchParams()
  const attemptId = sp.get('attempt') ?? undefined
  return <Session key={`${courseId ?? ''}|${attemptId ?? ''}`} courseId={courseId} attemptId={attemptId} />
}

interface Tally {
  cards: number
  questions: number
  right: number
  missed: number
}

/** One course's (or every course's) questions and lessons, and the attempt whose mistakes are being gone over. */
async function load(courseId?: string, attemptId?: string) {
  const [courses, questions, lessons] = await Promise.all([
    courseId ? db.courses.where('id').equals(courseId).toArray() : db.courses.toArray(),
    courseId ? db.questions.where({ courseId }).toArray() : db.questions.toArray(),
    courseId ? db.lessons.where({ courseId }).toArray() : db.lessons.toArray(),
  ])
  const attempt = attemptId ? await db.attempts.get(attemptId) : undefined
  return { courses, questions, lessons, attempt }
}

function Session({ courseId, attemptId }: { courseId?: string; attemptId?: string }) {
  const data = useLiveQuery(() => load(courseId, attemptId), [courseId, attemptId])
  const qmap = useMemo(() => new Map((data?.questions ?? []).map((q) => [q.id, q])), [data?.questions])
  const lmap = useMemo(() => new Map((data?.lessons ?? []).map((l) => [l.id, l])), [data?.lessons])
  const cmap = useMemo(() => new Map((data?.courses ?? []).map((c) => [c.id, c])), [data?.courses])

  // The sitting is fixed when it starts (rating an item changes its row, which must not reshuffle the queue).
  const [queue, setQueue] = useState<ReviewItem[] | null>(null)
  const [pos, setPos] = useState(0)
  const [stopped, setStopped] = useState(false)
  const [tally, setTally] = useState<Tally>({ cards: 0, questions: 0, right: 0, missed: 0 })
  const seen = useRef(new Set<string>())
  useEffect(() => {
    let off = false
    void load(courseId, attemptId).then((src) => {
      if (off) return
      const ids = src.attempt ? mistakesOf(src.attempt, new Map(src.questions.map((q) => [q.id, q]))) : undefined
      setQueue(dueItems(src, Date.now(), { courseId, questionIds: ids }))
    })
    return () => {
      off = true
    }
  }, [courseId, attemptId])

  if (!data || !queue) return <p className="muted">Loading…</p>
  if (courseId && !data.courses.length) return <p>That course doesn’t exist (maybe it was deleted).</p>

  const item = queue[pos]
  const done = stopped || !item
  const mistakes = !!data.attempt
  const home = courseId ? `/c/${courseId}` : '/'

  /** Saves a rating; a miss comes back at the end of this sitting. */
  const commit = (it: ReviewItem, r: Rating, checked: Question | null): Promise<SrsState | null> => {
    const first = !seen.current.has(it.key)
    seen.current.add(it.key)
    if (first)
      setTally((t) => ({
        cards: t.cards + (it.kind === 'card' ? 1 : 0),
        questions: t.questions + (it.kind === 'question' ? 1 : 0),
        right: t.right + (r === 'again' ? 0 : 1),
        missed: t.missed + (r === 'again' ? 1 : 0),
      }))
    if (r === 'again') setQueue((q) => [...(q ?? []), it])
    // Hearts the way the other study pages give them: checked questions like practice, self-rated ones like cards.
    if (checked) explainAloud(checked, r !== 'again', momentLine(rewardEvent('answer', { right: r !== 'again', source: 'practice', questionId: checked.id, voice: 'caller' })))
    else if (r !== 'again') rewardEvent('answer', { right: true, source: 'card', questionId: it.kind === 'question' ? it.questionId : undefined })
    return it.kind === 'card' ? rateCard(it.lessonId, it.term, r) : rateQuestion(it.questionId, r)
  }
  const next = () => {
    stopSpeaking()
    setPos((p) => p + 1)
  }

  const title = mistakes ? 'Your mistakes' : courseId ? 'Due today' : 'All your courses'
  const left = Math.max(0, queue.length - pos)
  const total = queue.length

  return (
    <div className={`stack rv ${courseId ? '' : 'page'}`}>
      {!courseId && (
        <header className="rv-head">
          <p className="eyebrow">Spaced review</p>
          <h1 className="course-title">Due today</h1>
        </header>
      )}
      {done ? (
        <Finish tally={tally} empty={!total} mistakes={mistakes} home={home} courseId={courseId} attemptId={attemptId} attemptTitle={data.attempt?.title} />
      ) : (
        <>
          <div className="rv-bar">
            <div className="rv-bar-text">
              <strong className="rv-title">{title}</strong>
              {mistakes && data.attempt && <span className="rv-from clamp1">{data.attempt.title}</span>}
            </div>
            <span className="rv-left" aria-live="polite">
              {left} left
            </span>
            <button className="ghost small" onClick={() => setStopped(true)} data-sfx="soft">
              Finish for now
            </button>
            <span className="rv-meter" aria-hidden>
              <span style={{ width: `${Math.round((pos / Math.max(1, total)) * 100)}%` }} />
            </span>
          </div>
          <Item
            key={`${item.key}#${pos}`}
            item={item}
            question={item.kind === 'question' ? qmap.get(item.questionId) : undefined}
            state={item.kind === 'card' ? (lmap.get(item.lessonId) ? cardSrsOf(lmap.get(item.lessonId)!, item.term) : null) : qmap.get(item.questionId) ? questionSrs(qmap.get(item.questionId)!) : null}
            examAt={examAtOf(cmap.get(item.courseId))}
            courseName={courseId ? undefined : cmap.get(item.courseId)?.name}
            commit={commit}
            next={next}
          />
        </>
      )}
    </div>
  )
}

interface ItemProps {
  item: ReviewItem
  question?: Question
  state: SrsState | null
  examAt: number | null
  courseName?: string
  commit: (it: ReviewItem, r: Rating, checked: Question | null) => Promise<SrsState | null>
  next: () => void
}

function Item(p: ItemProps) {
  const { item, question: q, courseName } = p
  const where = courseName && <span className="tag faint rv-course clamp1">{courseName}</span>
  if (item.kind === 'card')
    return (
      <div className="rv-item">
        <CardItem {...p} />
      </div>
    )
  if (!q)
    return (
      <div className="card stack rv-item">
        <p className="muted">This question was deleted from the bank.</p>
        <button className="self-start" onClick={p.next}>
          Skip it <span aria-hidden>›</span>
        </button>
      </div>
    )
  return (
    <div className="rv-item">
      {where}
      {isWritten(q) ? <WrittenItem {...p} question={q} /> : <ChoiceItem {...p} question={q} />}
    </div>
  )
}

/** Four rating buttons, each with when the item would come back. Keys 1 to 4 press them. */
function RateRow({ state, examAt, onRate, ask }: { state: SrsState | null; examAt: number | null; onRate: (r: Rating) => void; ask: string }) {
  const [now] = useState(() => Date.now())
  const labels = useMemo(() => preview(state, now, examAt), [state, now, examAt])
  const fired = useRef(false)
  const rate = (r: Rating) => {
    if (fired.current) return
    fired.current = true
    onRate(r)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('textarea, input, select') || e.ctrlKey || e.metaKey || e.altKey) return
      const i = ['1', '2', '3', '4'].indexOf(e.key)
      if (i >= 0) rate(RATINGS[i])
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <div className="rv-rate-wrap">
      <p className="rv-ask">{ask}</p>
      <div className="rv-rate" role="group" aria-label={ask}>
        {RATINGS.map((r, i) => (
          <button key={r} className={`rv-r rv-${r} ${r === 'good' ? '' : 'secondary'}`} onClick={() => rate(r)} title={`${LABEL[r]}: back in ${labels[r]} (key ${i + 1})`}>
            <span className="rv-rl">{LABEL[r]}</span>
            <span className="rv-rg">{labels[r]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function CardItem({ item, state, examAt, courseName, commit, next }: ItemProps) {
  const [flipped, setFlipped] = useState(false)
  useEffect(() => {
    if (flipped) return
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if ((e.key === ' ' || e.key === 'Enter') && !t?.closest('button, a, textarea, input, select')) {
        e.preventDefault()
        setFlipped(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [flipped])
  useAskFront(item.kind === 'card' ? cardSubject(item.courseId, item, flipped) : null)
  if (item.kind !== 'card') return null
  return (
    <div className="stack center rv-card">
      <div className="rv-tags">
        {courseName && <span className="tag faint rv-course clamp1">{courseName}</span>}
        <span className="tag">Flashcard</span>
      </div>
      <button className={`flash ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(!flipped)} aria-label={flipped ? 'Show the term' : 'Show what it means'}>
        {flipped ? (
          <div>
            <div className="rv-term-small">{item.term}</div>
            <Markdown>{item.definition}</Markdown>
            <div className="muted small">{item.where}</div>
          </div>
        ) : (
          <div className="term">{item.term}</div>
        )}
      </button>
      {flipped ? (
        <RateRow
          state={state}
          examAt={examAt}
          ask="How well did you know it?"
          onRate={(r) => {
            void commit(item, r, null)
            next()
          }}
        />
      ) : (
        <>
          <button onClick={() => setFlipped(true)}>Show what it means</button>
          <p className="muted small">Say it in your head first, then flip.</p>
        </>
      )}
    </div>
  )
}

function ChoiceItem({ item, question: q, commit, next }: ItemProps & { question: Question }) {
  const [a, setA] = useState<AnswerRecord>(() => emptyAnswer(q.id))
  const [after, setAfter] = useState<string>('')
  const checked = a.score != null
  const check = () => {
    const score = scoreChoice(q, a.selected)
    const right = score >= 0.999
    setA({ ...a, score })
    if (right) sfx.right()
    else sfx.wrong()
    const now = Date.now()
    void commit(item, right ? 'good' : 'again', q).then((s) => s && setAfter(right ? `Next review in ${gapLabel(s.due, now)}.` : 'It comes back at the end of this round, then tomorrow.'))
  }
  return (
    <div className="stack">
      <QuestionCard ask="quick" question={q} answer={a} onChange={setA} revealed={checked} onStar={() => db.questions.update(q.id, { starred: !q.starred })} />
      <div className="row wrap rv-actions">
        {after && <span className="muted small grow">{after}</span>}
        {!after && <span className="grow" />}
        {checked ? (
          <button onClick={next} autoFocus>
            Next <span aria-hidden>›</span>
          </button>
        ) : (
          <button onClick={check} disabled={!a.selected.length}>
            Check
          </button>
        )}
      </div>
    </div>
  )
}

function WrittenItem({ item, question: q, state, examAt, commit, next }: ItemProps & { question: Question }) {
  const [a, setA] = useState<AnswerRecord>(() => emptyAnswer(q.id))
  const [shown, setShown] = useState(false)
  return (
    <div className="stack">
      <QuestionCard ask="quick" question={q} answer={a} onChange={setA} revealed={shown} onStar={() => db.questions.update(q.id, { starred: !q.starred })} />
      {shown ? (
        <RateRow
          state={state}
          examAt={examAt}
          ask="Compare with the model answer. How did you do?"
          onRate={(r) => {
            if (r === 'again') sfx.soft()
            void commit(item, r, null)
            next()
          }}
        />
      ) : (
        <div className="row wrap rv-actions">
          <span className="muted small grow">Write it out (or say it aloud), then check yourself.</span>
          <button onClick={() => setShown(true)}>Show the model answer</button>
        </div>
      )}
    </div>
  )
}

function Finish({
  tally,
  empty,
  mistakes,
  home,
  courseId,
  attemptId,
  attemptTitle,
}: {
  tally: Tally
  empty: boolean
  mistakes: boolean
  home: string
  courseId?: string
  attemptId?: string
  attemptTitle?: string
}) {
  const n = tally.cards + tally.questions
  const [text] = useState(() => (n ? praiseLine() : fill(pick(getSettings().persona === 'plain' ? ['Nothing is due right now.'] : CAUGHT_UP))))
  const spoke = useRef(false)
  useEffect(() => {
    if (spoke.current) return
    spoke.current = true
    if (!n) {
      if (!empty) return
      say(text, { mood: 'gentle', speak: false })
      return
    }
    sfx.success()
    // Hearts for clearing the pile (like clearing a flashcard deck); her own line wins when something big happened.
    const m = momentLine(rewardEvent('deck', { n, voice: 'caller' }))
    const extra = m && m.key !== 'cardsDone' ? m.text : ''
    say([text, extra].filter(Boolean).join(' '), { mood: m?.mood ?? 'proud', murmur: 'pleased' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!n)
    return (
      <section className="card stack rv-done">
        <div className="rv-done-mark" aria-hidden>
          ✓
        </div>
        <h2>{empty ? (mistakes ? 'No mistakes to go over' : 'All caught up') : 'See you later'}</h2>
        <p className="mood">{empty ? text : 'Nothing rated this time. Your reviews will wait for you.'}</p>
        <div className="row wrap">
          <Link className="btn" to={courseId ? `/c/${courseId}/practice` : '/'} data-sfx="page">
            {courseId ? 'Practise something new' : 'Back to your courses'} <span aria-hidden>›</span>
          </Link>
          {courseId && (
            <Link className="btn secondary" to={`/c/${courseId}/cards`} data-sfx="page">
              Learn flashcards
            </Link>
          )}
        </div>
      </section>
    )

  return (
    <section className="card stack rv-done">
      <div className="rv-done-mark" aria-hidden>
        ✦
      </div>
      <h2>{mistakes ? 'Mistakes reviewed' : 'Reviews done'}</h2>
      {mistakes && attemptTitle && <p className="muted small">From “{attemptTitle}”</p>}
      <p className="mood">{text}</p>
      <ul className="rv-stats">
        <li>
          <strong>{n}</strong> reviewed
        </li>
        {tally.cards > 0 && (
          <li>
            <strong>{tally.cards}</strong> card{tally.cards === 1 ? '' : 's'}
          </li>
        )}
        {tally.questions > 0 && (
          <li>
            <strong>{tally.questions}</strong> question{tally.questions === 1 ? '' : 's'}
          </li>
        )}
        <li className="good">
          <strong>{tally.right}</strong> right first time
        </li>
        {tally.missed > 0 && (
          <li className="bad">
            <strong>{tally.missed}</strong> to see again
          </li>
        )}
      </ul>
      <p className="muted small">
        {tally.missed > 0 ? 'The ones you missed come back tomorrow, then further apart as they stick.' : 'Each one comes back just before you’d forget it.'}
      </p>
      <div className="row wrap">
        <Link className="btn" to={home} data-sfx="page">
          {courseId ? 'Back to the course' : 'Back to your courses'} <span aria-hidden>›</span>
        </Link>
        {mistakes && attemptId && courseId && (
          <Link className="btn secondary" to={`/c/${courseId}/attempt/${attemptId}`} data-sfx="page">
            Back to the results
          </Link>
        )}
      </div>
    </section>
  )
}
