import { ArabicYou, LangButtons } from '../components/LangPick'
import { TEACH_LANGS } from '../lib/lang'
import { useEffect, useRef, useState } from 'react'
import { ScenePicker } from '../components/ScenePicker'
import { AnswerLengthPick, LessonLook } from '../components/board/BoardLesson'
import { ModeSwitch } from '../components/ModeSwitch'
import { FULL_MINUTES, QUICK } from '../lib/summary'
import { MommyRig } from '../components/MommyRig'
import { Slider } from '../components/Slider'
import { Toggle } from '../components/Toggle'
import { download, exportAll, importAll } from '../lib/backup'
import { inClaude } from '../lib/claude'
import { GIRL_IDS, GIRLS, type GirlId, VOICES } from '../lib/girls'
import { READY } from '../lib/art'
import { line } from '../lib/lines'
import { lookFor } from '../lib/looks'
import type { Mood } from '../lib/voice'
import { clampRate, type Effort, MODELS, nameOf, RATE_MAX, RATE_MIN, saveSettings, type Settings, useSettings, voiceOf } from '../lib/settings'
import { NOISES } from '../lib/noise'
import { sfx, syncAmbience } from '../lib/sfx'
import { chooseDeviceVoice, deviceVoiceChoices, deviceVoiceReport, hasArabicDeviceVoice, say, setDeviceVoice, setLiveRate, setMuted, stopSpeaking, useCompanion } from '../lib/voice'


const pct = (v: number) => `${Math.round(v * 100)}%`

/** A group of big tappable options, one of which is picked. */
function Picks<T extends string>({ value, options, onPick }: { value: T; options: { id: T; label: string; note: string }[]; onPick: (id: T) => void }) {
  return (
    <div className="picks" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={`pick-card ${value === o.id ? 'on' : ''}`}
          onClick={() => onPick(o.id)}
        >
          <strong>{o.label}</strong>
          <small>{o.note}</small>
        </button>
      ))}
    </div>
  )
}

const PORTRAIT = { x: 236, y: 88, w: 536, h: 536 }
const PORTRAIT_MOOD: Record<GirlId, Mood> = { goth: 'smug', egirl: 'wink', gyaru: 'happy', latina: 'smug' }

/** Pick your tutor: a live portrait of each girl (in the plain look when the plain persona is on). */
function TutorPicker({ s }: { s: Settings }) {
  return (
    <div className="picks" role="radiogroup" aria-label="Your tutor" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))' }}>
      {GIRL_IDS.filter((id) => READY[id]).map((id) => {
        const g = GIRLS[id]
        const on = s.girl === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            className={`pick-card ${on ? 'on' : ''}`}
            style={{ padding: '0.5rem 0.55rem 0.7rem', gap: '0.25rem' }}
            onClick={() => saveSettings({ girl: id })}
          >
            <span
              style={{
                display: 'block',
                width: '100%',
                borderRadius: 10,
                overflow: 'hidden',
                marginBottom: '0.3rem',
                background: 'radial-gradient(circle at 50% 38%, #4a2440, #1a0f22 72%)',
                boxShadow: on ? '0 0 0 2px rgba(240, 182, 200, 0.55)' : 'inset 0 0 0 1px rgba(255,255,255,0.06)',
              }}
            >
              <MommyRig rig="bust" view={PORTRAIT} look={lookFor(id, s.persona)} mood={PORTRAIT_MOOD[id]} label={`${nameOf(s, id)}, ${g.kind}`} />
            </span>
            <strong>{nameOf(s, id)}</strong>
            <small style={{ color: 'var(--rose)', fontSize: '0.78rem', letterSpacing: '0.04em' }}>{g.kind}</small>
            <small>{g.blurb}</small>
          </button>
        )
      })}
    </div>
  )
}

function VoiceStatus() {
  const c = useCompanion()
  const s = useSettings()
  const [, redraw] = useState(0)
  useEffect(() => {
    // The device's voice list can arrive late.
    if (typeof speechSynthesis === 'undefined') return
    const f = () => redraw((n) => n + 1)
    speechSynthesis.addEventListener?.('voiceschanged', f)
    const t = window.setTimeout(f, 800)
    return () => {
      speechSynthesis.removeEventListener?.('voiceschanged', f)
      window.clearTimeout(t)
    }
  }, [])
  if (c.voice === 'loading') return <p className="status">Listening for her voice…</p>
  if (c.voice === 'claude') return <p className="status ok">Claude's voice is ready.</p>
  const rep = deviceVoiceReport()
  const choices = deviceVoiceChoices()
  return (
    <div className="stack tight">
      <p className={`status ${c.voice === 'device' ? 'ok' : 'warn'}`}>
        {c.voice === 'device' ? "Using your device's own voice." : 'Her voice is off in this window.'}
      </p>
      <p className="muted small">{c.voiceNote}</p>
      {c.deviceVoiceAvailable && (
        <Toggle
          checked={s.deviceVoice}
          onChange={setDeviceVoice}
          label="Use my device's voice instead"
          note="Works anywhere. It sounds less natural than Claude's voice."
        />
      )}
      {c.deviceVoiceAvailable && s.deviceVoice && (
        <div className="stack tight">
          <p className="muted small">
            Your device offers {rep.total} voice{rep.total === 1 ? '' : 's'} ({rep.english} English, {rep.female} of them female that I can
            recognise, and {rep.arabic} female Arabic).
            {rep.total === 0 && " This window didn't give the app any voices, so it can't speak here."}
          </p>
          {choices.length > 0 && (
            <label className="field">
              <span>Device voice</span>
              <select value={s.deviceVoiceName} onChange={(e) => chooseDeviceVoice(e.target.value)}>
                <option value="">Pick a female voice for me</option>
                {choices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                    {v.female ? '' : ' (not sure it’s female)'}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  )
}

export function SettingsPage() {
  const s = useSettings()
  const companion = useCompanion()
  const [key, setKey] = useState(s.apiKey)
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="page narrow settings">
      <p className="eyebrow">The parlour</p>
      <h1>Settings</h1>

      <section className="card stack">
        <h2>Where you study</h2>
        <p className="muted small">The room fills the background and sits behind {nameOf(s)}.</p>
        <ScenePicker />
        <Toggle
          checked={s.animateMommy}
          onChange={(on) => saveSettings({ animateMommy: on })}
          label={`Living room and ${nameOf(s)}`}
          note="Candles flicker, rain falls, she breathes, blinks and talks. Turn off to keep everything still."
        />
      </section>

      <section className="card stack lesson-look">
        <h2>Lessons</h2>
        <p className="muted small">How she teaches at the board. You can change these in any lesson too, from its ≡ menu.</p>
        <div className="study-by">
          <p className="menu-h">Start and Continue open</p>
          <ModeSwitch
            mode={s.lessonMode}
            onMode={(m) => saveSettings({ lessonMode: m })}
            full={FULL_MINUTES}
            quick={QUICK.minutes}
            labels={{ full: 'Full lessons', summary: 'Summaries' }}
            each
            label="What Start and Continue open"
          />
          <p className="muted small">
            Summaries teach only the key ideas of a lesson, about two minutes each, and every unit has a summary of its own. You can switch
            on any lesson.
          </p>
        </div>
        <LessonLook />
      </section>

      <section className="card stack">
        <h2>Her language</h2>
        <p className="muted small">What new courses are taught in. Every course can pick its own on its page.</p>
        <LangButtons value={s.teachLang} label="The language she teaches in" onPick={(teachLang) => saveSettings({ teachLang })} />
        <p className="muted small">{TEACH_LANGS.find((l) => l.id === s.teachLang)?.note}.</p>
        <ArabicYou />
      </section>

      <section className="card stack answers-look">
        <h2>Her answers</h2>
        <p className="muted small">
          How long she answers your questions: in lessons, in the Tutor chat, on calls, and in written feedback. Short is a few sentences;
          ask her to go deeper any time. On calls she keeps it shorter still.
        </p>
        <AnswerLengthPick title="Length" />
      </section>

      <section className="card stack">
        <h2>Her voice</h2>
        <VoiceStatus />
        <Toggle checked={!s.muted} onChange={(on) => setMuted(!on)} label="Let her speak out loud" disabled={!companion.voiceAvailable} />
        <Toggle
          checked={s.murmurs}
          onChange={(on) => saveSettings({ murmurs: on })}
          label="Her little sounds"
          note="Mm~, hmm… and small reactions while she thinks, reads and talks, and when you poke her."
        />
        {companion.voice === 'claude' && (
          <>
            <h3 className="sub">Which voice (female voices only)</h3>
            <Picks
              value={voiceOf(s)}
              options={VOICES}
              onPick={(v) => {
                saveSettings({ voices: { ...s.voices, [s.girl]: v } })
                void say(line('voiceSample'), { force: true, mood: 'happy' })
              }}
            />
          </>
        )}
        {companion.voice === 'claude' && hasArabicDeviceVoice() && (
          <Toggle
            checked={s.arabicVoice === 'device'}
            onChange={(on) => saveSettings({ arabicVoice: on ? 'device' : 'claude' })}
            label="Read Arabic with my device's voice"
            note="Her own voice reads Arabic with an accent. Your device has a female Arabic voice, so you can use that one for Arabic instead."
          />
        )}
        <div className="row">
          <button className="secondary small" disabled={!companion.voiceAvailable} onClick={() => say('أهلًا يا قمر. هذا صوتي بالعربية. نبدأ الدرس؟', { force: true, mood: 'happy' })}>
            Hear her Arabic
          </button>
        </div>
        <Slider
          label="Pace"
          value={clampRate(s.rate)}
          min={RATE_MIN}
          max={RATE_MAX}
          step={0.05}
          format={(v) => `${v.toFixed(2)}×`}
          marks={['Slow', 'Normal', 'Fast']}
          onChange={(v) => {
            saveSettings({ rate: v })
            setLiveRate(v)
          }}
        />
        {companion.voice === 'device' ? (
          <Slider label="Her voice volume" value={s.voiceVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => saveSettings({ voiceVolume: v })} />
        ) : (
          companion.voice === 'claude' && (
            <p className="muted small">
              <strong>Her volume:</strong> Claude plays her voice itself, outside the app, so no slider in here can change it.
              Turn her up or down with your computer's volume. The sliders under Sounds set everything else.
            </p>
          )
        )}
        <div className="row">
          <button
            disabled={!companion.voiceAvailable}
            onClick={() =>
              say(line('hearHer'), {
                force: true,
                mood: 'happy',
                murmur: 'greet',
              })
            }
          >
            ▶ Hear her
          </button>
          {companion.speaking && (
            <button className="ghost" onClick={stopSpeaking}>
              ■ Stop
            </button>
          )}
        </div>
      </section>

      <section className="card stack">
        <h2>Sounds</h2>
        <Slider label="Master volume" value={s.masterVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => saveSettings({ masterVolume: v })} />
        <h3 className="sub">Study sounds</h3>
        <p className="muted small">Background sound to help you focus. It plays on every page until you turn it off.</p>
        <div className="noise-picks" role="radiogroup" aria-label="Study sounds">
          {NOISES.map((n) => (
            <button
              key={n.id}
              type="button"
              role="radio"
              aria-checked={s.noise === n.id}
              className={`noise-pick ${s.noise === n.id ? 'on' : ''}`}
              onClick={() => saveSettings({ noise: n.id })}
              data-sfx="soft"
            >
              <span className="noise-icon" aria-hidden>
                {n.icon}
              </span>
              <span>{n.label}</span>
              {s.noise === n.id && n.id !== 'off' && <span className="eq" aria-hidden><i /><i /><i /></span>}
            </button>
          ))}
        </div>
        {s.noise !== 'off' && (
          <Slider label="Study sound volume" value={s.noiseVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => saveSettings({ noiseVolume: v })} />
        )}
        <h3 className="sub">Effects and room</h3>
        <Toggle checked={s.uiSounds} onChange={(on) => saveSettings({ uiSounds: on })} label="Button and page sounds" note="Soft clicks, chimes and page turns." />
        {s.uiSounds && (
          <Slider label="Effects volume" value={s.sfxVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => saveSettings({ sfxVolume: v })} />
        )}
        <Toggle
          checked={s.ambience}
          onChange={(on) => {
            saveSettings({ ambience: on })
            syncAmbience()
          }}
          label="Room ambience"
          note="Rain, a crackling fire, wind, an organ… to match the room you picked."
        />
        {s.ambience && (
          <Slider label="Ambience volume" value={s.ambienceVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => saveSettings({ ambienceVolume: v })} />
        )}
      </section>

      <section className="card stack">
        <h2>Your tutor</h2>
        <TutorPicker s={s} />
        <label className="field">
          <span>Her name</span>
          <div className="row">
            <input
              className="grow"
              value={s.names[s.girl] ?? ''}
              placeholder={GIRLS[s.girl].name}
              maxLength={40}
              onChange={(e) => saveSettings({ names: { ...s.names, [s.girl]: e.target.value } })}
              aria-label="Her name"
            />
            {(s.names[s.girl] ?? '').trim() && (
              <button type="button" className="ghost small" onClick={() => saveSettings({ names: { ...s.names, [s.girl]: '' } })}>
                Reset
              </button>
            )}
          </div>
          <small className="muted">Call her whatever you like. Rename her any time.</small>
        </label>
        <Picks
          value={s.persona}
          options={[
            { id: 'goth', label: `${nameOf(s)} as herself`, note: `${GIRLS[s.girl].kind}: flirty, teasing, a little dramatic.` },
            { id: 'plain', label: 'Plain tutor', note: 'Just the facts, no flirting, and a plain look.' },
          ]}
          onPick={(p) => saveSettings({ persona: p })}
        />
        <label className="field">
          <span>What should she call you? (optional)</span>
          <input value={s.studentName} onChange={(e) => saveSettings({ studentName: e.target.value })} />
        </label>
      </section>

      {inClaude ? (
        <section className="card stack">
          <h2>{nameOf(s)}'s mind</h2>
          <p className="muted small">
            She runs on your own Claude plan, so there's no key and no extra bill. Studying uses your plan's usage like any
            other chat.
          </p>
          <Picks
            value={s.modelTier}
            options={[
              { id: 'default', label: 'Balanced', note: 'Quick and thorough enough for most study. Default.' },
              { id: 'complex', label: 'Deep thought', note: 'Slower, more careful exams and grading. Uses more of your plan.' },
            ]}
            onPick={(t) => saveSettings({ modelTier: t })}
          />
        </section>
      ) : (
        <>
          <section className="card stack">
            <h2>Anthropic API key</h2>
            <p className="muted small">
              This copy of the app runs outside Claude, so it needs an API key, billed separately from a Claude
              subscription. Open the Claude version to study on your own plan instead. The key is saved in this browser
              only.
            </p>
            <div className="row">
              <input
                type="password"
                placeholder="sk-ant-…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                aria-label="API key"
                autoComplete="off"
              />
              <button
                onClick={() => {
                  saveSettings({ apiKey: key.trim() })
                  sfx.success()
                  setMsg('Key saved.')
                }}
              >
                Save
              </button>
            </div>
            {s.apiKey && <p className="small muted">A key is saved (ends in …{s.apiKey.slice(-4)}).</p>}
          </section>

          <section className="card stack">
            <h2>Model</h2>
            <Picks value={s.model} options={MODELS.map((m) => ({ id: m.id, label: m.label, note: m.note }))} onPick={(m) => saveSettings({ model: m })} />
            <label className="field">
              <span>Effort (how hard it thinks)</span>
              <select value={s.effort} onChange={(e) => saveSettings({ effort: e.target.value as Effort })}>
                <option value="low">Low: fastest, cheapest</option>
                <option value="medium">Medium: good default</option>
                <option value="high">High: better questions and grading</option>
                <option value="xhigh">Extra high</option>
                <option value="max">Max: slowest, most thorough</option>
              </select>
            </label>
          </section>
        </>
      )}

      <section className="card stack">
        <h2>Backup</h2>
        <p className="muted small">
          {inClaude
            ? 'Your courses are saved to your private space in this app, so they follow you between devices. You can also keep a backup file.'
            : 'Everything lives in this browser. Export a backup to move it to another device or keep it safe.'}
        </p>
        <div className="row wrap">
          <button
            className="secondary"
            onClick={async () => {
              try {
                await download(await exportAll(), `study-backup-${new Date().toISOString().slice(0, 10)}.json`)
              } catch (e) {
                setMsg(e instanceof Error ? e.message : String(e))
              }
            }}
          >
            Export backup
          </button>
          <button className="secondary" onClick={() => fileRef.current?.click()}>
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                const n = await importAll(f)
                setMsg(`Imported ${n} items.`)
              } catch (err) {
                setMsg(err instanceof Error ? err.message : String(err))
              }
              e.target.value = ''
            }}
          />
        </div>
      </section>
      {msg && <p className="notice">{msg}</p>}
    </div>
  )
}
