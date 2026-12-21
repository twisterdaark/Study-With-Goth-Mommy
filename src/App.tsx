import { HashRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import { useSettings } from './lib/settings'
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

export default function App() {
  const settings = useSettings()
  return (
    <HashRouter>
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="moon" aria-hidden>☾</span> Study with Goth Mommy
        </Link>
        <nav>
          <NavLink to="/" end>
            Courses
          </NavLink>
          <NavLink to="/settings">Settings{!settings.apiKey && <span className="dot" title="API key needed" />}</NavLink>
        </nav>
      </header>
      <main>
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
          <Route path="*" element={<p>Nothing lives here. <Link to="/">Back to your courses</Link>.</p>} />
        </Routes>
      </main>
    </HashRouter>
  )
}
