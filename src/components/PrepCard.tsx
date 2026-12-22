// "Get everything ready" on the exam plan (and a one-line version in Today's plan on the home page): one tap has her
// make everything the plan needs ahead of time (lib/prep.ts), with a bar while she works and a Stop.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { sfx } from '../lib/sfx'
import type { Plan } from '../lib/examPlan'
import { clearPrep, getPrep, type PrepItem, type PrepKind, prepItems, type PrepSource, startPrep, stopPrep, usePrep } from '../lib/prep'
import { nameOf, useSettings } from '../lib/settings'
import { Bar, PLAN_PATH } from './PlanTasks'
import './prep.css'

const NAMES: Record<PrepKind, [string, string]> = {
  unit: ['unit summary', 'unit summaries'],
  quick: ['quick summary', 'quick summaries'],
  full: ['full lesson', 'full lessons'],
  quiz: ['quiz', 'quizzes'],
  formulas: ['formula sheet', 'formula sheets'],
}
/** "3 unit summaries, 2 quizzes and 1 formula sheet". */
export function countText(items: Pick<PrepItem, 'kind'>[]): string {
  const parts = (Object.keys(NAMES) as PrepKind[])
    .map((k) => [k, items.filter((x) => x.kind === k).length] as const)
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${NAMES[k][n === 1 ? 0 : 1]}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '')
}

function run(items: PrepItem[]) {
  void startPrep(items).then(() => {
    if (getPrep().finished) sfx.success()
  })
}

export function PrepCard({ plan, data, only }: { plan: Plan; data: PrepSource; only?: string }) {
  const p = usePrep()
  const me = nameOf(useSettings())
  const items = useMemo(() => prepItems(plan, data, only), [plan, data, only])
  const today = items.filter((x) => x.day === plan.days[0]?.key)
  if (!p.running && !p.error && !p.finished && !items.length) return null
  return (
    <section className={`card prep ${p.running ? 'running' : ''}`} aria-label="Get everything ready">
      <div className="prep-head">
        <span className="prep-k">Get everything ready</span>
        {p.running && (
          <span className="small muted">
            {p.done} of {p.total}
          </span>
        )}
      </div>
      {p.running ? (
        <>
          <Bar frac={(p.done + p.failed) / Math.max(1, p.total)} label="Getting your plan ready" />
          <ul className="prep-now" aria-live="polite">
            {p.now.map((x) => (
              <li key={x.id} className="clamp1">
                <span className="prep-spin" aria-hidden /> {x.title}
              </li>
            ))}
          </ul>
          <div className="prep-row">
            <p className="small muted">Start studying, {me} keeps writing in the background. Keep the app open.</p>
            <button type="button" className="ghost small" onClick={stopPrep}>
              Stop
            </button>
          </div>
        </>
      ) : (
        <>
          {p.error && (
            <p className="notice small prep-err" role="alert">
              {p.error} {p.done > 0 && `The ${p.done === 1 ? 'one' : p.done} already made ${p.done === 1 ? 'is' : 'are'} saved.`}
            </p>
          )}
          {!items.length ? (
            <div className="prep-row">
              <p className="prep-ok">✓ Everything in your plan is ready. No more waiting.</p>
              <button type="button" className="ghost small" onClick={clearPrep}>
                OK
              </button>
            </div>
          ) : (
            <>
              <p className="small">
                {me} can write {countText(items)} now, so each one opens straight away when you get to it.
                {p.finished && p.failed > 0 && ` ${p.failed} didn’t work last time.`}
              </p>
              <div className="prep-go">
                {today.length > 0 && today.length < items.length && (
                  <button type="button" onClick={() => run(today)}>
                    Today’s ({today.length})
                  </button>
                )}
                <button type="button" className={today.length > 0 && today.length < items.length ? 'secondary' : ''} onClick={() => run(items)}>
                  {p.error || p.done > 0 ? 'The rest' : 'Everything'} ({items.length})
                </button>
              </div>
              <p className="small muted">Uses your Claude plan, the same as opening each one yourself would.</p>
            </>
          )}
        </>
      )}
    </section>
  )
}

/** Home: how far she's got while she's writing, else a nudge when today's things aren't made yet. */
export function PrepLine({ plan, data }: { plan: Plan; data: PrepSource }) {
  const p = usePrep()
  const me = nameOf(useSettings())
  const today = useMemo(() => prepItems(plan, data).filter((x) => x.day === plan.days[0]?.key), [plan, data])
  if (p.running)
    return (
      <Link className="prep-line" to={PLAN_PATH} data-sfx="page">
        <span className="prep-spin" aria-hidden />
        <span className="clamp1">
          {me} is getting things ready · {p.done} of {p.total}
        </span>
      </Link>
    )
  if (today.length < 2) return null
  return (
    <button type="button" className="prep-line" onClick={() => run(today)} title={countText(today)}>
      <span aria-hidden>✎</span>
      <span>Have {me} write today’s {today.length} things now, so nothing makes you wait</span>
    </button>
  )
}
