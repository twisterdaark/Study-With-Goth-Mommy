import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { JobStatus, useJob } from '../components/Job'
import { Markdown } from '../components/Markdown'
import { QuestionCard } from '../components/QuestionCard'
import { createAttempt, finishAttempt, gradeOne, saveProgress } from '../lib/attempts'
import { isAnswered, resumeIndex } from '../lib/resume'
import { type AnswerRecord, type Attempt, db, type Question, QUESTION_TYPE_LABELS } from '../lib/db'
import { isWritten, letter, pct } from '../lib/grading'
import { useSettings } from '../lib/settings'
import { useCountUp } from '../lib/motion'
import { sfx } from '../lib/sfx'
import { line } from '../lib/lines'
import { say } from '../lib/voice'
import { rewardEvent, type Term, useRewards } from '../lib/rewards'
import { type CourseData, useCourse } from './CourseLayout'
import { ConfirmButton } from '../components/Confirm'
import { momentLine, PenanceCard, ResultStamp } from '../components/Rewards'
import { BackToLesson, LearnThis, LessonLink } from '../components/QuizLinks'
import { lessonsToRevisit } from '../lib/crosslink'
import { mistakesOf } from '../lib/review'

/** Key terms near a question (its lesson's, else its unit's, else the course's), for a "write it out" penance. */
function termsFor(data: CourseData, q?: Question): Term[] {
  const own = data.lessons.filter((l) => q?.lessonId && l.id === q.lessonId)
  const unit = data.lessons.filter((l) => q?.unitId && l.unitId === q.unitId)
  for (const ls of [own, unit, data.lessons]) {
    const ts = ls.flatMap((l) => l.keyTerms)
    if (ts.length) return ts.slice(0, 16)
  }
  return []
}

export function AttemptPage() {
  const data = useCourse()
  const { attemptId } = useParams()
  const attempt = data.attempts.find((a) => a.id === attemptId)
  const qmap = useMemo(() => new Map(data.questions.map((q) => [q.id, q])), [data.questions])
  if (!attempt) return <p>Attempt not found.</p>
  if (attempt.finishedAt) return <Results data={data} attempt={attempt} qmap={qmap} />
  return <Runner key={attempt.id} data={data} attempt={attempt} qmap={qmap} />
}

function useCountdown(attempt: Attempt) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!attempt.timeLimit) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [attempt.timeLimit])
  if (!attempt.timeLimit) return null
  return Math.max(0, Math.round((attempt.startedAt + attempt.timeLimit * 1000 - now) / 1000))
}

function clock(s: number) {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`
}

function Runner({ data, attempt, qmap }: { data: CourseData; attempt: Attempt; qmap: Map<string, Question> }) {
  const job = useJob()
  const [answers, setAnswers] = useState<AnswerRecord[]>(attempt.answers)
  // Back where you left off: the question you were on, or the next one you haven't done.
  const [i, setI] = useState(() => resumeIndex(attempt))
  const [flags, setFlags] = useState<Set<number>>(() => new Set(attempt.flags ?? []))
  const left = useCountdown(attempt)
  const isExam = attempt.mode === 'exam'
  const saveTimer = useRef<number | undefined>(undefined)
  const unsaved = useRef<AnswerRecord[] | null>(null)
  const submitted = useRef(false)

  // Pick up grades written by gradeOne (practice) without clobbering typing.
  useEffect(() => {
    setAnswers((cur) => cur.map((a, k) => (attempt.answers[k]?.score != null ? attempt.answers[k] : a)))
  }, [attempt.answers])

  /** Writes answers not saved yet. */
  const flush = useCallback(() => {
    window.clearTimeout(saveTimer.current)
    const next = unsaved.current
    unsaved.current = null
    if (next) void saveProgress(attempt.id, { answers: next })
  }, [attempt.id])
  /** Drops answers not saved yet (they are about to be written another way). */
  const drop = () => {
    window.clearTimeout(saveTimer.current)
    unsaved.current = null
  }

  // Opening it (and each question you move to) counts as being in it: it becomes the thing to carry on with.
  useEffect(() => {
    void saveProgress(attempt.id, { at: i })
  }, [attempt.id, i])

  // Leaving (another page, another tab, closing the app) saves what you typed.
  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && flush()
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
      flush()
    }
  }, [flush])

  const update = (k: number, a: AnswerRecord) => {
    const next = answers.map((x, j) => (j === k ? a : x))
    const picked = answers[k].selected !== a.selected
    setAnswers(next)
    unsaved.current = next
    window.clearTimeout(saveTimer.current)
    // A pick is saved at once; typing is saved once it settles.
    if (picked) flush()
    else saveTimer.current = window.setTimeout(flush, 500)
  }

  const submit = () =>
    job.run(isExam ? 'Marking your exam' : 'Wrapping up', async (opts) => {
      drop()
      const fresh = { ...attempt, answers }
      await finishAttempt(fresh, qmap, data.course, data.materials, opts)
    })

  // Time's up: hand it in.
  useEffect(() => {
    if (left === 0 && !submitted.current) {
      submitted.current = true
      submit()
    }
  })

  const q = qmap.get(attempt.questionIds[i])
  const a = answers[i]
  const answered = isAnswered
  const doneCount = answers.filter(answered).length

  const check = () =>
    job.run(q && isWritten(q) ? 'Marking your answer' : 'Checking', async (opts) => {
      drop()
      await saveProgress(attempt.id, { answers })
      const r = await gradeOne({ ...attempt, answers }, i, q!, data.course, data.materials, opts)
      if (r.score == null) return
      const good = r.score >= 0.7
      if (good) sfx.right()
      else sfx.wrong()
      // Her hearts (or a penance): she folds a streak or punishment line into what she says.
      const m = momentLine(rewardEvent('answer', { right: good, source: 'practice', questionId: q?.id, terms: termsFor(data, q), voice: 'caller' }))
      if (q && isWritten(q) && r.feedback) say(`${Math.round(r.score * 100)} out of 100. ${r.feedback}`, { mood: m?.mood ?? (good ? 'proud' : 'gentle') })
      else say(m?.text ?? line(good ? 'right' : 'wrong'), { mood: m?.mood ?? (good ? 'proud' : 'sad') })
    })

  return (
    <div className="stack runner">
      {attempt.from && (
        <div className="ql-from">
          <BackToLesson data={data} attempt={attempt} />
        </div>
      )}
      <div className="row wrap sticky">
        <strong className="grow">{attempt.title}</strong>
        <span className="muted">
          {doneCount}/{answers.length} answered
        </span>
        {left != null && <span className={`timer ${left < 300 ? 'low' : ''}`}>⏳ {clock(left)}</span>}
        <ConfirmButton
          ask={`${answers.length - doneCount} unanswered. Submit anyway?`}
          yes="Submit"
          skip={answers.length === doneCount}
          onConfirm={() => {
            submitted.current = true
            void submit()
          }}
          disabled={job.busy}
        >
          {isExam ? 'Submit exam' : 'Finish'}
        </ConfirmButton>
      </div>
      <JobStatus job={job} />

      <nav className="qnav" aria-label="Questions">
        {answers.map((x, k) => (
          <button
            key={k}
            className={[k === i && 'current', answered(x) && 'done', flags.has(k) && 'flag', !isExam && x.score != null && (x.score >= 0.999 ? 'good' : 'bad')]
              .filter(Boolean)
              .join(' ')}
            onClick={() => setI(k)}
          >
            {k + 1}
          </button>
        ))}
      </nav>

      {q ? (
        <QuestionCard
          question={q}
          number={i + 1}
          answer={a}
          onChange={(x) => update(i, x)}
          revealed={!isExam && a.score != null}
          onStar={() => db.questions.update(q.id, { starred: !q.starred })}
          extra={!isExam && <LearnThis data={data} question={q} attempt={attempt} strong={a.score != null && a.score < 0.7} />}
        />
      ) : (
        <p className="muted">This question was deleted from the bank.</p>
      )}

      <div className="row">
        <button className="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
          ‹ Back
        </button>
        {isExam && (
          <button
            className="ghost"
            onClick={() => {
              const f = new Set(flags)
              if (f.has(i)) f.delete(i)
              else f.add(i)
              setFlags(f)
              void saveProgress(attempt.id, { flags: [...f].sort((x, y) => x - y) })
            }}
          >
            {flags.has(i) ? 'Unflag' : 'Flag for review'}
          </button>
        )}
        <span className="grow" />
        {!isExam && q && a.score == null && (
          <button onClick={check} disabled={job.busy || !answered(a)}>
            {isWritten(q) ? 'Mark my answer' : 'Check'}
          </button>
        )}
        <button className={!isExam && a.score == null ? 'secondary' : ''} disabled={i === answers.length - 1} onClick={() => setI(i + 1)}>
          Next ›
        </button>
      </div>
    </div>
  )
}

function Results({ data, attempt, qmap }: { data: CourseData; attempt: Attempt; qmap: Map<string, Question> }) {
  const job = useJob()
  const nav = useNavigate()
  const settings = useSettings()
  const rewards = useRewards()
  const ungraded = attempt.answers.some((a) => a.score == null)
  const [onlyMissed, setOnlyMissed] = useState(false)

  const byType = new Map<string, { n: number; sum: number }>()
  const byUnit = new Map<string, { n: number; sum: number }>()
  attempt.answers.forEach((a) => {
    const q = qmap.get(a.questionId)
    if (!q || a.score == null) return
    const t = byType.get(q.type) ?? { n: 0, sum: 0 }
    byType.set(q.type, { n: t.n + 1, sum: t.sum + a.score })
    const uk = q.unitId ?? ''
    const u = byUnit.get(uk) ?? { n: 0, sum: 0 }
    byUnit.set(uk, { n: u.n + 1, sum: u.sum + a.score })
  })
  const missed = attempt.answers.filter((a) => a.score != null && a.score < 0.7).map((a) => a.questionId).filter((id) => qmap.has(id))
  const s = attempt.score
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mood = useMemo(() => (s == null ? '' : line(s >= 0.9 ? 'result90' : s >= 0.7 ? 'result70' : s >= 0.5 ? 'result50' : 'result0')), [s, attempt.id, settings.girl, settings.persona])

  const shown = useCountUp(s)

  // Say the verdict once, when the score lands.
  const spoken = useRef('')
  useEffect(() => {
    if (s == null || spoken.current === attempt.id) return
    spoken.current = attempt.id
    if (s >= 0.7) sfx.success()
    else sfx.soft()
    // Hearts for the result (once per attempt), or a penance for a bad one: her line for it follows the verdict.
    const marked = attempt.answers.filter((a) => a.score != null && qmap.has(a.questionId))
    const out = rewardEvent('attempt', {
      id: attempt.id,
      mode: attempt.mode,
      score: s,
      courseId: data.course.id,
      total: marked.length,
      right: marked.filter((a) => a.score! >= 0.7).map((a) => a.questionId),
      missed,
      finishedAt: attempt.finishedAt ?? undefined,
      title: attempt.title,
      voice: 'caller',
    })
    const m = momentLine(out)
    say([mood ? `${pct(s)}. ${mood}` : `You scored ${pct(s)}.`, m?.text].filter(Boolean).join(' '), {
      mood: m?.mood ?? (s >= 0.9 ? 'happy' : s >= 0.7 ? 'proud' : 'gentle'),
      murmur: s >= 0.7 ? 'pleased' : 'comfort',
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, attempt.id, mood])
  const revisit = useMemo(
    () => lessonsToRevisit(missed.map((id) => qmap.get(id)!).filter(Boolean), data.units, data.lessons),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [missed.join(), data.units, data.lessons],
  )
  const pen = rewards.penance
  const showPenance = !!pen && (pen.kind !== 'redo' || pen.courseId === data.course.id)

  return (
    <div className="stack">
      <JobStatus job={job} />
      {attempt.from && (
        <div className="ql-from">
          <BackToLesson data={data} attempt={attempt} className="secondary" />
        </div>
      )}
      <section className="card score">
        <ResultStamp score={s} />
        <div>
          <div className="big">{pct(shown)}</div>
          {s != null && attempt.mode === 'exam' && <div className="grade">{letter(s)}</div>}
        </div>
        <div className="grow stack">
          <h2>{attempt.title}</h2>
          {mood && <p className="mood">{mood}</p>}
          <div className="row wrap small">
            {[...byType].map(([t, v]) => (
              <span key={t} className="tag">
                {QUESTION_TYPE_LABELS[t as Question['type']]}: {pct(v.sum / v.n)}
              </span>
            ))}
          </div>
          <div className="row wrap small">
            {[...byUnit].map(([u, v]) => {
              const idx = data.units.findIndex((x) => x.id === u)
              return (
                <span key={u} className="tag faint">
                  {idx >= 0 ? `Unit ${idx + 1}` : 'General'}: {pct(v.sum / v.n)}
                </span>
              )
            })}
          </div>
        </div>
      </section>

      {showPenance && <PenanceCard terms={termsFor(data)} />}

      {revisit.length > 0 && (
        <section className="card ql-revisit">
          <h3>Go back over</h3>
          <p className="muted small">The lessons behind what you missed. Open one, then come straight back here.</p>
          <ul>
            {revisit.slice(0, 5).map(({ lesson, n }) => (
              <li key={lesson.id}>
                <LessonLink data={data} lesson={lesson} attempt={attempt} className="secondary" label={<span className="ql-back-t">{lesson.title}</span>} title={`Open “${lesson.title}”`} />
                <span className="ql-n">{n} missed</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {attempt.summary && (
        <section className="card">
          <h3>Feedback on your written answers</h3>
          <Markdown>{attempt.summary}</Markdown>
        </section>
      )}

      <div className="row wrap">
        {ungraded && (
          <button
            onClick={() =>
              job.run('Marking written answers', (opts) => finishAttempt(attempt, qmap, data.course, data.materials, opts))
            }
            disabled={job.busy}
          >
            Grade remaining answers
          </button>
        )}
        {mistakesOf(attempt, qmap).length > 0 && (
          <Link className="btn" to={`/c/${data.course.id}/review?attempt=${attempt.id}`} data-sfx="page">
            Review your mistakes
          </Link>
        )}
        {missed.length > 0 && pen?.fromAttempt !== attempt.id && (
          <button
            onClick={async () => {
              const id = await createAttempt(data.course.id, 'practice', `Redo missed: ${attempt.title}`, missed)
              nav(`/c/${data.course.id}/attempt/${id}`)
            }}
          >
            Practise the {missed.length} I missed
          </button>
        )}
        <label className="check">
          <input type="checkbox" checked={onlyMissed} onChange={(e) => setOnlyMissed(e.target.checked)} /> Show only missed
        </label>
        <span className="grow" />
        <Link className="btn secondary small" to={`/c/${data.course.id}/${attempt.mode === 'exam' ? 'exams' : 'practice'}`}>
          ‹ Back to {attempt.mode === 'exam' ? 'exams' : 'practice'}
        </Link>
      </div>

      {attempt.answers.map((a, k) => {
        const q = qmap.get(a.questionId)
        if (!q) return null
        if (onlyMissed && (a.score == null || a.score >= 0.7)) return null
        return (
          <QuestionCard
            key={a.questionId}
            question={q}
            number={k + 1}
            answer={a}
            revealed
            onStar={() => db.questions.update(q.id, { starred: !q.starred })}
            extra={<LearnThis data={data} question={q} attempt={attempt} strong={a.score != null && a.score < 0.7} />}
          />
        )
      })}
    </div>
  )
}
