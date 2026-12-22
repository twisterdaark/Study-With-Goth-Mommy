import { useCallback, useRef, useState } from 'react'
import type { RunOptions } from '../lib/ai'

export interface Job {
  busy: boolean
  label: string
  chars: number
  error: string
  run: (label: string, fn: (opts: Required<RunOptions>) => Promise<void>) => Promise<void>
  stop: () => void
  clearError: () => void
  /** Says what it is doing now, while it runs. */
  setLabel: (l: string) => void
}

/** Tracks one long AI request: progress, errors and a Stop button. */
export function useJob(): Job {
  const [busy, setBusy] = useState(false)
  const [label, setLabel] = useState('')
  const [chars, setChars] = useState(0)
  const [error, setError] = useState('')
  const ctrl = useRef<AbortController | null>(null)

  const run = useCallback(async (l: string, fn: (opts: Required<RunOptions>) => Promise<void>) => {
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    setBusy(true)
    setLabel(l)
    setChars(0)
    setError('')
    try {
      await fn({ signal: c.signal, onProgress: setChars })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (ctrl.current === c) {
        setBusy(false)
        ctrl.current = null
      }
    }
  }, [])

  const stop = useCallback(() => ctrl.current?.abort(), [])
  const clearError = useCallback(() => setError(''), [])
  return { busy, label, chars, error, run, stop, clearError, setLabel }
}

export function JobStatus({ job }: { job: Job }) {
  if (job.busy)
    return (
      <div className="job">
        <span className="candle" aria-hidden />
        <div>
          <strong>{job.label}</strong>
          <div className="muted small">
            {job.chars ? `Writing… ${job.chars.toLocaleString()} characters so far` : 'Reading your materials and thinking…'}
          </div>
        </div>
        <button className="ghost" onClick={job.stop}>
          Stop
        </button>
      </div>
    )
  if (job.error)
    return (
      <div className="job error" role="alert">
        <span>{job.error}</span>
        <button className="ghost" onClick={job.clearError}>
          Dismiss
        </button>
      </div>
    )
  return null
}
