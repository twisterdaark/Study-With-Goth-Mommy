import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAskFront } from '../components/AskHer'
import { Markdown } from '../components/Markdown'
import { cardSubject } from '../lib/ask'
import { QuickAnki } from '../components/ExportQuick'
import { shuffle } from '../lib/grading'
import { useNow } from '../lib/resume'
import { cardSrsOf, rateCard } from '../lib/review'
import { rewardEvent } from '../lib/rewards'
import { examAtOf, preview, type Rating, RATINGS } from '../lib/srs'
import { useCourse } from './CourseLayout'
import './review.css'

interface Card {
  term: string
  definition: string
  where: string
  lessonId: string
}

const RATE_LABEL: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }

export function Flashcards() {
  const { course, units, lessons } = useCourse()
  const [unitId, setUnitId] = useState('')
  const [seed, setSeed] = useState(0)
  // Keyed on the terms themselves: rating a card saves it on its lesson, which must not reshuffle the deck.
  const termsKey = lessons
    .filter((l) => !unitId || l.unitId === unitId)
    .map((l) => `${l.id}\u0001${l.title}\u0001${l.keyTerms.map((t) => `${t.term}\u0002${t.definition}`).join('\u0003')}`)
    .join('\u0004')
  const all = useMemo<Card[]>(
    () =>
      lessons
        .filter((l) => !unitId || l.unitId === unitId)
        .flatMap((l) => l.keyTerms.map((t) => ({ ...t, where: l.title, lessonId: l.id }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [termsKey],
  )
  // seed forces a reshuffle when the deck restarts
  const deck = useMemo(() => (seed >= 0 ? shuffle(all) : all), [all, seed])
  const [queue, setQueue] = useState<number[] | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [known, setKnown] = useState(0)
  const now = useNow()

  const q = queue ?? deck.map((_, i) => i)
  const card = deck[q[0]]
  useAskFront(card ? cardSubject(course.id, card, flipped) : null)
  const cardLesson = card ? lessons.find((l) => l.id === card.lessonId) : undefined
  // When each rating would bring this card back (spaced review, lib/srs.ts).
  const gaps = cardLesson ? preview(cardSrsOf(cardLesson, card.term), now, examAtOf(course)) : null

  /** Again puts it back in this deck (and in 10 minutes' review); the others count it known and schedule it. */
  const rate = (r: Rating) => {
    if (!card) return
    void rateCard(card.lessonId, card.term, r)
    setFlipped(false)
    if (r === 'again') {
      setQueue([...q.slice(1), q[0]])
      return
    }
    setQueue(q.slice(1))
    setKnown(known + 1)
    rewardEvent('answer', { right: true, source: 'card' })
    if (q.length === 1) rewardEvent('deck', { n: deck.length })
  }

  const restart = () => {
    setSeed(seed + 1)
    setQueue(null)
    setKnown(0)
    setFlipped(false)
  }

  if (!all.length && !unitId)
    return (
<div className="empty card stack">
        <p>Flashcards come from the key terms in your lessons. Write a lesson or two first.</p>
        <Link className="btn" to={`/c/${course.id}`}>
          Go to your lessons <span aria-hidden>›</span>
        </Link>
      </div>
    )

  return (
    <div className="stack center">
      <div className="row wrap deck-bar">
        <select
          value={unitId}
          onChange={(e) => {
            setUnitId(e.target.value)
            setQueue(null)
            setKnown(0)
            setFlipped(false)
          }}
          aria-label="Unit"
        >
          <option value="">All units</option>
          {units.map((u, i) => (
            <option key={u.id} value={u.id}>
              {i + 1}. {u.title}
            </option>
          ))}
        </select>
        <span className="muted">
          {known} known · {q.length} left
        </span>
        <button className="ghost" onClick={restart}>
          Shuffle & restart
        </button>
        <QuickAnki data={{ course, units, lessons, questions: [] }} />
      </div>

      {card ? (
        <>
          <button className={`flash ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(!flipped)}>
            {flipped ? (
              <div>
                <Markdown>{card.definition}</Markdown>
                <div className="muted small">{card.where}</div>
              </div>
            ) : (
              <div className="term">{card.term}</div>
            )}
          </button>
          <p className="muted small">Click the card to flip it.</p>
          <div className="row center-x fc-rate">
            {RATINGS.map((r) => (
              <button key={r} className={r === 'good' ? '' : 'secondary'} onClick={() => rate(r)} title={gaps ? `Back in ${gaps[r]}` : undefined}>
                {RATE_LABEL[r]}
                {gaps && <small className="fc-gap">{gaps[r]}</small>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="card">
          <p>{all.length ? 'Deck cleared. Lovely work.' : 'No key terms in this unit yet.'}</p>
          {all.length > 0 && <button onClick={restart}>Go again</button>}
        </div>
      )}
    </div>
  )
}
