import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Markdown } from '../components/Markdown'
import { shuffle } from '../lib/grading'
import { rewardEvent } from '../lib/rewards'
import { useCourse } from './CourseLayout'

interface Card {
  term: string
  definition: string
  where: string
}

export function Flashcards() {
  const { course, units, lessons } = useCourse()
  const [unitId, setUnitId] = useState('')
  const [seed, setSeed] = useState(0)
  const all = useMemo<Card[]>(
    () =>
      lessons
        .filter((l) => !unitId || l.unitId === unitId)
        .flatMap((l) => l.keyTerms.map((t) => ({ ...t, where: l.title }))),
    [lessons, unitId],
  )
  // seed forces a reshuffle when the deck restarts
  const deck = useMemo(() => (seed >= 0 ? shuffle(all) : all), [all, seed])
  const [queue, setQueue] = useState<number[] | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [known, setKnown] = useState(0)

  const q = queue ?? deck.map((_, i) => i)
  const card = deck[q[0]]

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
      <div className="row wrap">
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
          <div className="row">
            <button
              className="secondary"
              onClick={() => {
                setQueue([...q.slice(1), q[0]])
                setFlipped(false)
              }}
            >
              Again
            </button>
            <button
              onClick={() => {
                setQueue(q.slice(1))
                setKnown(known + 1)
                setFlipped(false)
                rewardEvent('answer', { right: true, source: 'card' })
                if (q.length === 1) rewardEvent('deck', { n: deck.length })
              }}
            >
              Got it
            </button>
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
