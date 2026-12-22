// Making a new course from the home page: one shared state (topic, pasted notes, files, dictation) used by the
// small composer in the "New course" card and by the bigger "New course" window, so what you typed follows you
// from one to the other.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { type Job, useJob } from '../components/Job'
import { generateOutline } from '../lib/ai'
import { db, deleteCourse, uid } from '../lib/db'
import { textToMaterial } from '../lib/files'
import { readFile } from '../lib/scans'
import type { TeachLang } from '../lib/lang'
import { getSettings } from '../lib/settings'
import { isNotes, provisionalName } from '../lib/home'
import { murmur, useMic } from '../lib/voice'
import { saveOutline } from './Overview'

export const SUGGESTIONS: { text: string; upload?: boolean }[] = [
  { text: 'Bode plots for my controls exam on Friday' },
  { text: 'Organic chemistry reactions, from the very start' },
  { text: 'Make my lecture slides into a course', upload: true },
  { text: 'Supply and demand, explained from zero' },
]

export interface Create {
  text: string
  setText: (t: string) => void
  files: File[]
  addFiles: (list: FileList | File[] | null) => void
  removeFile: (i: number) => void
  mic: ReturnType<typeof useMic>
  job: Job
  warn: string[]
  ready: boolean
  /** The language she'll teach it in. */
  lang: TeachLang
  setLang: (l: TeachLang) => void
  submit: () => boolean
}

/** The course being made. `onBuilding` gets the new course's id while it is being built ('' when done). */
export function useCreate(onBuilding: (id: string) => void): Create {
  const nav = useNavigate()
  const job = useJob()
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [lang, setLang] = useState<TeachLang>(() => getSettings().teachLang)
  const [warn, setWarn] = useState<string[]>([])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const mic = useMic((t) => setText((v) => (v.trim() ? `${v.trimEnd()} ${t}` : t)))

  const addFiles = (list: FileList | File[] | null) => {
    const add = Array.from(list ?? [])
    if (!add.length) return
    setFiles((f) => [...f, ...add.filter((a) => !f.some((x) => x.name === a.name && x.size === a.size))])
  }
  const removeFile = (i: number) => setFiles((all) => all.filter((_, j) => j !== i))

  const ready = !!(text.trim() || files.length) && !job.busy
  const submit = () => {
    if (!ready) return false
    if (mic.listening) mic.toggle()
    const raw = text.trim()
    const notes = isNotes(raw)
    // A short line is the topic (and the course's source when there are no files); long text is notes.
    const topic = notes ? '' : raw
    const picked = files
    const name = provisionalName(raw, picked)
    setWarn([])
    murmur('thinking', 'thinking')
    const label = picked.length
      ? `Reading ${picked.length === 1 ? picked[0].name : `${picked.length} files`} and building your course`
      : notes
        ? 'Reading your notes and building your course'
        : `Building “${name}”`
    void job.run(label, async (opts) => {
      const id = uid()
      const now = Date.now()
      await db.courses.add({ id, name, description: topic, overview: '', createdAt: now, updatedAt: now, lang })
      onBuilding(id)
      try {
        if (notes) await db.materials.add(textToMaterial('Pasted notes', raw, id))
        const errs: string[] = []
        for (const f of picked) {
          try {
            const r = await readFile(f, id, opts, job.setLabel)
            await db.materials.bulkAdd(r.materials)
            if (r.note) errs.push(r.note)
          } catch (e) {
            if (opts.signal.aborted) throw e
            errs.push(e instanceof Error ? e.message : String(e))
          }
        }
        setWarn(errs)
        job.setLabel(label)
        const materials = await db.materials.where({ courseId: id }).sortBy('addedAt')
        if (!materials.length && !topic) throw new Error("I couldn't read any of those files. Try PDF, PowerPoint, Word, photos or text.")
        // With files, what you typed is a note on them; without, it is the whole topic.
        const outline = await generateOutline(materials, materials.length ? topic : '', opts, { name, description: topic, lang })
        await saveOutline(id, outline)
        const title = outline.courseTitle.trim()
        if (title && title.length <= 80) await db.courses.update(id, { name: title })
      } catch (e) {
        // Nothing half-built is left behind; what you typed and picked stays in the box to try again.
        await deleteCourse(id)
        throw e
      } finally {
        onBuilding('')
      }
      setText('')
      setFiles([])
      murmur('pleased', 'proud', { speak: false })
      if (alive.current) nav(`/c/${id}`)
    })
    return true
  }

  return { text, setText, files, addFiles, removeFile, mic, job, warn, ready, lang, setLang, submit }
}
