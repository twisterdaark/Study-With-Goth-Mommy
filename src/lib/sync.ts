import { useSyncExternalStore } from 'react'
import type { Table } from 'dexie'
import { type CollectionRef, getDb, getUserId } from './claude'
import { db, memoryOnly, type Material } from './db'
import { applyRemoteRewards, getRewardStore, onRewardsChange, rewardsForCloud } from './rewards'
import { applyRemoteSettings, getSettings, onSettingsChange } from './settings'

// Keeps a copy of everything in the viewer's private Claude artifact store (data/users/<id>/), so courses follow you
// between the Claude app, the website and your phone. The browser's own database stays the working copy; this mirrors
// each change shortly after it happens and pulls the cloud copy on start.

const TABLES = ['courses', 'materials', 'units', 'lessons', 'questions', 'attempts', 'chats'] as const
type TableName = (typeof TABLES)[number]
const CHUNK = 180_000

export type SyncStatus = 'off' | 'connecting' | 'saved' | 'saving' | 'error'
let status: SyncStatus = 'off'
const subs = new Set<() => void>()
const setStatus = (s: SyncStatus) => {
  status = s
  subs.forEach((f) => f())
}
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => status,
  )
}

let col: CollectionRef | null = null
let applying = false
const pending = new Map<string, { t: TableName; id: string }>()
let timer: number | undefined
let settingsDirty = false
let rewardsDirty = false

type Row = Record<string, unknown> & { id: string; _u?: number }
const key = (t: string, id: string) => `${t}.${id}`

function table(t: TableName): Table<Row, string> {
  return db.table(t) as unknown as Table<Row, string>
}

function queue(t: TableName, id: string) {
  if (applying || !col) return
  pending.set(key(t, id), { t, id })
  schedule()
}
// Changes are sent together shortly after the last one, but never later than MAX_WAIT after the first, so a long run of
// changes (everything being made ahead of time) is saved as it goes.
const MAX_WAIT = 5000
let waitingSince = 0
function schedule() {
  const now = Date.now()
  waitingSince ||= now
  window.clearTimeout(timer)
  timer = window.setTimeout(flush, Math.max(0, Math.min(1200, waitingSince + MAX_WAIT - now)))
}

async function writeRow(t: TableName, id: string, row: Row | undefined) {
  const k = key(t, id)
  if (!row) {
    await col!.doc(k).set({ k, t, id, deleted: true, _u: Date.now() })
    return
  }
  if (t === 'materials') {
    const m = row as unknown as Material
    // the PDF file itself isn't needed inside Claude (it reads the text), so only its text is kept in the cloud
    const payload = JSON.stringify({ data: m.kind === 'pdf' ? '' : m.data, text: m.text ?? '' })
    const parts = Math.ceil(payload.length / CHUNK)
    for (let n = 0; n < parts; n++) {
      const ck = `mchunk.${id}.${n}`
      await col!.doc(ck).set({ k: ck, t: 'mchunk', mid: id, n, part: payload.slice(n * CHUNK, (n + 1) * CHUNK) })
    }
    await col!.doc(k).set({ k, t, id, _u: row._u ?? Date.now(), row: { ...row, data: '', text: '', chunks: parts } })
    return
  }
  await col!.doc(k).set({ k, t, id, _u: row._u ?? Date.now(), row })
}

async function flush() {
  waitingSince = 0
  if (!col) return
  const jobs = [...pending.values()]
  pending.clear()
  if (!jobs.length && !settingsDirty && !rewardsDirty) return
  setStatus('saving')
  try {
    for (const j of jobs) await writeRow(j.t, j.id, await table(j.t).get(j.id))
    if (settingsDirty) {
      settingsDirty = false
      const { apiKey: _k, ...prefs } = getSettings()
      void _k
      await col.doc('settings.me').set({ k: 'settings.me', t: 'settings', prefs, _u: Date.now() })
    }
    if (rewardsDirty) {
      rewardsDirty = false
      await col.doc('rewards.me').set({ k: 'rewards.me', t: 'rewards', state: rewardsForCloud(), _u: Date.now() })
    }
    setStatus(pending.size ? 'saving' : 'saved')
  } catch {
    jobs.forEach((j) => pending.set(key(j.t, j.id), j))
    setStatus('error')
    window.clearTimeout(timer)
    timer = window.setTimeout(flush, 8000)
  }
}

async function pullAll(): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = []
  let last = ''
  for (;;) {
    let q = col!.orderBy('k').limit(400)
    if (last) q = q.where('k', '>', last)
    const snap = await q.get()
    for (const d of snap.docs) {
      const v = d.data()
      if (v) out.push(v)
    }
    if (snap.size < 400) break
    last = String(snap.docs[snap.docs.length - 1].data()?.k ?? '')
    if (!last) break
  }
  return out
}

async function merge(docs: Record<string, unknown>[]) {
  const chunks = new Map<string, string[]>()
  for (const d of docs) if (d.t === 'mchunk') {
    const arr = chunks.get(d.mid as string) ?? []
    arr[d.n as number] = d.part as string
    chunks.set(d.mid as string, arr)
  }
  const seen = new Set<string>()
  applying = true
  try {
    // settings first: an old-shape copy of her affection goes to the girl you picked, so she must be known
    for (const d of docs) if (d.t === 'settings' && applyRemoteSettings(d.prefs as object)) settingsDirty = true
    for (const d of docs) {
      if (d.t === 'settings') continue
      if (d.t === 'rewards') {
        // each girl's affection (and the shared streaks) keeps its newer copy; what this device has newer goes up
        if (applyRemoteRewards(d.state).behind) rewardsDirty = true
        continue
      }
      if (!TABLES.includes(d.t as TableName)) continue
      const t = d.t as TableName
      const id = d.id as string
      seen.add(key(t, id))
      const local = await table(t).get(id)
      const remoteU = (d._u as number) ?? 0
      if (d.deleted) {
        if (local && (local._u ?? 0) <= remoteU) await table(t).delete(id)
        continue
      }
      if (local && (local._u ?? 0) > remoteU) {
        pending.set(key(t, id), { t, id }) // local is newer: send it up
        continue
      }
      const row = { ...(d.row as Row) }
      if (t === 'materials') {
        const parts = chunks.get(id)
        const payload = parts && parts.length === row.chunks ? JSON.parse(parts.join('')) : { data: '', text: '' }
        delete row.chunks
        row.data = payload.data || (local?.data as string) || ''
        row.text = payload.text || (local?.text as string) || undefined
      }
      await table(t).put(row)
    }
  } finally {
    applying = false
  }
  // rows only this device has: send them up
  for (const t of TABLES) {
    const ids = (await table(t).toCollection().primaryKeys()) as string[]
    for (const id of ids) if (!seen.has(key(t, id))) pending.set(key(t, id), { t, id })
  }
}

let started = false
/** Connects to the cloud copy when running inside Claude. Safe to call more than once. */
export async function startSync() {
  if (started) return
  started = true
  // stamp every change with a time so two devices can tell which copy is newer
  for (const t of TABLES) {
    const tb = table(t)
    tb.hook('creating', function (_pk, obj) {
      if (!applying) obj._u = Date.now()
      this.onsuccess = (id) => queue(t, String(id))
    })
    tb.hook('updating', function (_mods, pk) {
      this.onsuccess = () => queue(t, String(pk))
      return applying ? undefined : { _u: Date.now() }
    })
    tb.hook('deleting', function (pk) {
      this.onsuccess = () => queue(t, String(pk))
    })
  }
  const store = await getDb()
  const uid = store ? await getUserId() : null
  if (!store || !uid) {
    setStatus('off')
    return
  }
  setStatus('connecting')
  try {
    col = store.collection(`data/users/${uid}`)
    await merge(await pullAll())
    onSettingsChange(() => {
      settingsDirty = true
      schedule()
    })
    onRewardsChange(() => {
      rewardsDirty = true
      schedule()
    })
    if (getRewardStore().updatedAt) rewardsDirty = true
    setStatus('saved')
    schedule()
  } catch {
    setStatus('error')
  }
}

/** True when nothing will survive a reload (no browser storage and no cloud copy). */
export const volatile = () => memoryOnly && status !== 'saved' && status !== 'saving'
