import { useEffect } from 'react'
import { HashRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import moon from './assets/art/moon.svg'
import { Companion, Dock } from './components/Companion'
import { Scene } from './components/Scene'
import { inClaude } from './lib/claude'
import { installRipples, useMedia } from './lib/motion'
import { useSettings } from './lib/settings'
import { installUiSounds, syncAmbience } from './lib/sfx'
import { startSync, useSyncStatus } from './lib/sync'
import { say } from './lib/voice'
import { Home } from './pages/Home'
import { SettingsPage } from './pages/Settings'
import { CourseLayout } from './pages/CourseLayout'
import { Overview } from './pages/Overview'
import { Materials } from './pages/Materials'
import { Bank } from './pages/Bank'
import { Practice } from './pages/Practice'
import { Exams } from './pages/Exams'
import { Flashcards } from './pages/Flashcards'
import { Tutor } from './pages/Tutor'
import { Progress } from './pages/Progress'
import { LessonPage } from './pages/LessonPage'
import { AttemptPage } from './pages/AttemptPage'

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
  const wide = useMedia('(min-width: 1080px)')
  useEffect(installOnce, [])
  useEffect(() => {
    syncAmbience()
  }, [settings.ambience, settings.ambienceVolume, settings.scene])
  // Course pages animate their own tabs, so the page fade is keyed on the top level of the path only.
  const section = loc.pathname.split('/').slice(0, 3).join('/')
  return (
    <div className={`app ${home ? 'is-home' : ''} ${!home && !wide ? 'with-dock' : ''}`}>
      <Backdrop bright={home} />
      <header className="topbar">
        <Link to="/" className="brand">
          <img src={moon} alt="" className="brand-moon" />
          <span>Study with Goth Mommy</span>
        </Link>
        <SyncChip />
        <nav>
          <NavLink to="/" end>
            Courses
          </NavLink>
          <NavLink to="/settings">
            Settings{!inClaude && !settings.apiKey && <span className="dot" title="API key needed" />}
          </NavLink>
        </nav>
      </header>
      <div className={`layout ${home || !wide ? 'solo' : ''}`}>
        <main key={section} className="route-in">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/c/:courseId" element={<CourseLayout />}>
              <Route index element={<Overview />} />
              <Route path="materials" element={<Materials />} />
              <Route path="bank" element={<Bank />} />
              <Route path="practice" element={<Practice />} />
              <Route path="exams" element={<Exams />} />
              <Route path="cards" element={<Flashcards />} />
              <Route path="tutor" element={<Tutor />} />
              <Route path="progress" element={<Progress />} />
              <Route path="lesson/:lessonId" element={<LessonPage />} />
              <Route path="attempt/:attemptId" element={<AttemptPage />} />
            </Route>
            <Route
              path="*"
              element={
                <div className="empty card stack">
                  <p>Nothing lives here, darling.</p>
                  <Link className="btn self-start" to="/">
                    Back to your courses
                  </Link>
                </div>
              }
            />
          </Routes>
        </main>
        {!home && wide && <Companion />}
      </div>
      {!home && !wide && <Dock />}
    </div>
  )
}

export default function App() {
  const settings = useSettings()
  useEffect(() => {
    startSync()
    const n = settings.studentName.trim()
    say(
      settings.persona === 'goth'
        ? `There you are${n ? `, ${n}` : ', darling'}. Pull up a chair by the candles. What are we learning tonight?`
        : `Welcome back${n ? `, ${n}` : ''}. What are we studying today?`,
      { speak: false, mood: 'gentle' },
    )
    // greet once on load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}
