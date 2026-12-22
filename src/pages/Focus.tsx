// Focus sessions (/focus): Pomodoro with her. Pick a rhythm and what you're working on, then a big ring counts the
// round down while she sits with you quietly; on a break she says one line and may ask you one quick recall. The
// session keeps running on other pages (a small ring pill leads back) and survives a reload.
import { useLiveQuery } from 'dexie-react-hooks'
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { SpeechBubble } from '../components/Companion'
import { MommyRig } from '../components/MommyRig'
import { Toggle } from '../components/Toggle'
import { hasFull } from '../lib/art'
import { db, type KeyTerm } from '../lib/db'
import {
  clock,
  elapsed,
  type FocusSession,
  type FocusTask,
  focusStreak,
  isBreak,
  LIMITS,
  minutesOn,
  minutesText,
  phaseFrac,
  remaining,
  RHYTHMS,
  type RhythmId,
  roundInSet,
} from '../lib/focus'
import {
  clearSummary,
  pauseFocus,
  resumeFocus,
  rhythmOf,
  saveFocusPrefs,
  skipPhase,
  startFocus,
  startNextRound,
  stopFocus,
  useFocus,
} from '../lib/focusStore'
import { useLook } from '../lib/looks'
import { useMedia } from '../lib/motion'
import { NOISES } from '../lib/noise'
import { tickTask, usePlan, usePlanData } from '../lib/planStore'
import { nameOf, saveSettings, useSettings } from '../lib/settings'
import './focus.css'

export const FOCUS_PATH = '/focus'
const WIDE = '(min-width: 900px)'

/** Re-renders every `ms` while `on` (the ring's clock). */
function useTick(on: boolean, ms = 250) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [on, ms])
  return on ? now : Date.now()
}

const PHASE_NAME: Record<FocusSession['phase'], string> = { focus: 'Focus', short: 'Short break', long: 'Long break', ready: 'Ready' }

export function FocusPage() {
  const f = useFocus()
  return (
    <div className={`page focus-page ${f.session ? 'running' : ''}`}>
      {f.session ? <SessionView s={f.session} /> : <SetupView />}
    </div>
  )
}

// ---------- her, sitting with you ----------

function Her({ s }: { s: FocusSession | null }) {
  const wide = useMedia(WIDE)
  const set = useSettings()
  const full = hasFull(useLook().art) && wide
  // While you work she keeps a quiet, focused face (no chatting); on a break she's herself again.
  const quiet = s?.phase === 'focus' && s.pausedAt == null
  return (
    <aside className={`fc-her ${full ? 'full' : 'bust'} ${quiet ? 'quiet' : ''}`} aria-label={nameOf(set)}>
      <div className="fc-her-fig">
        <MommyRig
          key={full ? 'f' : 'b'}
          rig={full ? 'full' : 'bust'}
          view={full ? { x: 150, y: 0, w: 724, h: 980 } : { x: 120, y: 60, w: 784, h: 900 }}
          className="fc-rig"
          mood={quiet ? 'thinking' : undefined}
          label={`${nameOf(set)} (tap her)`}
        />
      </div>
      <div className="fc-her-say">
        <SpeechBubble className={full ? 'tail-up' : 'fc-tail-left'} max={220} />
      </div>
    </aside>
  )
}

// ---------- before you start ----------

function SetupView() {
  const f = useFocus()
  const set = useSettings()
  const p = f.prefs
  const r = rhythmOf(p)
  const tasks = useTodayTasks()
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<FocusTask | null>(null)
  const task: FocusTask | null = picked ?? (text.trim() ? { title: text.trim() } : null)
  const wide = useMedia(WIDE)

  return (
    <div className="fc-setup">
      {wide && <Her s={null} />}
      <div className="fc-setup-main stack">
        <div>
          <p className="eyebrow">Focus session</p>
          <h1 className="fc-h1">Study with {nameOf(set)}</h1>
          <p className="muted fc-lead">Work in rounds with short breaks. She keeps the time and stays quiet while you focus.</p>
        </div>
        <StatsStrip />
        {f.summary && <Summary />}

        <section className="card stack fc-card">
          <h2 className="fc-h2">Rhythm</h2>
          <div className="fc-rhythms" role="radiogroup" aria-label="Rhythm">
            {[...RHYTHMS, { id: 'custom' as RhythmId, label: 'Custom', note: 'Your own minutes.' }].map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={p.rhythm === x.id}
                className={`fc-rhythm ${p.rhythm === x.id ? 'on' : ''}`}
                onClick={() => saveFocusPrefs({ rhythm: x.id })}
                data-sfx="soft"
              >
                <strong>{x.label}</strong>
                <small>{x.note}</small>
              </button>
            ))}
          </div>
          {p.rhythm === 'custom' && (
            <div className="fc-custom">
              <MinInput label="Focus" value={p.custom.focus} lim={LIMITS.focus} onChange={(v) => saveFocusPrefs({ custom: { ...p.custom, focus: v } })} />
              <MinInput label="Break" value={p.custom.short} lim={LIMITS.short} onChange={(v) => saveFocusPrefs({ custom: { ...p.custom, short: v } })} />
              <MinInput label="Long break" value={p.custom.long} lim={LIMITS.long} onChange={(v) => saveFocusPrefs({ custom: { ...p.custom, long: v } })} />
            </div>
          )}
          <p className="muted small fc-note">
            {r.focus} min focus, {r.short} min break, and a {r.long} min long break after every {r.every} rounds.
          </p>
          <Toggle checked={p.auto} onChange={(on) => saveFocusPrefs({ auto: on })} label="Start the next round on its own" note="Off: she waits for you after each break." />
        </section>

        <section className="card stack fc-card">
          <h2 className="fc-h2">What are you working on?</h2>
          {tasks.length > 0 && (
            <>
              <p className="muted small fc-note">From today’s plan:</p>
              <div className="fc-tasks" role="radiogroup" aria-label="Today’s plan">
                {tasks.map((t) => {
                  const on = picked?.taskId === t.taskId
                  return (
                    <button
                      key={t.taskId}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`fc-task ${on ? 'on' : ''}`}
                      onClick={() => {
                        setPicked(on ? null : t)
                        if (!on) setText('')
                      }}
                      data-sfx="soft"
                    >
                      <span className="fc-task-tick" aria-hidden>
                        {on ? '✓' : ''}
                      </span>
                      <span className="fc-task-text">
                        <span className="clamp1">{t.title}</span>
                        <small className="clamp1">{t.sub}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
            </>
          )}
          <input
            className="fc-what"
            value={text}
            maxLength={120}
            onChange={(e) => {
              setText(e.target.value)
              if (e.target.value) setPicked(null)
            }}
            placeholder={tasks.length ? 'Or type something else (optional)' : 'e.g. Chapter 3 notes (optional)'}
            aria-label="What you’re working on"
          />
        </section>

        <section className="card stack fc-card">
          <h2 className="fc-h2">Study sound</h2>
          <p className="muted small fc-note">Plays while you focus and turns down on breaks.</p>
          <div className="fc-noises" role="radiogroup" aria-label="Study sound">
            {NOISES.map((n) => (
              <button
                key={n.id}
                type="button"
                role="radio"
                aria-checked={set.noise === n.id}
                className={`fc-noise ${set.noise === n.id ? 'on' : ''}`}
                onClick={() => saveSettings({ noise: n.id })}
                data-sfx="soft"
              >
                <span aria-hidden>{n.icon}</span> {n.label}
              </button>
            ))}
          </div>
        </section>

        <button type="button" className="fc-go" onClick={() => startFocus(task)} data-sfx="success">
          Start focusing <span aria-hidden>→</span>
        </button>
      </div>
    </div>
  )
}

function MinInput({ label, value, lim, onChange }: { label: string; value: number; lim: readonly [number, number]; onChange: (v: number) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  const commit = () => {
    const n = Math.min(lim[1], Math.max(lim[0], Math.round(Number(v) || lim[0])))
    setV(String(n))
    onChange(n)
  }
  return (
    <label className="fc-min">
      <span>{label}</span>
      <span className="fc-min-in">
        <input type="number" inputMode="numeric" min={lim[0]} max={lim[1]} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        <small>min</small>
      </span>
    </label>
  )
}

/** Today's plan tasks still to do (empty without a plan). */
function useTodayTasks(): (FocusTask & { taskId: string; sub: string })[] {
  const data = usePlanData()
  const plan = usePlan(data)
  return useMemo(() => {
    const today = plan?.days[0]
    if (!today) return []
    return today.tasks
      .filter((t) => !t.done)
      .slice(0, 5)
      .map((t) => ({ title: t.title, taskId: t.id, courseId: t.courseId, link: t.link, sub: `${t.sub} · ${t.minutes} min` }))
  }, [plan])
}

// ---------- your numbers ----------

export function useFocusStats() {
  const f = useFocus()
  const now = Date.now()
  return { today: minutesOn(f.stats, now), streak: focusStreak(f.stats, now) }
}

function StatsStrip() {
  const st = useFocusStats()
  return (
    <div className="fc-stats" aria-label="Your focus">
      <span className="fc-stat">
        <strong>{minutesText(st.today)}</strong>
        <small>focused today</small>
      </span>
      <span className="fc-stat">
        <strong>
          <span className="fc-flame" aria-hidden>
            🔥
          </span>
          {st.streak} {st.streak === 1 ? 'day' : 'days'}
        </strong>
        <small>in a row</small>
      </span>
    </div>
  )
}

function Summary() {
  const f = useFocus()
  const s = f.summary!
  return (
    <div className="notice fc-summary" role="status">
      <span>
        Last session: <strong>{minutesText(s.focusMs / 60_000)}</strong> focused
        {s.rounds ? `, ${s.rounds} full round${s.rounds === 1 ? '' : 's'}` : ''}
        {s.task ? ` on “${s.task.title}”` : ''}.
      </span>
      <button type="button" className="ghost small" onClick={clearSummary} aria-label="Hide">
        ✕
      </button>
    </div>
  )
}

// ---------- the running session ----------

function SessionView({ s }: { s: FocusSession }) {
  const live = s.phase !== 'ready' && s.pausedAt == null
  const now = useTick(live)
  const left = remaining(s, now)
  const frac = s.phase === 'ready' ? 0 : phaseFrac(s, now)
  const brk = isBreak(s.phase)
  const set = useSettings()
  const inSet = roundInSet(s.round, s.rhythm)
  const [askStop, setAskStop] = useState(false)

  return (
    <div className={`fc-session ph-${s.phase} ${s.pausedAt != null ? 'paused' : ''}`}>
      <Her s={s} />
      <div className="fc-main">
        <div className="fc-top">
          <p className="eyebrow">
            {PHASE_NAME[s.phase]}
            {s.pausedAt != null ? ' · paused' : ''}
          </p>
          <div className="fc-dots" aria-label={`Round ${inSet} of ${s.rhythm.every} before a long break`}>
            {Array.from({ length: s.rhythm.every }, (_, i) => (
              <i key={i} className={i < inSet - (s.phase === 'focus' || s.phase === 'ready' ? 1 : 0) ? 'done' : i === inSet - 1 ? 'now' : ''} />
            ))}
          </div>
        </div>
        {s.task && (
          <div className="fc-working">
            <span className="fc-working-k">Working on</span>
            <span className="fc-working-t clamp1">{s.task.title}</span>
            {s.task.link && (
              <Link className="btn secondary small" to={s.task.link} data-sfx="page">
                Open <span aria-hidden>›</span>
              </Link>
            )}
          </div>
        )}

        <Ring frac={frac} phase={s.phase} paused={s.pausedAt != null}>
          {s.phase === 'ready' ? (
            <>
              <span className="fc-time small">Round {s.round}</span>
              <span className="fc-sub">ready when you are</span>
            </>
          ) : (
            <>
              <span className="fc-time" aria-live="off">
                {clock(left)}
              </span>
              <span className="fc-sub">
                {brk ? PHASE_NAME[s.phase].toLowerCase() : `round ${s.round}`} · {s.rhythm[s.phase]} min
              </span>
            </>
          )}
        </Ring>

        <div className="fc-controls">
          {s.phase === 'ready' ? (
            <button type="button" className="fc-main-btn" onClick={() => startNextRound()} data-sfx="success">
              Start round {s.round} <span aria-hidden>→</span>
            </button>
          ) : s.pausedAt != null ? (
            <button type="button" className="fc-main-btn" onClick={() => resumeFocus()} data-sfx="soft">
              <PlayIcon /> Resume
            </button>
          ) : (
            <button type="button" className="fc-main-btn secondary" onClick={() => pauseFocus()} data-sfx="soft">
              <PauseIcon /> Pause
            </button>
          )}
          {s.phase !== 'ready' && (
            <button type="button" className="secondary" onClick={() => skipPhase()} data-sfx="soft" title={brk ? 'End the break and start the next round now' : 'End this round now and take your break'}>
              {brk ? 'Skip break' : 'Break now'} <span aria-hidden>»</span>
            </button>
          )}
          {askStop ? (
            <span className="fc-ask">
              <button type="button" className="danger secondary" onClick={() => stopFocus()} data-sfx="soft">
                End session
              </button>
              <button type="button" className="ghost" onClick={() => setAskStop(false)}>
                Keep going
              </button>
            </span>
          ) : (
            <button type="button" className="ghost" onClick={() => setAskStop(true)} data-sfx="soft">
              <StopIcon /> Stop
            </button>
          )}
        </div>

        {brk && <BreakCard s={s} />}
        <SessionStats s={s} now={now} />
        {!brk && s.phase === 'focus' && <p className="muted small fc-hint">{nameOf(set)} stays quiet while you focus. You can open your task or another page; the timer keeps going.</p>}
      </div>
    </div>
  )
}

function SessionStats({ s, now }: { s: FocusSession; now: number }) {
  const st = useFocusStats()
  // Today's total plus the round running now, so it moves while you work.
  const running = s.phase === 'focus' ? elapsed(s, now) / 60_000 : 0
  return (
    <div className="fc-stats compact" aria-label="Your focus">
      <span className="fc-stat">
        <strong>{minutesText(st.today + running)}</strong>
        <small>today</small>
      </span>
      <span className="fc-stat">
        <strong>{s.rounds}</strong>
        <small>{s.rounds === 1 ? 'round' : 'rounds'} this session</small>
      </span>
      <span className="fc-stat">
        <strong>
          <span className="fc-flame" aria-hidden>
            🔥
          </span>
          {st.streak}
        </strong>
        <small>{st.streak === 1 ? 'day' : 'days'} in a row</small>
      </span>
    </div>
  )
}

const R = 92
const C = 2 * Math.PI * R
function Ring({ frac, phase, paused, children }: { frac: number; phase: FocusSession['phase']; paused: boolean; children: ReactNode }) {
  // The ring empties as the phase runs; a bright bead rides its end.
  const left = 1 - frac
  const angle = -90 + left * 360
  return (
    <div className={`fc-ring ph-${phase} ${paused ? 'paused' : ''}`} style={{ '--left': left } as CSSProperties}>
      <svg viewBox="0 0 200 200" aria-hidden>
        <defs>
          <linearGradient id="fc-grad-focus" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f7a7c4" />
            <stop offset="1" stopColor="#c23b63" />
          </linearGradient>
          <linearGradient id="fc-grad-break" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b9f0d2" />
            <stop offset="1" stopColor="#5fb98a" />
          </linearGradient>
          <linearGradient id="fc-grad-long" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe6b0" />
            <stop offset="1" stopColor="#d99a3a" />
          </linearGradient>
        </defs>
        <circle className="fc-ring-track" cx="100" cy="100" r={R} />
        {Array.from({ length: 60 }, (_, i) => (
          <line key={i} className={`fc-tick ${i % 5 ? '' : 'major'}`} x1="100" y1={i % 5 ? 14 : 12} x2="100" y2="17" transform={`rotate(${i * 6} 100 100)`} />
        ))}
        <circle
          className="fc-ring-fill"
          cx="100"
          cy="100"
          r={R}
          stroke={`url(#fc-grad-${phase === 'long' ? 'long' : phase === 'short' ? 'break' : 'focus'})`}
          strokeDasharray={C}
          strokeDashoffset={C * (1 - left)}
          transform="rotate(-90 100 100)"
        />
        {phase !== 'ready' && left > 0.001 && <circle className="fc-bead" cx={100 + R * Math.cos((angle * Math.PI) / 180)} cy={100 + R * Math.sin((angle * Math.PI) / 180)} r="5.5" />}
      </svg>
      <div className="fc-ring-in">{children}</div>
    </div>
  )
}

// ---------- on a break: one quick recall ----------

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function BreakCard({ s }: { s: FocusSession }) {
  const courseId = s.task?.courseId
  const lessons = useLiveQuery(() => (courseId ? db.lessons.where({ courseId }).toArray() : db.lessons.toArray()), [courseId])
  // Only terms from lessons you've opened: it's recall, not a surprise.
  const term: KeyTerm | null = useMemo(() => {
    const seen = (lessons ?? []).filter((l) => l.completedAt || l.openedAt || l.quickDoneAt)
    const terms = seen.flatMap((l) => l.keyTerms ?? []).filter((t) => t.term?.trim() && t.definition?.trim())
    return terms.length ? terms[hash(`${s.id}:${s.round}`) % terms.length] : null
  }, [lessons, s.id, s.round])
  const [shown, setShown] = useState(false)
  useEffect(() => setShown(false), [term?.term])
  const long = s.phase === 'long'
  const t = s.task
  const [ticked, setTicked] = useState(false)
  return (
    <div className="card fc-break stack">
      <p className="fc-break-k">{long ? 'Long break: walk, eat, drink water.' : 'Break: stand up, stretch, look away from the screen.'}</p>
      {t?.taskId && t.courseId && (
        <div className="fc-tick-row">
          {ticked ? (
            <span className="fc-ticked">✓ Ticked off in your plan</span>
          ) : (
            <button
              type="button"
              className="secondary small"
              onClick={() => {
                void tickTask(t.courseId!, t.taskId!, true)
                setTicked(true)
              }}
              data-sfx="success"
            >
              Finished “{t.title}”? Tick it off
            </button>
          )}
        </div>
      )}
      {term && (
        <div className="fc-recall">
          <p className="fc-recall-q">
            <span className="fc-recall-tag">Quick recall</span> What is <strong>{term.term}</strong>?
          </p>
          {shown ? (
            <p className="fc-recall-a">{term.definition}</p>
          ) : (
            <button type="button" className="secondary small self-start" onClick={() => setShown(true)} data-sfx="soft">
              Show the answer
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ---------- icons ----------

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </svg>
  )
}
function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path d="M7.5 5.5h3v13h-3zM13.5 5.5h3v13h-3z" fill="currentColor" />
    </svg>
  )
}
function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </svg>
  )
}
export function TimerIcon({ size = 19 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <circle cx="12" cy="13.5" r="7.3" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 13.5V9.6M9.6 2.8h4.8M12 2.8v3.4M18.2 6.4l1.4-1.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}
