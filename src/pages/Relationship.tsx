// "You & her": everything about the two of you on one page. Your level and the hearts to the next one, what every
// level unlocks (got / next / locked, the unlocked things usable right here), your streaks, the hearts you earned
// lately and why, and any penance she's waiting on. Her heart meter, the top bar and the home page all open it.
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AffectionHead, HeartLog, HowToWin, PenanceCard, RwIcon, StreakStats, UnlockLevels } from '../components/Rewards'
import { db } from '../lib/db'
import { useLastUnfinished } from '../lib/resume'
import { LEVELS, progressIn, useRewards } from '../lib/rewards'
import { nameOf, useSettings } from '../lib/settings'
import './relationship.css'

const JUMPS = [
  ['her-level', 'Level'],
  ['her-penance', 'Penance'],
  ['her-streaks', 'Streaks'],
  ['her-hearts', 'Hearts'],
  ['her-unlocks', 'Unlocks'],
] as const

export function Relationship() {
  const r = useRewards()
  const s = useSettings()
  const nav = useNavigate()
  const loc = useLocation()
  const me = nameOf(s)
  const plain = s.persona === 'plain'
  const pr = progressIn(r.hearts)
  const last = useLastUnfinished()
  // Key terms from your lessons, in case she swaps your penance for writing one out.
  const terms = useLiveQuery(async () => (await db.lessons.toArray()).flatMap((l) => l.keyTerms).slice(0, 24), [])
  const back = () => (loc.key !== 'default' ? nav(-1) : nav('/'))
  const jump = (id: string) => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
  }
  const study = last
    ? last.kind === 'lesson'
      ? { to: `/c/${last.course.id}/lesson/${last.lesson.id}`, label: `Continue “${last.lesson.title}”` }
      : { to: `/c/${last.course.id}/attempt/${last.attempt.id}`, label: `Finish “${last.attempt.title}”` }
    : { to: '/', label: 'Pick a course and study' }
  const got = pr.level.n

  return (
    <div className="page her">
      <div className="her-bar">
        <button className="secondary small" onClick={back} data-sfx="page">
          <span aria-hidden>‹</span> Back
        </button>
        <Link className="btn small her-earn" to={study.to} data-sfx="page">
          Earn hearts <span aria-hidden>›</span>
        </Link>
      </div>

      <header className="her-head">
        <p className="eyebrow">{plain ? 'Your progress' : 'Your relationship'}</p>
        <h1>You &amp; {me}</h1>
      </header>

      <nav className="her-jump" aria-label="On this page">
        {JUMPS.filter(([id]) => id !== 'her-penance' || r.penance).map(([id, label]) => (
          <button key={id} type="button" className={`her-chip ${id === 'her-penance' ? 'pout' : ''}`} onClick={() => jump(id)} data-sfx="soft">
            {label}
          </button>
        ))}
      </nav>

      <section id="her-level" className="card rw-panel her-sec">
        <AffectionHead title={plain ? 'Your level' : `Where you stand with ${me}`} />
        <div className="her-glance">
          <span className="rw-chip">
            <RwIcon name="heart" size={13} />
            {got - 1} of {LEVELS.length - 1} levels unlocked
          </span>
          {r.streak >= 2 && (
            <span className="rw-chip flame">
              <RwIcon name="flame" size={13} />
              {r.streak} right in a row
            </span>
          )}
          {r.days >= 2 && (
            <span className="rw-chip">
              <RwIcon name="calendar" size={13} />
              {r.days} days in a row
            </span>
          )}
          {r.penance && (
            <button type="button" className="rw-chip pout her-chip-btn" onClick={() => jump('her-penance')}>
              <RwIcon name="pout" size={13} />
              {plain ? 'Review task waiting' : 'Penance waiting'}
            </button>
          )}
        </div>
      </section>

      {r.penance && (
        <section id="her-penance" className="her-sec">
          <PenanceCard terms={terms} />
        </section>
      )}

      <section id="her-streaks" className="card her-sec">
        <h2>Streaks</h2>
        <p className="muted small her-lead">Bonus hearts at 3, 5 and 10 right in a row, and more each day you come back.</p>
        <StreakStats />
      </section>

      <section id="her-hearts" className="card her-sec">
        <h2>Recent hearts</h2>
        <HeartLog
          limit={12}
          empty={<p className="muted small">Nothing yet. Answer a question, finish a lesson or a quiz, and it shows up here with what it was for.</p>}
        />
        <HowToWin />
      </section>

      <section id="her-unlocks" className="card rw-unlocks her-sec">
        <h2>What each level unlocks</h2>
        <p className="muted small">
          {plain
            ? 'Earn levels to unlock new looks. Anything you have, you can switch on or off here.'
            : `All cosmetic: names she calls you, greetings, board looks, stamps and things she wears. Anything you have, you can put on or take off here.`}
        </p>
        <UnlockLevels />
      </section>

      <div className="her-foot">
        <Link className="btn" to={study.to} data-sfx="page">
          {study.label} <span aria-hidden>›</span>
        </Link>
      </div>
    </div>
  )
}
