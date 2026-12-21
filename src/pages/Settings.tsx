import { useRef, useState } from 'react'
import { download, exportAll, importAll } from '../lib/backup'
import { type Effort, MODELS, saveSettings, useSettings } from '../lib/settings'

export function SettingsPage() {
  const s = useSettings()
  const [key, setKey] = useState(s.apiKey)
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="page narrow">
      <h1>Settings</h1>

      <section className="card stack">
        <h2>Anthropic API key</h2>
        <p className="muted small">
          The app calls Claude directly from your browser with your own key, so you only pay for what you use. Get a key
          at <a href="https://platform.claude.com/" target="_blank" rel="noreferrer">platform.claude.com</a>.
          It's saved in this browser only and is sent nowhere except Anthropic's API.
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
        {MODELS.map((m) => (
          <label key={m.id} className="radio">
            <input type="radio" name="model" checked={s.model === m.id} onChange={() => saveSettings({ model: m.id })} />
            <span>
              <strong>{m.label}</strong> <span className="muted small">{m.note}</span>
            </span>
          </label>
        ))}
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

      <section className="card stack">
        <h2>Tutor</h2>
        <label className="radio">
          <input type="radio" name="persona" checked={s.persona === 'goth'} onChange={() => saveSettings({ persona: 'goth' })} />
          <span>
            <strong>Goth Mommy</strong> <span className="muted small">warm, dark, a little teasing</span>
          </span>
        </label>
        <label className="radio">
          <input type="radio" name="persona" checked={s.persona === 'plain'} onChange={() => saveSettings({ persona: 'plain' })} />
          <span>
            <strong>Plain tutor</strong> <span className="muted small">just the facts</span>
          </span>
        </label>
        <label className="field">
          <span>What should she call you? (optional)</span>
          <input value={s.studentName} onChange={(e) => saveSettings({ studentName: e.target.value })} />
        </label>
      </section>

      <section className="card stack">
        <h2>Backup</h2>
        <p className="muted small">
          Everything lives in this browser. Export a backup to move it to another device or keep it safe.
        </p>
        <div className="row">
          <button
            className="secondary"
            onClick={async () => download(await exportAll(), `study-backup-${new Date().toISOString().slice(0, 10)}.json`)}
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
