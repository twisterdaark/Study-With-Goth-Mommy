import { useLiveQuery } from 'dexie-react-hooks'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import moon from '../assets/art/moon.svg'
import { ConfirmButton } from '../components/Confirm'
import { JobStatus } from '../components/Job'
import { HER_PATH, HeartGauge } from '../components/Rewards'
import { DueToday } from '../components/DueReviews'
import { ScenePicker } from '../components/ScenePicker'
import { inClaude } from '../lib/claude'
import { type Attempt, type Course, db, deleteCourse, type Lesson } from '../lib/db'
import { type HomeData, nextInCourse, recommend, type Recommendation, upNext } from '../lib/home'
import { useLine } from '../lib/lines'
import { useMedia } from '../lib/motion'
import { lessonProgress, tally } from '../lib/progress'
import { attemptStatus, latestUnfinished, useNow } from '../lib/resume'
import { nameOf, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { useSyncStatus } from '../lib/sync'
import { progressIn, useRewards } from '../lib/rewards'
import { setMuted, useCompanion } from '../lib/voice'
import { CardComposer, NewCourseModal, PlusIcon, Sheet } from './HomeCreate'
import { useCreate } from './useCreateCourse'
import { HerStage } from './HomeStage'
import { TodayPlan } from '../components/PlanTasks'
import { FocusHomeLine } from '../components/FocusPill'
import { FOCUS_PATH, TimerIcon } from './Focus'
import './home.css'

/** A narrow pane, a phone or a tall tablet: she sits at the top and the cards stack under her (same as home.css). */
const NARROW = '(max-width: 760px), (max-width: 1100px) and (max-aspect-ratio: 4/5)'

/** How many courses the "Your courses" card lists before "Show all". */
const FIRST_COURSES = 3

// ---------- which cards are open (kept between visits) ----------

type PanelId = 'new' | 'courses' | 'recs'
const PANELS_KEY = 'swgm.home.panels'
const PANEL_DEFAULTS: Record<PanelId, boolean> = { new: true, courses: true, recs: false }

function usePanels() {
  const [open, setOpen] = useState<Record<PanelId, boolean>>(() => {
    try {
      return { ...PANEL_DEFAULTS, ...JSON.parse(localStorage.getItem(PANELS_KEY) ?? '{}') }
    } catch {
      return { ...PANEL_DEFAULTS }
    }
  })
  const set = (id: PanelId, v: boolean) =>
    setOpen((o) => {
      const next = { ...o, [id]: v }
      try {
        localStorage.setItem(PANELS_KEY, JSON.stringify(next))
      } catch {
        // private mode: it just won't be remembered
      }
      return next
    })
  return [open, set] as const
}

export function Home() {
  const narrow = useMedia(NARROW)
  const settings = useSettings()
  const data = useLiveQuery(async (): Promise<HomeData> => {
    const [courses, units, lessons, questions, attempts] = await Promise.all([
      db.courses.orderBy('updatedAt').reverse().toArray(),
      db.units.toArray(),
      db.lessons.toArray(),
      db.questions.toArray(),
      db.attempts.toArray(),
    ])
    return { courses, units, lessons, questions, attempts }
  }, [])
  // The course being built right now: shown as a row that is still filling in, and kept out of the suggestions.
  const [building, setBuilding] = useState('')
  const create = useCreate(setBuilding)
  const [open, setOpen] = usePanels()
  const [modal, setModal] = useState<'new' | 'rooms' | null>(null)
  const [flash, setFlash] = useState<PanelId | null>(null)
  const greet = useLine('homeTitle')

  const settled = useMemo(() => (data ? { ...data, courses: data.courses.filter((c) => c.id !== building) } : null), [data, building])
  const next = useMemo(() => (settled ? upNext(settled) : null), [settled])
  // A quiz or exam you left before the end, when it's newer than the lesson you were in: that's what to carry on with.
  const quiz = useMemo(() => {
    if (!settled) return null
    const r = latestUnfinished(settled.lessons, settled.attempts)
    const course = r?.kind === 'attempt' ? settled.courses.find((c) => c.id === r.attempt.courseId) : undefined
    return r?.kind === 'attempt' && course ? { attempt: r.attempt, course } : null
  }, [settled])
  const recs = useMemo(() => (settled ? recommend(settled) : []), [settled])
  // A call is about the lesson or quiz you're on, else your newest course, else anything.
  const callAbout = quiz?.course ?? next?.course ?? settled?.courses[0] ?? null

  // A job started from the window shows its progress in the "New course" card, so that card opens.
  useEffect(() => {
    if (create.job.busy) setOpen('new', true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [create.job.busy])

  const show = (id: PanelId) => {
    setOpen(id, true)
    setFlash(id)
    window.setTimeout(() => document.getElementById(`hp-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60)
    window.setTimeout(() => setFlash(null), 1300)
  }

  return (
    <div className="page home">
      <HomeTop onCourses={() => show('courses')} onRooms={() => setModal('rooms')} onNew={() => setModal('new')} />
      <HerStage narrow={narrow} course={callAbout} />

      <div className="hcol">
        {settled && <TodayPlan data={settled} />}
        <FocusHomeLine />
        <Panel id="new" label="New course" open={open.new} flash={flash === 'new'} onToggle={() => setOpen('new', !open.new)}>
          <h1 className="hn-ask">What do you want to learn next?</h1>
          <CardComposer c={create} />
          <JobStatus job={create.job} />
          {create.warn.map((w, i) => (
            <p key={i} className="notice error small">
              {w}
            </p>
          ))}
          {!inClaude && !settings.apiKey && (
            <p className="notice small">
              You’re using the website copy, which needs an Anthropic API key in <Link to="/settings">Settings</Link>. Open the
              app inside Claude to use your own Claude plan instead.
            </p>
          )}
          <button type="button" className="hn-ways" onClick={() => setModal('new')} data-sfx="soft">
            <span aria-hidden>✦</span> Ideas and more ways to start
          </button>
          {!!settled?.courses.length && (
            <Link className="hn-ways hn-solve" to="/solve" data-sfx="page">
              <span aria-hidden>✎</span> Stuck on a homework problem? Snap it and I’ll solve it
            </Link>
          )}
          {quiz ? <UpNextQuiz attempt={quiz.attempt} course={quiz.course} /> : next && <UpNext next={next} lessons={settled!.lessons} />}
          {settled && <DueToday data={settled} />}
        </Panel>

        <Panel id="courses" label="Your courses" open={open.courses} flash={flash === 'courses'} onToggle={() => setOpen('courses', !open.courses)}>
          {data && <CourseList data={data} building={building} />}
        </Panel>

        <Panel id="recs" label="Recommended for you" open={open.recs} flash={flash === 'recs'} onToggle={() => setOpen('recs', !open.recs)}>
          {recs.length ? (
            <div className="hr-list">
              {recs.map((r) => (
                <RecRow key={r.id} r={r} />
              ))}
            </div>
          ) : (
            <p className="hm-empty">Once we’ve started a course, I’ll suggest what to do next: practice, flashcards, a mock exam.</p>
          )}
        </Panel>
      </div>

      {modal === 'new' && <NewCourseModal c={create} lead={`${greet} Give me a topic, a class or an exam, or hand me your notes and slides.`} onClose={() => setModal(null)} />}
      {modal === 'rooms' && <Rooms onClose={() => setModal(null)} />}
    </div>
  )
}

// ---------- the round buttons at the top ----------

function HomeTop({ onCourses, onRooms, onNew }: { onCourses: () => void; onRooms: () => void; onNew: () => void }) {
  const s = useSettings()
  const c = useCompanion()
  const sync = useSyncStatus()
  const r = useRewards()
  const pr = progressIn(r.hearts)
  const me = nameOf(s)
  const syncLabel = { connecting: 'Opening your library…', saving: 'Saving…', saved: 'Saved to your Claude account', error: 'Not saved yet, retrying', off: '' }[sync]
  return (
    <div className="ht">
      <Link to="/" className="ht-brand" aria-label="Study with Baddies" title={syncLabel || 'Study with Baddies'}>
        <img src={moon} alt="" />
        <span className="ht-name">Study with Baddies</span>
        {sync !== 'off' && <span className={`ht-sync ${sync}`} aria-label={syncLabel} />}
      </Link>
      <nav className="ht-icons" aria-label="Home">
        <Link className="ht-btn ht-her" to={HER_PATH} title={`You & ${me}: level ${pr.level.n}, ${r.hearts} ♥`} aria-label={`You & ${me}`} data-sfx="soft">
          <HeartGauge frac={pr.frac} label={pr.level.n} size={28} />
          <span className="ht-her-label">You &amp; {me}</span>
          {r.penance && <span className="ht-dot" title="She’s waiting on a penance" />}
        </Link>
        <button type="button" className="ht-btn" onClick={onCourses} title="Your courses" aria-label="Your courses" data-sfx="soft">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
            <path d="M5 4.5v15M9 4.5v15M13.2 5.2l3.9 14.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M3.5 19.5h17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <Link className="ht-btn" to={FOCUS_PATH} title="Focus session" aria-label="Focus session" data-sfx="soft">
          <TimerIcon />
        </Link>
        <button type="button" className="ht-btn" onClick={onRooms} title="Where shall we study?" aria-label="Change the room" data-sfx="soft">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
            <path d="M5 20V10a7 7 0 0 1 14 0v10z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
            <path d="M12 3v17M5 13h14" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
        {c.voiceAvailable && (
          <button
            type="button"
            className={`ht-btn ${s.muted ? 'off' : ''}`}
            data-sfx-off
            onClick={() => {
              sfx.toggle(s.muted)
              setMuted(!s.muted)
            }}
            title={s.muted ? `Unmute ${me}` : `Mute ${me}`}
            aria-label={s.muted ? `Unmute ${me}` : `Mute ${me}`}
            aria-pressed={s.muted}
          >
            <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
              <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
              {s.muted ? (
                <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              ) : (
                <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              )}
            </svg>
          </button>
        )}
        <Link className="ht-btn" to="/settings" title="Settings" aria-label="Settings" data-sfx="soft">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
            <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <path
              d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
          {!inClaude && !s.apiKey && <span className="ht-dot" title="API key needed" />}
        </Link>
        <button type="button" className="ht-btn ht-new" onClick={onNew} title="New course" aria-label="New course" data-sfx="soft">
          <PlusIcon size={20} />
        </button>
      </nav>
    </div>
  )
}

// ---------- a floating card with a label and a chevron that folds it away ----------

function Panel({ id, label, open, flash, onToggle, children }: { id: PanelId; label: string; open: boolean; flash: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section id={`hp-${id}`} className={`hpanel hpanel-${id} ${open ? 'open' : ''} ${flash ? 'flash' : ''}`}>
      <button type="button" className="hpanel-head" aria-expanded={open} aria-controls={`hpb-${id}`} onClick={onToggle} data-sfx="soft">
        <span className="hpanel-label">{label}</span>
        <svg className="hpanel-chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden>
          <path d="M6.5 14.5 12 9l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="hpanel-body" id={`hpb-${id}`} inert={!open}>
        <div className="hpanel-in">{children}</div>
      </div>
    </section>
  )
}

// ---------- up next ----------

function UpNext({ next, lessons }: { next: NonNullable<ReturnType<typeof upNext>>; lessons: Lesson[] }) {
  // The lesson as stored now (upNext may have been worked out from an older copy).
  const lesson = lessons.find((l) => l.id === next.lesson.id) ?? next.lesson
  const p = lessonProgress(lesson)
  const going = next.started || p.state === 'wip'
  const to = `/c/${next.course.id}/lesson/${lesson.id}`
  return (
    <div className="hn" aria-label="Up next">
      <span className="hn-mark" aria-hidden>
        {going ? '❧' : '✦'}
      </span>
      <div className="hn-text">
        <p className="hn-line">
          <span className="hn-k">Up next</span>{' '}
          <Link className="hn-title" to={to}>
            {lesson.title}
          </Link>
        </p>
        <p className="hn-sub">
          {going && p.state === 'wip' && <span className="hn-part">{p.label}</span>}
          <span className="clamp1">
            {next.unit.title} · {next.course.name}
          </span>
        </p>
      </div>
      <Link className="hn-go" to={to} data-sfx="page">
        {going ? 'Continue' : 'Start'} <span aria-hidden>→</span>
      </Link>
    </div>
  )
}

/** "Continue" for a practice set or exam you left before the end. */
function UpNextQuiz({ attempt: a, course }: { attempt: Attempt; course: Course }) {
  const st = attemptStatus(a, useNow())
  const to = `/c/${course.id}/attempt/${a.id}`
  return (
    <div className="hn hn-quiz" aria-label="Continue">
      <span className="hn-mark" aria-hidden>
        ✎
      </span>
      <div className="hn-text">
        <p className="hn-line">
          <span className="hn-k">Continue</span>{' '}
          <Link className="hn-title" to={to}>
            {a.title}
          </Link>
        </p>
        <p className="hn-sub">
          <span className="hn-part">
            {st.answered} of {st.total} answered
          </span>
          <span className="clamp1">
            {a.mode === 'exam' ? 'Exam' : 'Quiz'} · {st.when} · {course.name}
          </span>
        </p>
      </div>
      <Link className="hn-go" to={to} data-sfx="page">
        {st.expired ? 'Hand it in' : 'Resume'} <span aria-hidden>→</span>
      </Link>
    </div>
  )
}

// ---------- your courses ----------

function CourseList({ data, building }: { data: HomeData; building: string }) {
  const emptyLine = useLine('homeEmpty')
  const [all, setAll] = useState(false)
  const byCourse = useMemo(() => {
    const m = new Map<string, Lesson[]>()
    for (const l of data.lessons) m.set(l.courseId, [...(m.get(l.courseId) ?? []), l])
    return m
  }, [data])
  const unitCount = useMemo(() => {
    const m = new Map<string, number>()
    for (const u of data.units) m.set(u.courseId, (m.get(u.courseId) ?? 0) + 1)
    return m
  }, [data])
  const shown = all ? data.courses : data.courses.slice(0, FIRST_COURSES)

  if (!data.courses.length) return <p className="hm-empty">{emptyLine}</p>
  return (
    <>
      <ul className="hm-list">
        {shown.map((c, i) => (
          <CourseRow key={c.id} c={c} i={i} data={data} lessons={byCourse.get(c.id) ?? []} units={unitCount.get(c.id) ?? 0} busy={c.id === building} />
        ))}
      </ul>
      {data.courses.length > FIRST_COURSES && (
        <button type="button" className="hm-all" onClick={() => setAll(!all)} aria-expanded={all} data-sfx="soft">
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
            <path d="M3.5 6.5c2.8-1.2 5.6-1.2 8.5.5v12c-2.9-1.7-5.7-1.7-8.5-.5zM20.5 6.5c-2.8-1.2-5.6-1.2-8.5.5v12c2.9-1.7 5.7-1.7 8.5-.5z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
          {all ? 'Show fewer' : `Show all ${data.courses.length}`}
        </button>
      )}
    </>
  )
}

function CourseRow({ c, i, data, lessons, units, busy }: { c: Course; i: number; data: HomeData; lessons: Lesson[]; units: number; busy: boolean }) {
  const [menu, setMenu] = useState(false)
  const t = tally(lessons)
  const frac = t.total ? lessons.reduce((s, l) => s + lessonProgress(l).frac, 0) / t.total : 0
  const next = busy ? null : nextInCourse(data, c)
  const sub = busy
    ? 'Building the units and lessons…'
    : next
      ? `${next.lesson.title} · ${next.unit.title}`
      : units === 0
        ? 'No lessons yet: open it to finish setting it up'
        : 'Every lesson done'
  return (
    <li className={`hm-row ${busy ? 'building' : ''} ${menu ? 'menu-open' : ''}`} style={{ animationDelay: `${0.04 * i}s` }} aria-busy={busy}>
      {!busy && <Link className="hm-cover" to={`/c/${c.id}`} aria-label={`Open ${c.name}`} data-sfx="page" />}
      <span className="hm-icon" aria-hidden>
        {busy ? '✧' : t.total && t.done === t.total ? '✓' : '❧'}
      </span>
      <div className="hm-text">
        <span className="hm-name clamp1">{c.name}</span>
        <span className="hm-sub clamp1">{sub}</span>
        <span className="hm-meta">
          {busy ? (
            'Writing the outline'
          ) : (
            <>
              {t.done} of {t.total} lesson{t.total === 1 ? '' : 's'} done
              {t.wip > 0 && <span className="hm-wip"> · {t.wip} in progress</span>}
            </>
          )}
        </span>
        <span className={`hm-bar ${busy ? 'wait' : ''}`} aria-hidden>
          <span style={{ width: busy ? '35%' : `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%` }} />
        </span>
      </div>
      {!busy && (
        <RowMenu open={menu} setOpen={setMenu} name={c.name}>
          <Link className="hm-menu-item" to={`/c/${c.id}/materials`} data-sfx="page">
            Materials
          </Link>
          <Link className="hm-menu-item" to={`/c/${c.id}/progress`} data-sfx="page">
            Progress
          </Link>
          <ConfirmButton className="hm-menu-item danger cc-del-btn" ask={`Delete “${c.name}”?`} yes="Delete" onConfirm={() => deleteCourse(c.id)}>
            Delete course
          </ConfirmButton>
        </RowMenu>
      )}
    </li>
  )
}

/** The ⋯ on a course row: its actions slide over the row. Closes on a click elsewhere or Escape. */
function RowMenu({ open, setOpen, name, children }: { open: boolean; setOpen: (v: boolean) => void; name: string; children: ReactNode }) {
  const btn = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!box.current?.contains(t) && !btn.current?.contains(t)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      btn.current?.focus()
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open, setOpen])
  return (
    <>
      {open && (
        <div className="hm-menu" role="group" aria-label={`${name}: more`} ref={box}>
          {children}
        </div>
      )}
      <button
        ref={btn}
        type="button"
        className="hm-more"
        aria-expanded={open}
        aria-label={open ? 'Close' : `More for ${name}`}
        title={open ? 'Close' : 'More'}
        onClick={() => setOpen(!open)}
      >
        {open ? (
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
            <path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <circle cx="6" cy="12" r="1.6" fill="currentColor" />
            <circle cx="12" cy="12" r="1.6" fill="currentColor" />
            <circle cx="18" cy="12" r="1.6" fill="currentColor" />
          </svg>
        )}
      </button>
    </>
  )
}

// ---------- recommended ----------

const REC_GLYPH: Record<Recommendation['kind'], string> = {
  practise: '✎',
  continue: '❧',
  cards: '❖',
  exam: '⌛',
  bank: '✚',
  setup: '✦',
}

function RecRow({ r }: { r: Recommendation }) {
  return (
    <Link to={r.to} className={`rec rec-${r.kind}`} data-sfx="page">
      <span className="rec-glyph" aria-hidden>
        {REC_GLYPH[r.kind]}
      </span>
      <span className="rec-text">
        <span className="rec-tag">{r.tag}</span>
        <strong className="rec-title">{r.title}</strong>
        <span className="rec-why">{r.why}</span>
      </span>
      <span className="rec-go" aria-hidden>
        ›
      </span>
    </Link>
  )
}

// ---------- the room picker ----------

function Rooms({ onClose }: { onClose: () => void }) {
  const s = useSettings()
  return (
    <Sheet label="Where shall we study?" onClose={onClose} className="rooms">
      <div className="rooms-in">
        <h2 className="nm-title">Where shall we study?</h2>
        <p className="nm-lead">Pick a room. It fills the background, and {nameOf(s)} sits in it with you.</p>
        <ScenePicker />
      </div>
    </Sheet>
  )
}
