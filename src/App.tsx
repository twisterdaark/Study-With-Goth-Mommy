import { useEffect } from 'react'
import { HashRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import moon from './assets/art/moon.svg'
import { Companion, Dock } from './components/Companion'
import { HER_PATH, HeartGauge, RewardMoments } from './components/Rewards'
import { ResumePill } from './components/ResumePill'
import { Scene } from './components/Scene'
import { inClaude } from './lib/claude'
import { installRipples, useMedia } from './lib/motion'
import { nameOf, useSettings } from './lib/settings'
import { progressIn, useRewards } from './lib/rewards'
import { installUiSounds, syncAmbience, syncMasterVolume } from './lib/sfx'
import { syncNoise } from './lib/noise'
import { startSync, useSyncStatus } from './lib/sync'
import { line } from './lib/lines'
import { say } from './lib/voice'
import { Home } from './pages/Home'
import { SettingsPage } from './pages/Settings'
import { CourseLayout, isLessonPath, isPlayer } from './pages/CourseLayout'
import { UnitSummaryPage } from './pages/UnitSummary'
import { Overview } from './pages/Overview'
import { Materials } from './pages/Materials'
import { Bank } from './pages/Bank'
import { Practice } from './pages/Practice'
import { Exams } from './pages/Exams'
import { Flashcards } from './pages/Flashcards'
import { Formulas } from './pages/Formulas'
import { Export } from './pages/Export'
import { Tutor } from './pages/Tutor'
import { Progress } from './pages/Progress'
import { LessonPage } from './pages/LessonPage'
import { AttemptPage } from './pages/AttemptPage'
import { Relationship } from './pages/Relationship'
import { CoursePlan, PlanPage } from './pages/Plan'
import { PlanMistakes, PlanMock, PlanQuiz } from './pages/PlanGo'
import { LastLookPage } from './pages/LastLook'
import { ReviewPage } from './pages/Review'
import { TeachBack } from './pages/TeachBack'
import { SolvedPage, SolvePage, SolvePick } from './pages/Solve'
import { FOCUS_PATH, FocusPage } from './pages/Focus'
import { FocusPill } from './components/FocusPill'

/** "You & her" in the top bar: her heart (your level on it), one tap to the relationship page. */
function HerNavLink() {
  const s = useSettings()
  const r = useRewards()
  const pr = progressIn(r.hearts)
  return (
    <NavLink to={HER_PATH} className="nav-her" title={`You & ${nameOf(s)}: level ${pr.level.n}, ${r.hearts} hearts`}>
      <HeartGauge frac={pr.frac} label={pr.level.n} size={22} />
      <span className="nav-her-label">
        <span className="nav-her-you">You &amp; </span>
        {nameOf(s)}
      </span>
      {r.penance && <span className="dot" title="She’s waiting on a penance" />}
    </NavLink>
  )
}

function SyncChip() {
  const s = useSyncStatus()
  if (s === 'off') return null
  const label = { connecting: 'Opening your library…', saving: 'Saving…', saved: 'Saved to your Claude account', error: 'Not saved yet, retrying', off: '' }[s]
  return <span className={`sync ${s}`}>{label}</span>
}

// Installed once per page load, outside React so StrictMode doesn't double them.
let installed = false
function installOnce() {
  if (installed) return
  installed = true
  installUiSounds()
  installRipples()
}

/** The study area behind every page; it cross-fades when you pick another. */
function Backdrop({ bright }: { bright: boolean }) {
  const s = useSettings()
  return (
    <div className={`backdrop ${bright ? 'bright' : ''}`} aria-hidden>
      <Scene key={s.scene} id={s.scene} still={!s.animateMommy} />
    </div>
  )
}

function Shell() {
  const settings = useSettings()
  const loc = useLocation()
  const home = loc.pathname === '/'
  // A lesson brings her into the lesson itself (beside the board), so the side column and dock step aside.
  const teaching = isLessonPath(loc.pathname)
  // The board lesson player owns the whole screen: no top bar (its own bar has a back pill).
  const player = isPlayer(loc.pathname, loc.search)
  // The focus page shows her beside the timer itself.
  const solo = home || teaching || loc.pathname === FOCUS_PATH
  const wide = useMedia('(min-width: 1080px)')
  useEffect(installOnce, [])
  useEffect(() => {
    syncAmbience()
  }, [settings.ambience, settings.ambienceVolume, settings.scene])
  useEffect(() => {
    syncNoise()
  }, [settings.noise, settings.noiseVolume])
  useEffect(() => {
    syncMasterVolume()
  }, [settings.masterVolume])
  // Course pages animate their own tabs, so the page fade is keyed on the top level of the path only.
  const section = loc.pathname.split('/').slice(0, 3).join('/')
  return (
    <div className={`app ${home ? 'is-home' : ''} ${teaching ? 'is-teaching' : ''} ${player ? 'is-player' : ''} ${!solo && !wide ? 'with-dock' : ''}`}>
      <Backdrop bright={home} />
      {!player && (
        <header className="topbar">
          <Link to="/" className="brand">
            <img src={moon} alt="" className="brand-moon" />
            <span>Study with Baddies</span>
          </Link>
          <SyncChip />
          <nav>
            <NavLink to="/" end>
              Courses
            </NavLink>
            <HerNavLink />
            <NavLink to="/settings">
              Settings{!inClaude && !settings.apiKey && <span className="dot" title="API key needed" />}
            </NavLink>
          </nav>
        </header>
      )}
      <div className={`layout ${solo || !wide ? 'solo' : ''}`}>
        <main key={section} className="route-in">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path={HER_PATH} element={<Relationship />} />
            <Route path="/plan" element={<PlanPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/solve" element={<SolvePick />} />
            <Route path={FOCUS_PATH} element={<FocusPage />} />
            <Route path="/c/:courseId" element={<CourseLayout />}>
              <Route index element={<Overview />} />
              <Route path="materials" element={<Materials />} />
              <Route path="bank" element={<Bank />} />
              <Route path="practice" element={<Practice />} />
              <Route path="exams" element={<Exams />} />
              <Route path="cards" element={<Flashcards />} />
              <Route path="formulas" element={<Formulas />} />
              <Route path="export" element={<Export />} />
              <Route path="tutor" element={<Tutor />} />
              <Route path="progress" element={<Progress />} />
              <Route path="plan" element={<CoursePlan />} />
              <Route path="plan/quiz/:unitId" element={<PlanQuiz />} />
              <Route path="plan/mistakes" element={<PlanMistakes />} />
              <Route path="plan/mock" element={<PlanMock />} />
              <Route path="lesson/:lessonId" element={<LessonPage />} />
              <Route path="unit/:unitId" element={<UnitSummaryPage />} />
              <Route path="attempt/:attemptId" element={<AttemptPage />} />
              <Route path="last-look" element={<LastLookPage />} />
              <Route path="review" element={<ReviewPage />} />
              <Route path="teach" element={<TeachBack />} />
              <Route path="solve" element={<SolvePage />} />
              <Route path="solve/:solvedId" element={<SolvedPage />} />
            </Route>
            <Route
              path="*"
              element={
                <div className="empty card stack">
                  <p>{line('lost')}</p>
                  <Link className="btn self-start" to="/">
                    Back to your courses
                  </Link>
                </div>
              }
            />
          </Routes>
        </main>
        {!solo && wide && <Companion />}
      </div>
      {!solo && !wide && <Dock />}
      <ResumePill />
      <FocusPill />
      <RewardMoments />
    </div>
  )
}

export default function App() {
  useEffect(() => {
    startSync()
    say(line('greet'), { speak: false, mood: 'gentle' })
    // greet once on load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}
