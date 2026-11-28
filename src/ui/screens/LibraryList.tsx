import { useState } from 'react'
import { MUSCLE_GROUPS, type ExerciseSummary, type MuscleGroup } from '../../shared/types'
import { ErrorNote, Segmented, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { GROUP_LABELS, kindLabel } from '../lib/format'
import type { Navigate } from '../navigation'

type GroupKey = MuscleGroup | 'none'

/** The exercise library: search in any language (W11), muscle group filter, grouped by muscle group. */
export function LibraryList({ version, navigate }: { version: number; navigate: Navigate }) {
  const [text, setText] = useState('')
  const [group, setGroup] = useState<MuscleGroup | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const { data: all, error } = useLoad(() => api('exercises.list', { includeArchived: true }), [version], 'exercises.all')
  const { data: found } = useLoad(() => api('exercises.list', { text, muscleGroup: group ?? undefined, includeArchived: true }), [version, text, group], text === '' && group === null ? 'exercises.all' : undefined)

  if (error) return <ErrorNote error={error} />
  if (!all || !found) return null

  const active = all.filter((e) => !e.archived)
  const archived = found.filter((e) => e.archived)
  const visible = found.filter((e) => !e.archived)
  const usedGroups = MUSCLE_GROUPS.filter((g) => active.some((e) => e.muscleGroup === g))

  if (all.length === 0) {
    return (
      <section className="card empty">
        <h2>The library is empty</h2>
        <p className="muted">Add the exercises you do — in English or Russian. Each one can have a description and links to technique videos.</p>
        <button type="button" className="button primary" onClick={() => navigate({ type: 'exerciseForm', id: null })}>
          + New exercise
        </button>
      </section>
    )
  }

  return (
    <>
      <label className="search">
        <span className="visually-hidden">Search exercises</span>
        <input type="search" placeholder="Search in English or Russian" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" />
      </label>
      {usedGroups.length > 1 && (
        <Segmented
          wrap
          clearable
          label="Muscle group"
          value={group}
          onChange={setGroup}
          options={usedGroups.map((g) => ({ value: g, label: GROUP_LABELS[g] }))}
        />
      )}
      {groupRows(visible).map(([key, rows], _, groups) => (
        <section key={key} className="list-group">
          {(groups.length > 1 || key !== 'none') && <h2 className="label">{key === 'none' ? 'Other' : GROUP_LABELS[key]}</h2>}
          <div className="card list">
            {rows.map((exercise) => (
              <ExerciseRow key={exercise.id} exercise={exercise} onOpen={() => navigate({ type: 'exercise', id: exercise.id, back: 'Library' })} />
            ))}
          </div>
        </section>
      ))}
      {visible.length === 0 && (
        <div className="card empty">
          <p className="muted">Nothing found.</p>
          <button type="button" className="button" onClick={() => navigate({ type: 'exerciseForm', id: null, name: text })}>
            Add “{text.trim() || 'new exercise'}”
          </button>
        </div>
      )}
      {archived.length > 0 && (
        <section className="list-group">
          <button type="button" className="link" aria-expanded={showArchived} onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? 'Hide archived' : `Show archived (${archived.length})`}
          </button>
          {showArchived && (
            <div className="card list">
              {archived.map((exercise) => (
                <ExerciseRow key={exercise.id} exercise={exercise} onOpen={() => navigate({ type: 'exercise', id: exercise.id, back: 'Library' })} />
              ))}
            </div>
          )}
        </section>
      )}
    </>
  )
}

export function ExerciseRow({ exercise, onOpen }: { exercise: ExerciseSummary; onOpen: () => void }) {
  return (
    <button type="button" className="list-row" onClick={onOpen}>
      <span className={`list-name ${exercise.archived ? 'archived' : ''}`}>{exercise.name}</span>
      <span className="tag">{kindLabel(exercise)}</span>
    </button>
  )
}

function groupRows(rows: ExerciseSummary[]): Array<[GroupKey, ExerciseSummary[]]> {
  const order: GroupKey[] = [...MUSCLE_GROUPS, 'none']
  return order
    .map((key): [GroupKey, ExerciseSummary[]] => [key, rows.filter((e) => (e.muscleGroup ?? 'none') === key)])
    .filter(([, list]) => list.length > 0)
}
