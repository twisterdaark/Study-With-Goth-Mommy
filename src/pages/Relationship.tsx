// "You & her": everything about the two of you on one page. Your level and the hearts to the next one, what every
// level unlocks (got / next / locked, the unlocked things usable right here), your streaks, the hearts you earned
// lately and why, and any penance she's waiting on. Her heart meter, the top bar and the home page all open it.
// Each girl keeps her own hearts: the row at the top compares the girls you've studied with and shows another girl's
// side (?g=<girl>) without changing who tutors you, until you press "Study with her".
import type { CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AffectionHead, HeartGauge, HeartLog, HowToWin, PenanceCard, RwIcon, StreakStats, UnlockLevels } from '../components/Rewards'
import { READY, rigOf } from '../lib/art'
import { db } from '../lib/db'
import { GIRLS, type GirlId, isGirl } from '../lib/girls'
import { lookFor } from '../lib/looks'
import { useLastUnfinished } from '../lib/resume'
import { LEVELS, progressIn, useRewards, useStudiedWith } from '../lib/rewards'
import { nameOf, saveSettings, useSettings } from '../lib/settings'
import './relationship.css'

/** Her face, cut from her own close-up picture (a still: the live one is beside you already). */
function Face({ id }: { id: GirlId }) {
  const s = useSettings()
  const rig = rigOf(lookFor(id, s.persona).art, 'bust')
  // a square around her face: centred between her eyes, sized by how big her face is drawn
  const size = 470 * rig.unit
  const cx = (rig.eyeL.x + rig.eyeR.x) / 2
  const cy = (rig.eyeL.y + rig.eyeR.y) / 2 + 60 * rig.unit
  const x = Math.max(0, Math.min(rig.w - size, cx - size / 2))
  const y = Math.max(0, Math.min(rig.h - size, cy - size / 2))
  const style: CSSProperties = {
    backgroundImage: `url(${rig.src})`,
    backgroundSize: `${(rig.w / size) * 100}% auto`,
    backgroundPosition: `${(x / (rig.w - size)) * 100}% ${(y / (rig.h - size)) * 100}%`,
  }
  return <span className="her-face" style={style} aria-hidden />
}

/** One girl in the row: her face, name, level and hearts. */
function GirlTab({ id, on, tutor, onPick }: { id: GirlId; on: boolean; tutor: boolean; onPick: () => void }) {
  const s = useSettings()
  const r = useRewards(id)
  const pr = progressIn(r.hearts)
  const level = s.persona === 'plain' ? pr.level.plain : pr.level.name
  return (
    <button type="button" role="tab" aria-selected={on} className={`her-girl ${on ? 'on' : ''}`} onClick={onPick} data-sfx="soft" title={`${nameOf(s, id)}, ${GIRLS[id].kind}: ${level}, ${r.hearts} hearts`}>
      <Face id={id} />
      <span className="her-girl-text">
        <strong>{nameOf(s, id)}</strong>
        <span className="her-girl-level">{level}</span>
        <span className="her-girl-hearts">
          <HeartGauge frac={pr.frac} label={pr.level.n} size={18} />
          {r.hearts} ♥{r.penance ? <span className="dot" title="A penance is waiting" /> : null}
          {tutor && <span className="her-girl-tag">Your tutor</span>}
        </span>
      </span>
    </button>
  )
}

const JUMPS = [
  ['her-level', 'Level'],
  ['her-penance', 'Penance'],
  ['her-streaks', 'Streaks'],
  ['her-hearts', 'Hearts'],
  ['her-unlocks', 'Unlocks'],
] as const

export function Relationship() {
  const s = useSettings()
  const [params, setParams] = useSearchParams()
  const asked = params.get('g')
  // whose side you're looking at: your tutor's unless you picked another girl in the row
  const g: GirlId = isGirl(asked) && READY[asked] ? asked : s.girl
  const mine = g === s.girl
  const r = useRewards(g)
  const met = useStudiedWith(s.girl)
  const girls = met.includes(g) ? met : [...met, g]
  const nav = useNavigate()
  const loc = useLocation()
  const me = nameOf(s, g)
  const tutor = nameOf(s)
  const plain = s.persona === 'plain'
  const view = (id: GirlId) => setParams(id === s.girl ? {} : { g: id }, { replace: true })
  const studyWithHer = () => {
    saveSettings({ girl: g })
    setParams({}, { replace: true })
  }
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
        {mine && (
          <Link className="btn small her-earn" to={study.to} data-sfx="page">
            Earn hearts <span aria-hidden>›</span>
          </Link>
        )}
      </div>

      <header className="her-head">
        <p className="eyebrow">{plain ? 'Your progress' : 'Your relationship'}</p>
        <h1>You &amp; {me}</h1>
      </header>

      {girls.length > 1 ? (
        <div className="her-girls" role="tablist" aria-label={plain ? 'Your progress with each tutor' : 'You and each girl'}>
          {girls.map((id) => (
            <GirlTab key={id} id={id} on={id === g} tutor={id === s.girl} onPick={() => view(id)} />
          ))}
        </div>
      ) : (
        <p className="muted small her-each">
          Each tutor keeps her own hearts and level. <Link to="/settings">Pick another</Link> and she starts at level 1, but can use every accessory and board look you’ve unlocked.
        </p>
      )}

      {!mine && (
        <div className="card her-away" role="status">
          <p>
            You’re looking at your progress with <strong>{me}</strong>. You study with <strong>{tutor}</strong> now, so new hearts go to {plain ? 'that tutor' : 'her'}.
          </p>
          <div className="row wrap">
            <button type="button" onClick={studyWithHer} data-sfx="page">
              Study with {me}
            </button>
            <button type="button" className="ghost small" onClick={() => view(s.girl)} data-sfx="soft">
              Back to {tutor}
            </button>
          </div>
        </div>
      )}

      <nav className="her-jump" aria-label="On this page">
        {JUMPS.filter(([id]) => id !== 'her-penance' || r.penance).map(([id, label]) => (
          <button key={id} type="button" className={`her-chip ${id === 'her-penance' ? 'pout' : ''}`} onClick={() => jump(id)} data-sfx="soft">
            {label}
          </button>
        ))}
      </nav>

      <section id="her-level" className="card rw-panel her-sec">
        <AffectionHead girl={g} title={plain ? 'Your level' : `Where you stand with ${me}`} />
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
          <PenanceCard terms={terms} girl={g} />
        </section>
      )}

      <section id="her-streaks" className="card her-sec">
        <h2>Streaks</h2>
        <p className="muted small her-lead">Bonus hearts at 3, 5 and 10 right in a row, and more each day you come back. Your streaks count with every tutor.</p>
        <StreakStats girl={g} />
      </section>

      <section id="her-hearts" className="card her-sec">
        <h2>Recent hearts</h2>
        <HeartLog
          girl={g}
          limit={12}
          empty={<p className="muted small">Nothing yet. Answer a question, finish a lesson or a quiz, and it shows up here with what it was for.</p>}
        />
        <HowToWin girl={g} />
      </section>

      <section id="her-unlocks" className="card rw-unlocks her-sec">
        <h2>What each level unlocks</h2>
        <p className="muted small">
          {plain
            ? 'Earn levels to unlock new looks. Looks work with every tutor once you unlock them, and you can switch them on or off here.'
            : `All cosmetic: names she calls you, greetings, board looks, stamps and things she wears. Accessories and board looks work with every girl once one of them unlocks them.`}
        </p>
        <UnlockLevels girl={g} />
      </section>

      <div className="her-foot">
        {mine ? (
          <Link className="btn" to={study.to} data-sfx="page">
            {study.label} <span aria-hidden>›</span>
          </Link>
        ) : (
          <button type="button" onClick={studyWithHer} data-sfx="page">
            Study with {me} <span aria-hidden>›</span>
          </button>
        )}
      </div>
    </div>
  )
}
