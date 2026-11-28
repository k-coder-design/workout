import { useState } from 'react'
import { ErrorNote, Sheet, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { kindLabel } from '../lib/format'
import type { Navigate } from '../navigation'

/** Adds an exercise from the library to a plan day — or a new exercise, created on the spot. */
export function PickExercise({ dayId, dayName, navigate, onClose, onChanged }: { dayId: string; dayName: string; navigate: Navigate; onClose: () => void; onChanged: () => void }) {
  const [text, setText] = useState('')
  const { data: found, error } = useLoad(() => api('exercises.list', { text }), [text])
  const add = useAction()

  const addToDay = (exerciseId: string) =>
    void add.run(() => api('plans.addItem', dayId, exerciseId)).then((ok) => {
      if (!ok) return
      onChanged()
      onClose()
    })

  return (
    <Sheet title={`Add to ${dayName}`} onClose={onClose}>
      <label className="search">
        <span className="visually-hidden">Search exercises</span>
        <input type="search" placeholder="Search in English or Russian" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" />
      </label>
      <button type="button" className="button dashed" onClick={() => navigate({ type: 'exerciseForm', id: null, name: text, onSaved: (exercise) => addToDay(exercise.id) })}>
        + New exercise{text.trim() ? ` “${text.trim()}”` : ''}
      </button>
      <ErrorNote error={error ?? add.error} />
      {found && found.length > 0 && (
        <div className="card list">
          {found.map((exercise) => (
            <button key={exercise.id} type="button" className="list-row" disabled={add.busy} onClick={() => addToDay(exercise.id)}>
              <span className="list-name">{exercise.name}</span>
              <span className="tag">{kindLabel(exercise)}</span>
            </button>
          ))}
        </div>
      )}
      {found && found.length === 0 && <p className="muted center">{text.trim() ? 'Nothing found.' : 'The library is empty — add the first exercise.'}</p>}
    </Sheet>
  )
}
