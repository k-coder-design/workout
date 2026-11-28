import { useState } from 'react'
import { Icon } from '../components/Icon'
import { Confirm, ErrorNote, Page, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { GROUP_LABELS, kindLabel, KIND_HINTS, linkify, siteName } from '../lib/format'
import type { Navigate } from '../navigation'

/** An exercise: name, muscle group, kind, how-to text with tappable links (W10), where it is used. */
export function ExercisePage({
  id,
  back,
  version,
  navigate,
  onBack,
  onChanged
}: {
  id: string
  back: string
  version: number
  navigate: Navigate
  onBack: () => void
  onChanged: () => void
}) {
  const { data: exercise, error } = useLoad(() => api('exercises.get', id), [id, version])
  const action = useAction()
  const [confirmDelete, setConfirmDelete] = useState(false)

  const edit = () => navigate({ type: 'exerciseForm', id })
  return (
    <Page
      back={back}
      onBack={onBack}
      trailing={
        exercise && (
          <button type="button" className="link strong" onClick={edit}>
            Edit
          </button>
        )
      }
    >
      <ErrorNote error={error} />
      {exercise && (
        <>
          <div className="exercise-head">
            <h1>{exercise.name}</h1>
            <div className="tags">
              {exercise.muscleGroup && <span className="tag">{GROUP_LABELS[exercise.muscleGroup]}</span>}
              <span className="tag">{kindLabel(exercise)}</span>
              {exercise.archived && <span className="tag warn">Archived</span>}
            </div>
            <p className="muted small">{KIND_HINTS[exercise.kind]}</p>
          </div>

          <section className="card">
            <span className="label">How to</span>
            {exercise.description ? (
              <p className="description">
                {linkify(exercise.description).map((part, i) =>
                  part.href ? (
                    <a key={i} href={part.href} target="_blank" rel="noreferrer noopener">
                      {part.text}
                    </a>
                  ) : (
                    <span key={i}>{part.text}</span>
                  )
                )}
              </p>
            ) : (
              <p className="muted">No description yet.</p>
            )}
            {exercise.links.map((link) => (
              <a key={link.url} className="link-row" href={link.url} target="_blank" rel="noreferrer noopener">
                <Icon name="link" size={20} />
                <span>{link.title ?? siteName(link.url)}</span>
              </a>
            ))}
            <button type="button" className="link add" onClick={edit}>
              {exercise.description || exercise.links.length > 0 ? 'Edit description and links' : '+ Add description or link'}
            </button>
          </section>

          <section className="card soon">
            <span className="label">History and records</span>
            <p className="muted">Top weight, best set, estimated one-rep max and every past workout appear here once workouts are logged.</p>
          </section>

          <section className="card">
            <span className="label">In plans</span>
            <p className={exercise.usedInPlans.length === 0 ? 'muted' : ''}>{exercise.usedInPlans.length === 0 ? 'Not in any plan' : exercise.usedInPlans.join(', ')}</p>
          </section>

          <div className="page-actions">
            <button
              type="button"
              className="button"
              disabled={action.busy}
              onClick={() => void action.run(() => api('exercises.setArchived', id, !exercise.archived)).then((ok) => ok && onChanged())}
            >
              {exercise.archived ? 'Bring back to the library' : 'Archive'}
            </button>
            {exercise.usedInPlans.length === 0 &&
              (confirmDelete ? (
                <Confirm
                  text={`Delete “${exercise.name}”? This cannot be undone.`}
                  confirm="Delete"
                  busy={action.busy}
                  onCancel={() => setConfirmDelete(false)}
                  onConfirm={() =>
                    void action.run(() => api('exercises.delete', id)).then((ok) => {
                      if (!ok) return
                      onChanged()
                      onBack()
                    })
                  }
                />
              ) : (
                <button type="button" className="button danger-text" onClick={() => setConfirmDelete(true)}>
                  Delete exercise
                </button>
              ))}
            <p className="muted small">
              {exercise.archived
                ? 'Archived exercises are hidden from the library and pickers.'
                : 'Archive hides it from the library and pickers; plans and history keep it.'}
            </p>
          </div>
          <ErrorNote error={action.error} />
        </>
      )}
    </Page>
  )
}
