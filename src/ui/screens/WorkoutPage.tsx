import { useEffect, useState } from 'react'
import type { Workout, WorkoutExercise } from '../../shared/types'
import { Icon } from '../components/Icon'
import { Stepper } from '../components/Stepper'
import { ErrorNote, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { cardioLine, clock, duration, hasTargets, kg, localToday, MACHINE_SHORT, num, setsLine, setWeight, shortDate, targetText } from '../lib/format'
import type { Navigate } from '../navigation'
import { CardioFields, cardioDraft, cardioInput } from './CardioForm'

/** Where a workout opens: the first exercise not done yet while it is live; the first one when looking back. */
function firstOpen(w: Workout): number {
  if (w.status === 'done') return 0
  const index = w.exercises.findIndex((e) => e.status === 'pending')
  return index === -1 ? Math.max(0, w.exercises.length - 1) : index
}

/**
 * A workout, set by set (W14): one exercise at a time with last time's numbers (W8), the plan's targets,
 * notes for next time, and + / − for the next set. A finished workout opens the same way, to edit.
 */
export function WorkoutPage({ id, version, navigate, onBack, onChanged }: { id: string; version: number; navigate: Navigate; onBack: () => void; onChanged: () => void }) {
  const { data: w, error } = useLoad(() => api('workouts.get', id), [id, version], `workouts.get:${id}`)
  const [index, setIndex] = useState<number | null>(null)
  useEffect(() => {
    if (w && index === null) setIndex(firstOpen(w))
  }, [w, index])

  if (error) {
    return (
      <div className="page-layer">
        <div className="screen">
          <button type="button" className="link back" onClick={onBack}>
            <Icon name="back" size={20} strokeWidth={2.2} /> Back
          </button>
          <ErrorNote error={error} />
        </div>
      </div>
    )
  }
  if (!w) return <div className="page-layer" />

  const count = w.exercises.length
  const i = Math.min(index ?? 0, Math.max(0, count - 1))
  const ex = w.exercises[i]
  const live = w.status === 'in_progress'
  const openDetails = () => navigate({ type: 'workoutDetails', id: w.id, onClosed: onBack })
  const addExercise = () =>
    navigate({
      type: 'pickName',
      mode: 'add',
      workoutId: w.id,
      onDone: (next) => {
        onChanged()
        setIndex(next.exercises.length - 1)
      }
    })

  return (
    <div className="page-layer workout">
      <header className="workout-head">
        <button type="button" className="icon-button quiet" aria-label="Back" onClick={onBack}>
          <Icon name="back" size={24} strokeWidth={2.2} />
        </button>
        <div className="workout-title">
          <span className="workout-name">{w.title}</span>
          <span className="muted small">
            {live && w.startedAt ? (
              <>
                {/* Logging another day (from the Calendar) shows that day too. */}
                {w.date !== localToday() && `${shortDate(w.date)} · `}
                <Elapsed since={w.startedAt} />
              </>
            ) : (
              shortDate(w.date)
            )}
          </span>
        </div>
        <button type="button" className={`button small ${live ? 'primary' : ''}`} onClick={openDetails}>
          {live ? 'Finish' : 'Edit'}
        </button>
      </header>

      <div className="screen workout-body">
        {count === 0 ? (
          <section className="card empty">
            <h2>No exercises yet</h2>
            <p className="muted">Add the first one — type its name; exercises you have are suggested.</p>
            <button type="button" className="button primary" onClick={addExercise}>
              + Add exercise
            </button>
          </section>
        ) : (
          ex && (
            <>
              <button
                type="button"
                className="progress-row"
                aria-label={`Exercise ${i + 1} of ${count}. Show all exercises`}
                onClick={() => navigate({ type: 'workoutExercises', id: w.id, current: i, onPick: setIndex })}
              >
                <span className="segments" aria-hidden="true">
                  {w.exercises.map((e, n) => (
                    <span key={e.id} className={`segment ${n === i ? 'current' : ''} ${e.status}`} />
                  ))}
                </span>
                <span className="muted small">
                  Exercise {i + 1} of {count} <Icon name="down" size={14} />
                </span>
              </button>
              <ExerciseView key={ex.id} workout={w} ex={ex} navigate={navigate} onChanged={onChanged} onJump={setIndex} />
            </>
          )
        )}
      </div>

      {count > 0 && (
        <footer className="workout-foot">
          <button type="button" className="icon-button" aria-label="Previous exercise" disabled={i === 0} onClick={() => setIndex(i - 1)}>
            <Icon name="back" size={20} strokeWidth={2.2} />
          </button>
          <button type="button" className="button" onClick={addExercise}>
            + Exercise
          </button>
          {i < count - 1 ? (
            <button type="button" className="button next" onClick={() => setIndex(i + 1)}>
              <span className="next-text">
                <span className="muted">Next:</span> {w.exercises[i + 1]!.exercise.name}
              </span>
              <Icon name="forward" size={18} strokeWidth={2.2} />
            </button>
          ) : (
            <button type="button" className={`button next ${live ? 'primary' : ''}`} onClick={live ? openDetails : onBack}>
              <span className="next-text">{live ? 'Finish workout' : 'Close'}</span>
            </button>
          )}
        </footer>
      )}
    </div>
  )
}

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return <>{clock((now - Date.parse(since)) / 1000)}</>
}

interface Entry {
  weight: string
  reps: string
  time: string
}

/** The next set starts from the previous set, else last time's set at the same place, else the plan (W8). */
function prefill(ex: WorkoutExercise): { entry: Entry; repsHint: number | null; repsFrom: string } {
  const n = ex.sets.length
  const prev = ex.sets[n - 1]
  const lastSets = ex.last?.sets ?? []
  const lastSet = lastSets[n] ?? lastSets[lastSets.length - 1]
  // A warm-up last time has no reps: take the first counted set instead.
  const lastReps = lastSet?.reps ?? lastSets.find((s) => s.reps !== null)?.reps ?? null
  const kind = ex.exercise.kind
  const total = prev?.weightKg ?? lastSet?.weightKg ?? ex.planned?.weightKg ?? null
  const seconds = prev?.durationS ?? lastSet?.durationS ?? ex.planned?.durationS ?? null
  return {
    entry: {
      weight: total === null ? '' : kg(kind === 'plates' ? total / 2 : total),
      reps: '',
      time: seconds === null ? '' : kind === 'cardio' ? kg(Math.round(seconds / 60)) : String(seconds)
    },
    // Reps stay a hint, never pre-filled: the previous set, else last time, else the plan.
    repsHint: prev?.reps ?? lastReps ?? ex.planned?.repsMin ?? null,
    repsFrom: prev?.reps != null ? `As set ${n}` : lastReps != null ? 'As last time' : 'From the plan'
  }
}

function ExerciseView({
  workout,
  ex,
  navigate,
  onChanged,
  onJump
}: {
  workout: Workout
  ex: WorkoutExercise
  navigate: Navigate
  onChanged: () => void
  onJump: (index: number) => void
}) {
  const kind = ex.exercise.kind
  const save = useAction()
  const act = (action: () => Promise<unknown>) => void save.run(action).then((ok) => ok && onChanged())
  const original = ex.substituteFor ? workout.exercises.find((e) => e.id === ex.substituteFor) : undefined

  return (
    <>
      <section className="card exercise-card">
        <button type="button" className="exercise-title" onClick={() => navigate({ type: 'exercise', id: ex.exercise.id, back: 'Workout' })}>
          {ex.exercise.name}
          <Icon name="forward" size={18} strokeWidth={2.2} />
        </button>
        {(ex.added || original || ex.status === 'skipped') && (
          <span className="tags">
            {ex.added && <span className="tag">Added</span>}
            {original && <span className="tag">Instead of {original.exercise.name}</span>}
            {ex.status === 'skipped' && <span className="tag warn">Skipped</span>}
          </span>
        )}
        {ex.cue && <p className="cue">{ex.cue}</p>}
        {ex.planned && hasTargets(ex.planned) && (
          <div className="info-row">
            <span className="label">Plan</span>
            <span>{targetText(ex.planned, kind)}</span>
          </div>
        )}
        {kind === 'cardio' ? (
          <div className="info-row">
            <span className="label">{ex.lastCardio ? `Last time · ${shortDate(ex.lastCardio.date)}` : 'Last time'}</span>
            <span className={ex.lastCardio ? '' : 'muted'}>{ex.lastCardio ? cardioLine(ex.lastCardio.details) : 'First time — nothing to go by'}</span>
          </div>
        ) : (
          <div className="info-row">
            <span className="label">{ex.last ? `Last time · ${shortDate(ex.last.date)}` : 'Last time'}</span>
            <span className={ex.last ? '' : 'muted'}>{ex.last ? setsLine(ex.last.sets, kind) : 'First time — nothing to go by'}</span>
          </div>
        )}
        {ex.notes.map((note) => {
          // A note written in this workout is for the next one: show it as saved, with a way to take it back.
          const fresh = note.fromWorkoutId === workout.id
          return (
            <div key={note.id} className={`next-note ${fresh ? 'fresh' : ''}`}>
              <span>
                <b>{fresh ? 'For next time:' : 'Note:'}</b> {note.text}
              </span>
              <button type="button" className="link strong" disabled={save.busy} onClick={() => act(() => api('notes.setDone', note.id, true))}>
                {fresh ? 'Remove' : 'Done'}
              </button>
            </div>
          )
        })}
        {ex.comment && (
          <button type="button" className="comment-line" onClick={() => navigate({ type: 'workoutText', mode: 'comment', workoutId: workout.id, workoutExerciseId: ex.id })}>
            “{ex.comment}”
          </button>
        )}
      </section>

      {kind === 'cardio' ? <CardioEntry ex={ex} onChanged={onChanged} /> : <SetsCard workout={workout} ex={ex} navigate={navigate} onChanged={onChanged} />}

      <div className="action-row">
        <button type="button" onClick={() => navigate({ type: 'workoutText', mode: 'comment', workoutId: workout.id, workoutExerciseId: ex.id })}>
          <Icon name="comment" size={22} />
          Comment
        </button>
        <button type="button" onClick={() => navigate({ type: 'workoutText', mode: 'note', workoutId: workout.id, workoutExerciseId: ex.id })}>
          <Icon name="next" size={22} />
          Next time
        </button>
        <button
          type="button"
          onClick={() =>
            navigate({
              type: 'pickName',
              mode: 'swap',
              workoutId: workout.id,
              workoutExerciseId: ex.id,
              onDone: (next) => {
                onChanged()
                // The replacement comes right after the exercise it replaces.
                const replaced = next.exercises.findIndex((e) => e.substituteFor === ex.id)
                if (replaced !== -1) onJump(replaced)
              }
            })
          }>
          <Icon name="swap" size={22} />
          Swap
        </button>
        {ex.added || original ? (
          <button type="button" disabled={save.busy} onClick={() => act(() => api('workouts.removeExercise', ex.id))}>
            <Icon name="close" size={22} />
            Remove
          </button>
        ) : (
          <button
            type="button"
            disabled={save.busy || ex.status === 'skipped' || ex.sets.length > 0 || ex.cardio !== null}
            onClick={() => act(() => api('workouts.setExerciseStatus', ex.id, 'skipped'))}
          >
            <Icon name="close" size={22} />
            Skip
          </button>
        )}
      </div>
    </>
  )
}

/** The sets table and the entry for the next set (+ / −, Done, Not counted). */
function SetsCard({ workout, ex, navigate, onChanged }: { workout: Workout; ex: WorkoutExercise; navigate: Navigate; onChanged: () => void }) {
  const kind = ex.exercise.kind
  const start = prefill(ex)
  const [entry, setEntry] = useState<Entry>(start.entry)
  const save = useAction()
  // A new set (or a deleted one) starts the entry again from the right numbers.
  useEffect(() => setEntry(prefill(ex).entry), [ex.sets.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<Entry>) => setEntry((e) => ({ ...e, ...patch }))
  const weight = num(entry.weight)
  const total = weight === null || Number.isNaN(weight) ? null : kind === 'plates' ? weight * 2 : weight
  const reps = num(entry.reps)
  const time = num(entry.time)
  const timed = kind === 'timed' || kind === 'cardio'
  const seconds = time === null || Number.isNaN(time) ? null : kind === 'cardio' ? Math.round(time * 60) : time
  const ready = timed ? seconds !== null : reps !== null && !Number.isNaN(reps)

  const log = (counted: boolean) =>
    void save
      .run(() =>
        api('workouts.addSet', ex.id, {
          weightKg: kind === 'cardio' ? null : total,
          reps: counted && !timed ? reps : null,
          counted,
          durationS: timed ? seconds : null,
          comment: null
        })
      )
      .then((ok) => ok && onChanged())
  const act = (action: () => Promise<unknown>) => void save.run(action).then((ok) => ok && onChanged())

  return (
      <section className="card sets-card focus">
        {ex.sets.length > 0 && (
          <div className="sets-table" role="table" aria-label="Sets">
            <div className="sets-row head" role="row">
              <span role="columnheader">Set</span>
              <span role="columnheader">{kind === 'plates' ? 'kg / side' : kind === 'bodyweight' ? '+ kg' : kind === 'cardio' ? '' : 'kg'}</span>
              <span role="columnheader">{timed ? 'Time' : 'Reps'}</span>
              <span />
            </div>
            {ex.sets.map((s, n) => (
              <button key={s.id} type="button" role="row" className="sets-row" onClick={() => navigate({ type: 'set', workoutId: workout.id, setId: s.id })}>
                <span className="set-no">{n + 1}</span>
                <span className="set-weight">{kind === 'cardio' ? '' : setWeight(s.weightKg, kind)}</span>
                <span className={s.counted ? 'set-reps' : 'set-reps muted'}>
                  {s.durationS !== null ? duration(s.durationS) : s.counted ? s.reps : 'not counted'}
                </span>
                <span className="set-mark" aria-hidden="true">
                  {s.comment ? '✎' : '✓'}
                </span>
              </button>
            ))}
          </div>
        )}

        {ex.status === 'skipped' ? (
          <div className="skipped-box">
            <p className="muted">Skipped in this workout.</p>
            <button type="button" className="button" disabled={save.busy} onClick={() => act(() => api('workouts.setExerciseStatus', ex.id, 'pending'))}>
              Bring it back
            </button>
          </div>
        ) : (
          <div className="entry">
            <span className="label">Set {ex.sets.length + 1}</span>
            <div className="steppers">
              {kind !== 'cardio' && (
                <Stepper
                  label={kind === 'plates' ? 'Kg per side' : kind === 'bodyweight' ? 'Added kg' : 'Weight, kg'}
                  value={entry.weight}
                  onChange={(value) => set({ weight: value })}
                  step={kind === 'plates' ? 1.25 : 2.5}
                  start={kind === 'plates' ? 10 : 20}
                  max={1000}
                  decimal
                  hint={kind === 'plates' && total !== null ? `= ${kg(total)} kg` : undefined}
                />
              )}
              {timed ? (
                <Stepper
                  label={kind === 'cardio' ? 'Minutes' : 'Seconds'}
                  value={entry.time}
                  onChange={(value) => set({ time: value })}
                  step={kind === 'cardio' ? 5 : 15}
                  start={kind === 'cardio' ? 20 : 60}
                  max={kind === 'cardio' ? 600 : 36000}
                  hint={kind === 'timed' && seconds !== null ? duration(seconds) : undefined}
                />
              ) : (
                <Stepper
                  label="Reps"
                  value={entry.reps}
                  onChange={(value) => set({ reps: value })}
                  step={1}
                  start={start.repsHint ?? 10}
                  max={500}
                  placeholder={start.repsHint === null ? '—' : String(start.repsHint)}
                  hint={start.repsHint === null ? undefined : `${start.repsFrom} · tap +`}
                />
              )}
            </div>
            <div className="entry-actions">
              <button type="button" className="button primary" disabled={!ready || save.busy} onClick={() => log(true)}>
                Done
              </button>
              {!timed && (
                <button type="button" className="button" disabled={save.busy} onClick={() => log(false)}>
                  Not counted
                </button>
              )}
            </div>
          </div>
        )}
        <ErrorNote error={save.error} />
      </section>
  )
}

/**
 * A cardio exercise in a workout (phase 4): its machine's numbers instead of sets. Done saves them; once saved,
 * they can be changed or cleared.
 */
function CardioEntry({ ex, onChanged }: { ex: WorkoutExercise; onChanged: () => void }) {
  const machine = ex.exercise.cardioMachine ?? 'treadmill'
  const [draft, setDraft] = useState(() => cardioDraft(ex.cardio, ex.lastCardio))
  const save = useAction()
  // Saved numbers coming back (or cleared) start the form again from them.
  const savedKey = JSON.stringify(ex.cardio)
  useEffect(() => setDraft(cardioDraft(ex.cardio, ex.lastCardio)), [savedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const act = (action: () => Promise<unknown>) => void save.run(action).then((ok) => ok && onChanged())

  return (
    <section className="card sets-card focus cardio-card">
      {ex.status === 'skipped' ? (
        <div className="skipped-box">
          <p className="muted">Skipped in this workout.</p>
          <button type="button" className="button" disabled={save.busy} onClick={() => act(() => api('workouts.setExerciseStatus', ex.id, 'pending'))}>
            Bring it back
          </button>
        </div>
      ) : (
        <div className="entry">
          <span className="label">{ex.cardio ? `${MACHINE_SHORT[machine]} · saved` : MACHINE_SHORT[machine]}</span>
          <CardioFields machine={machine} draft={draft} last={ex.lastCardio} onChange={setDraft} />
          <div className="entry-actions">
            <button type="button" className="button primary" disabled={save.busy || draft.minutes.trim() === ''} onClick={() => act(() => api('cardio.save', ex.id, cardioInput(draft)))}>
              {ex.cardio ? 'Save changes' : 'Done'}
            </button>
            {ex.cardio && (
              <button type="button" className="button" disabled={save.busy} onClick={() => act(() => api('cardio.clear', ex.id))}>
                Clear
              </button>
            )}
          </div>
        </div>
      )}
      <ErrorNote error={save.error} />
    </section>
  )
}
