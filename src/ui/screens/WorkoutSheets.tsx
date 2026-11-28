import { useEffect, useState } from 'react'
import { CARDIO_MACHINES, type CardioMachine, type Workout } from '../../shared/types'
import { Stepper } from '../components/Stepper'
import { Confirm, ErrorNote, Field, Sheet, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { cardioLine, duration, kg, kindLabel, MACHINE_SHORT, num, plural, setsLine, shortDate } from '../lib/format'

const useWorkout = (id: string) => useLoad(() => api('workouts.get', id), [id], `workouts.get:${id}`)

/** One logged set: weight, reps, counted or not (W12), a comment; or delete it. */
export function SetSheet({ workoutId, setId, onClose, onChanged }: { workoutId: string; setId: string; onClose: () => void; onChanged: () => void }) {
  const { data: w, error } = useWorkout(workoutId)
  const ex = w?.exercises.find((e) => e.sets.some((s) => s.id === setId))
  const index = ex?.sets.findIndex((s) => s.id === setId) ?? -1
  const original = ex?.sets[index]
  const kind = ex?.exercise.kind
  const [draft, setDraft] = useState<{ weight: string; reps: string; time: string; counted: boolean; comment: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const save = useAction()

  useEffect(() => {
    if (!original || draft !== null) return
    const total = original.weightKg
    setDraft({
      weight: total === null ? '' : kg(kind === 'plates' ? total / 2 : total),
      reps: original.reps === null ? '' : String(original.reps),
      time: original.durationS === null ? '' : kind === 'cardio' ? kg(Math.round(original.durationS / 60)) : String(original.durationS),
      counted: original.counted,
      comment: original.comment ?? ''
    })
  }, [original, draft, kind])

  const done = (ok: boolean) => {
    if (!ok) return
    onChanged()
    onClose()
  }
  const timed = kind === 'timed' || kind === 'cardio'
  const submit = () => {
    if (!draft) return
    const weight = num(draft.weight)
    const time = num(draft.time)
    void save
      .run(() =>
        api('workouts.updateSet', setId, {
          weightKg: kind === 'cardio' || weight === null ? null : kind === 'plates' ? weight * 2 : weight,
          reps: timed ? null : num(draft.reps),
          counted: draft.counted,
          durationS: !timed || time === null ? null : kind === 'cardio' ? Math.round(time * 60) : time,
          comment: draft.comment
        })
      )
      .then(done)
  }

  return (
    <Sheet title={ex ? `${ex.exercise.name} · set ${index + 1}` : 'Set'} onClose={onClose} action={{ label: 'Save', onClick: submit, busy: save.busy, disabled: !draft }}>
      <ErrorNote error={error} />
      {draft && ex && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="steppers">
            {kind !== 'cardio' && (
              <Stepper
                label={kind === 'plates' ? 'Kg per side' : kind === 'bodyweight' ? 'Added kg' : 'Weight, kg'}
                value={draft.weight}
                onChange={(weight) => setDraft({ ...draft, weight })}
                step={kind === 'plates' ? 1.25 : 2.5}
                start={20}
                max={1000}
                decimal
              />
            )}
            {timed ? (
              <Stepper label={kind === 'cardio' ? 'Minutes' : 'Seconds'} value={draft.time} onChange={(time) => setDraft({ ...draft, time })} step={kind === 'cardio' ? 5 : 15} start={60} max={36000} />
            ) : (
              draft.counted && <Stepper label="Reps" value={draft.reps} onChange={(reps) => setDraft({ ...draft, reps })} step={1} start={10} max={500} />
            )}
          </div>
          {!timed && (
            <button type="button" className="switch-row" role="switch" aria-checked={!draft.counted} onClick={() => setDraft({ ...draft, counted: !draft.counted })}>
              <span className="row-text">
                <span className="switch-title">Not counted</span>
                <span className="muted small">Done, but left out of reps, volume and records — a warm-up or a “?”.</span>
              </span>
              <span className={`switch ${draft.counted ? '' : 'on'}`} aria-hidden="true" />
            </button>
          )}
          <Field label="Comment on this set">
            <input value={draft.comment} onChange={(event) => setDraft({ ...draft, comment: event.target.value })} maxLength={500} placeholder="Felt easy, last rep with help…" />
          </Field>
          <ErrorNote error={save.error} />
          {confirmDelete ? (
            <Confirm
              text="Delete this set?"
              confirm="Delete set"
              busy={save.busy}
              onCancel={() => setConfirmDelete(false)}
              onConfirm={() => void save.run(() => api('workouts.deleteSet', setId)).then(done)}
            />
          ) : (
            <button type="button" className="button danger-text" onClick={() => setConfirmDelete(true)}>
              Delete set
            </button>
          )}
        </form>
      )}
    </Sheet>
  )
}

/** A comment on an exercise in this workout, or a note shown the next time it is logged. */
export function WorkoutTextSheet({
  mode,
  workoutId,
  workoutExerciseId,
  onClose,
  onChanged
}: {
  mode: 'comment' | 'note'
  workoutId: string
  workoutExerciseId: string
  onClose: () => void
  onChanged: () => void
}) {
  const { data: w } = useWorkout(workoutId)
  const ex = w?.exercises.find((e) => e.id === workoutExerciseId)
  const [text, setText] = useState<string | null>(null)
  const save = useAction()
  useEffect(() => {
    if (ex && text === null) setText(mode === 'comment' ? (ex.comment ?? '') : '')
  }, [ex, text, mode])

  const submit = () => {
    if (!ex || text === null) return
    void save
      .run(() => (mode === 'comment' ? api('workouts.commentExercise', ex.id, text) : api('notes.add', ex.exercise.id, text, workoutId)))
      .then((ok) => {
        if (!ok) return
        onChanged()
        onClose()
      })
  }

  return (
    <Sheet
      title={mode === 'comment' ? 'Comment' : 'Next time'}
      onClose={onClose}
      action={{ label: 'Save', onClick: submit, busy: save.busy, disabled: text === null || (mode === 'note' && text.trim() === '') }}
    >
      {ex && text !== null && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Field label={ex.exercise.name} hint={mode === 'comment' ? 'About this exercise in this workout.' : `Shown the next time you log ${ex.exercise.name}, until you tick it off.`}>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={4}
              maxLength={mode === 'comment' ? 1000 : 500}
              autoFocus
              placeholder={mode === 'comment' ? 'Shoulder felt tight' : 'Reduce it to 7.5 × 2'}
            />
          </Field>
          <ErrorNote error={save.error} />
        </form>
      )}
    </Sheet>
  )
}

/** Type an exercise name: one you have (suggested) or a new one — added to the workout, or replacing one. */
export function PickNameSheet({
  mode,
  workoutId,
  workoutExerciseId,
  onDone,
  onClose
}: {
  mode: 'add' | 'swap'
  workoutId: string
  workoutExerciseId?: string
  onDone: (workout: Workout) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const { data: found } = useLoad(() => api('exercises.list', { text }), [text])
  const { data: w } = useWorkout(workoutId)
  const replacing = w?.exercises.find((e) => e.id === workoutExerciseId)
  const save = useAction()

  const pick = (name: string) => {
    if (name.trim() === '') return
    let result: Workout | undefined
    void save
      .run(async () => {
        result = mode === 'add' ? await api('workouts.addExerciseByName', workoutId, name) : await api('workouts.swapExercise', workoutExerciseId ?? '', name)
      })
      .then((ok) => {
        if (!ok || !result) return
        onClose()
        onDone(result)
      })
  }
  const addCardio = (machine: CardioMachine) => {
    let result: Workout | undefined
    void save
      .run(async () => {
        result = await api('cardio.addToWorkout', workoutId, machine)
      })
      .then((ok) => {
        if (!ok || !result) return
        onClose()
        onDone(result)
      })
  }
  const exact = found?.some((e) => e.name.toLocaleLowerCase() === text.trim().toLocaleLowerCase())
  // Swapping offers everything but the exercise being replaced.
  const choices = found?.filter((e) => e.id !== replacing?.exercise.id)

  return (
    <Sheet title={mode === 'add' ? 'Add exercise' : `Instead of ${replacing?.exercise.name ?? '…'}`} onClose={onClose}>
      <form
        className="add-row"
        onSubmit={(event) => {
          event.preventDefault()
          pick(text)
        }}
      >
        <label className="add-field">
          <span className="visually-hidden">Exercise name</span>
          <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Exercise name" autoFocus autoComplete="off" enterKeyHint="done" maxLength={120} />
        </label>
        <button type="submit" className={`button ${text.trim() ? 'primary' : ''}`} disabled={text.trim() === '' || save.busy}>
          {mode === 'add' ? 'Add' : 'Swap'}
        </button>
      </form>
      <p className="muted small">
        {mode === 'add' ? 'Not part of the plan: it is marked “Added” and the plan stays as it is.' : 'The new exercise goes right after this one; this one is marked skipped if it has no sets.'}
      </p>
      <ErrorNote error={save.error} />
      {mode === 'add' && text.trim() === '' && (
        <div className="cardio-pick">
          <span className="label">Cardio</span>
          <div className="suggestions">
            {CARDIO_MACHINES.map((m) => (
              <button key={m} type="button" disabled={save.busy} onClick={() => addCardio(m)}>
                {MACHINE_SHORT[m]}
              </button>
            ))}
          </div>
        </div>
      )}
      {choices && choices.length > 0 && (
        <div className="card list">
          {choices.slice(0, 12).map((e) => (
            <button key={e.id} type="button" className="list-row" disabled={save.busy} onClick={() => pick(e.name)}>
              <span className="list-name">{e.name}</span>
              <span className="tag">{kindLabel(e)}</span>
            </button>
          ))}
        </div>
      )}
      {text.trim() !== '' && !exact && <p className="muted small center">“{text.trim()}” is new — it will be added to your exercises.</p>}
    </Sheet>
  )
}

/** Finish a workout, or edit a finished one: title, date (logging a past day), comment; delete. */
export function WorkoutDetailsSheet({ id, onClose, onClosed, onChanged }: { id: string; onClose: () => void; onClosed: () => void; onChanged: () => void }) {
  const { data: w, error } = useWorkout(id)
  const [draft, setDraft] = useState<{ title: string; date: string; comment: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const save = useAction()
  useEffect(() => {
    if (w && draft === null) setDraft({ title: w.title, date: w.date, comment: w.comment ?? '' })
  }, [w, draft])

  const live = w?.status === 'in_progress'
  const leave = () => {
    onChanged()
    onClose()
    onClosed()
  }
  const submit = () => {
    if (!draft || !w) return
    void save
      .run(async () => {
        await api('workouts.update', id, { title: draft.title, date: draft.date, comment: draft.comment })
        if (live) await api('workouts.finish', id)
      })
      .then((ok) => {
        if (!ok) return
        if (live) leave()
        else {
          onChanged()
          onClose()
        }
      })
  }

  const sets = w?.exercises.reduce((n, e) => n + e.sets.length, 0) ?? 0
  const logged = w?.exercises.filter((e) => e.sets.length > 0 || e.cardio !== null).length ?? 0
  const notDone = w?.exercises.filter((e) => e.status === 'pending') ?? []
  // Minutes so far while live; start to finish afterwards.
  const end = w?.finishedAt ? Date.parse(w.finishedAt) : Date.now()
  const minutes = w?.startedAt ? Math.max(1, Math.round((end - Date.parse(w.startedAt)) / 60000)) : null

  return (
    <Sheet title={live ? 'Finish workout' : 'Workout'} onClose={onClose} action={live ? undefined : { label: 'Save', onClick: submit, busy: save.busy, disabled: !draft }}>
      <ErrorNote error={error} />
      {w && draft && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <section className="card focus">
            <span className="label">
              {w.title} · {shortDate(w.date)}
            </span>
            <div className="stats">
              <span className="stat">
                <b>{logged}</b>
                <span className="muted small">{logged === 1 ? 'exercise' : 'exercises'}</span>
              </span>
              <span className="stat">
                <b>{sets}</b>
                <span className="muted small">{sets === 1 ? 'set' : 'sets'}</span>
              </span>
              <span className="stat">
                <b>{minutes ?? '—'}</b>
                <span className="muted small">{minutes === 1 ? 'minute' : 'minutes'}</span>
              </span>
            </div>
            {live && notDone.length > 0 && (
              <p className="muted small">
                Not done: {notDone.map((e) => e.exercise.name).join(', ')}. They stay in the workout as not done.
              </p>
            )}
          </section>
          <Field label="Comment on the workout">
            <textarea value={draft.comment} onChange={(event) => setDraft({ ...draft, comment: event.target.value })} rows={3} maxLength={2000} placeholder="Energy, sleep, how it went" />
          </Field>
          <div className="field-row">
            <Field label="Title">
              <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={80} />
            </Field>
            <Field label="Date">
              <input type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} />
            </Field>
          </div>
          <ErrorNote error={save.error} />
          {live && (
            <button type="submit" className="button primary wide" disabled={save.busy}>
              Finish workout
            </button>
          )}
          {confirmDelete ? (
            <Confirm
              text={`Delete this workout${sets > 0 ? ` and its ${plural(sets, 'set')}` : ''}? This cannot be undone.`}
              confirm="Delete workout"
              busy={save.busy}
              onCancel={() => setConfirmDelete(false)}
              onConfirm={() => void save.run(() => api('workouts.delete', id)).then((ok) => ok && leave())}
            />
          ) : (
            <button type="button" className="button danger-text" onClick={() => setConfirmDelete(true)}>
              Delete workout
            </button>
          )}
        </form>
      )}
    </Sheet>
  )
}

/** All exercises of the workout with what was done; tap one to go to it. */
export function WorkoutExercisesSheet({ id, current, onPick, onClose }: { id: string; current: number; onPick: (index: number) => void; onClose: () => void }) {
  const { data: w } = useWorkout(id)
  return (
    <Sheet title="Exercises" onClose={onClose}>
      {w && (
        <div className="card list">
          {w.exercises.map((e, n) => (
            <button
              key={e.id}
              type="button"
              className="list-row"
              aria-current={n === current ? 'step' : undefined}
              onClick={() => {
                onClose()
                onPick(n)
              }}
            >
              <span className="row-text">
                <span className={`list-name ${n === current ? 'accent-text' : ''}`}>
                  {n + 1}. {e.exercise.name}
                </span>
                <span className="muted small">
                  {e.status === 'skipped' ? 'Skipped' : e.cardio ? cardioLine(e.cardio) : e.sets.length === 0 ? 'Not started' : setsLine(e.sets, e.exercise.kind)}
                </span>
              </span>
              {e.status === 'done' && <span className="tag">Done</span>}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  )
}
