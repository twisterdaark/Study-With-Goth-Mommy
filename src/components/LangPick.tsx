import type { Course } from '../lib/db'
import { db } from '../lib/db'
import { isArabic, isTeachLang, pickedLang, TEACH_LANGS, type TeachLang } from '../lib/lang'
import { saveSettings, useSettings } from '../lib/settings'
import './langpick.css'

/** The four languages as buttons, with what the picked one does underneath. */
export function LangButtons({ value, onPick, label }: { value: TeachLang; onPick: (l: TeachLang) => void; label: string }) {
  return (
    <div className="lang-opts" role="radiogroup" aria-label={label}>
      {TEACH_LANGS.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={value === l.id} className={`lang-opt ${value === l.id ? 'on' : ''}`} onClick={() => value !== l.id && onPick(l.id)} title={l.note} data-sfx="toggle">
          {l.short}
        </button>
      ))}
    </div>
  )
}

/** "She calls you": the masculine or feminine Arabic forms. */
export function ArabicYou() {
  const s = useSettings()
  const opt = (v: 'm' | 'f', text: string) => (
    <button type="button" role="radio" aria-checked={s.arabicYou === v} className={`lang-opt ${s.arabicYou === v ? 'on' : ''}`} onClick={() => saveSettings({ arabicYou: v })} data-sfx="toggle">
      {text}
    </button>
  )
  return (
    <div className="lang-row">
      <span className="lang-k">In Arabic she calls you</span>
      <div className="lang-opts" role="radiogroup" aria-label="In Arabic she calls you">
        {opt('m', 'أنتَ')}
        {opt('f', 'أنتِ')}
      </div>
    </div>
  )
}

/** On the course page: the language she teaches this course in. */
export function CourseLang({ course, made }: { course: Course; made: boolean }) {
  useSettings()
  const v = pickedLang(course)
  const arabic = v === 'ar' || v === 'arz' || (v === 'auto' && isArabic(`${course.name} ${course.overview}`))
  return (
    <section className="course-lang" aria-label="Language">
      <div className="lang-row">
        <span className="lang-k">She teaches in</span>
        <LangButtons value={v} label="The language she teaches this course in" onPick={(lang) => void db.courses.update(course.id, { lang, updatedAt: Date.now() })} />
      </div>
      <p className="muted small lang-note">
        {TEACH_LANGS.find((l) => l.id === v)?.note}.{made ? ' Lessons that are already made keep their language until you make them again.' : ''}
      </p>
      {arabic && <ArabicYou />}
    </section>
  )
}

/** A small menu for the "New course" boxes. */
export function LangSelect({ value, onPick, disabled }: { value: TeachLang; onPick: (l: TeachLang) => void; disabled?: boolean }) {
  return (
    <label className="lang-select" title="The language she teaches it in">
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
        <path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.8 12h16.4M12 3.5c-5 5-5 12 0 17M12 3.5c5 5 5 12 0 17" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <select value={value} disabled={disabled} aria-label="Teach it in" onChange={(e) => isTeachLang(e.target.value) && onPick(e.target.value)}>
        {TEACH_LANGS.map((l) => (
          <option key={l.id} value={l.id}>
            {l.id === 'auto' ? 'Auto language' : l.label}
          </option>
        ))}
      </select>
    </label>
  )
}
