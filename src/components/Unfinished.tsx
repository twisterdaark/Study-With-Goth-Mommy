import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { type Attempt, db } from '../lib/db'
import { attemptNoun, attemptStatus, useNow } from '../lib/resume'
import { ConfirmButton } from './Confirm'
import './unfinished.css'

/** Practice sets and exams you left before the end: each opens where you stopped, or can be thrown away. */
export function UnfinishedList({ courseId, attempts, title = 'Unfinished', lead }: { courseId: string; attempts: Attempt[]; title?: string; lead?: string }) {
  const now = useNow()
  if (!attempts.length) return null
  return (
    <section className="card uf" aria-label={title}>
      <div className="uf-head">
        <h3 className="uf-h">{title}</h3>
        <span className="uf-count">{attempts.length}</span>
        {lead && <span className="uf-lead">{lead}</span>}
      </div>
      <ul className="uf-list">
        {attempts.map((a, i) => (
          <UnfinishedRow key={a.id} a={a} courseId={courseId} now={now} i={i} />
        ))}
      </ul>
    </section>
  )
}

function UnfinishedRow({ a, courseId, now, i }: { a: Attempt; courseId: string; now: number; i: number }) {
  const st = attemptStatus(a, now)
  const to = `/c/${courseId}/attempt/${a.id}`
  const noun = attemptNoun(a)
  return (
    <li className={`uf-row ${a.mode === 'exam' ? 'is-exam' : 'is-quiz'} ${st.expired ? 'is-late' : ''}`} style={{ animationDelay: `${0.05 * i}s` }}>
      <span className="uf-ring" style={{ '--f': st.frac } as CSSProperties} aria-hidden>
        <span>
          {st.answered}/{st.total}
        </span>
      </span>
      <div className="uf-text">
        <Link className="uf-title" to={to} data-sfx="page">
          {a.title}
        </Link>
        <span className="uf-meta">{st.meta}</span>
      </div>
      <Link className="btn small uf-go" to={to} data-sfx="page" aria-label={`${st.expired ? 'Hand in' : 'Resume'} ${a.title}`}>
        {st.expired ? 'Hand it in' : 'Resume'} <span aria-hidden>▶</span>
      </Link>
      <ConfirmButton
        className="ghost small uf-x"
        ask={`Discard this ${noun}${st.answered ? ` and its ${st.answered} answer${st.answered === 1 ? '' : 's'}` : ''}?`}
        yes="Discard"
        onConfirm={() => db.attempts.delete(a.id)}
        title={`Discard this ${noun}`}
        label={`Discard ${a.title}`}
      >
        ✕
      </ConfirmButton>
    </li>
  )
}
