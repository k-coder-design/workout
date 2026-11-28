import { useEffect, useState } from 'react'
import { CARDIO_MACHINES, EXERCISE_KINDS, MUSCLE_GROUPS, type CardioMachine, type Exercise, type ExerciseKind, type MuscleGroup } from '../../shared/types'
import { ErrorNote, Field, Segmented, Sheet, useAction } from '../components/controls'
import { api } from '../lib/client'
import { GROUP_LABELS, KIND_HINTS, KIND_LABELS, MACHINE_LABELS } from '../lib/format'

interface LinkDraft {
  url: string
  title: string
}

/** New or edited exercise: one name in any language (W11), how sets are logged, muscle group, description, links (W10). */
export function ExerciseForm({ id, initialName, onClose, onSaved }: { id: string | null; initialName?: string; onClose: () => void; onSaved: (exercise: Exercise) => void }) {
  const [loaded, setLoaded] = useState(id === null)
  const [name, setName] = useState(initialName?.trim() ?? '')
  const [kind, setKind] = useState<ExerciseKind>('weight')
  const [machine, setMachine] = useState<CardioMachine | null>(null)
  const [group, setGroup] = useState<MuscleGroup | null>(null)
  const [description, setDescription] = useState('')
  const [links, setLinks] = useState<LinkDraft[]>([])
  const save = useAction()

  useEffect(() => {
    if (id === null) return
    void api('exercises.get', id).then((e) => {
      setName(e.name)
      setKind(e.kind)
      setMachine(e.cardioMachine)
      setGroup(e.muscleGroup)
      setDescription(e.description ?? '')
      setLinks(e.links.map((l) => ({ url: l.url, title: l.title ?? '' })))
      setLoaded(true)
    })
  }, [id])

  const submit = () => {
    let saved: Exercise | undefined
    const input = {
      name,
      kind,
      cardioMachine: kind === 'cardio' ? machine : null,
      muscleGroup: kind === 'cardio' && group === null ? ('cardio' as const) : group,
      description,
      links: links.filter((l) => l.url.trim() !== '').map((l) => ({ url: l.url.trim(), title: l.title }))
    }
    void save
      .run(async () => {
        saved = id === null ? await api('exercises.create', input) : await api('exercises.update', id, input)
      })
      .then((ok) => ok && saved && onSaved(saved))
  }

  const setLink = (index: number, patch: Partial<LinkDraft>) => setLinks((list) => list.map((l, i) => (i === index ? { ...l, ...patch } : l)))

  return (
    <Sheet title={id === null ? 'New exercise' : 'Edit exercise'} onClose={onClose} action={{ label: 'Save', onClick: submit, busy: save.busy, disabled: !loaded || name.trim() === '' }}>
      {loaded && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Field label="Name" hint="English or Russian — search finds it either way.">
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoFocus={id === null} enterKeyHint="done" placeholder="Upper block thrust" />
          </Field>

          <div className="field">
            <span className="label">How sets are logged</span>
            <Segmented wrap label="How sets are logged" value={kind} onChange={(value) => value && setKind(value)} options={EXERCISE_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))} />
            <span className="hint">{KIND_HINTS[kind]}</span>
          </div>

          {kind === 'cardio' && (
            <div className="field">
              <span className="label">Machine</span>
              <Segmented wrap label="Machine" value={machine} onChange={setMachine} options={CARDIO_MACHINES.map((m) => ({ value: m, label: MACHINE_LABELS[m] }))} />
            </div>
          )}

          <div className="field">
            <span className="label">Muscle group</span>
            <Segmented wrap clearable label="Muscle group" value={group} onChange={setGroup} options={MUSCLE_GROUPS.map((g) => ({ value: g, label: GROUP_LABELS[g] }))} />
            <span className="hint">Optional. Used for the library filter.</span>
          </div>

          <Field label="How to" hint="Technique notes. Web addresses become tappable.">
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} maxLength={5000} placeholder="Pull up to the chin so that the elbows always point down." />
          </Field>

          <div className="field">
            <span className="label">Links</span>
            {links.map((link, index) => (
              <div key={index} className="link-draft">
                <input type="url" inputMode="url" value={link.url} onChange={(event) => setLink(index, { url: event.target.value })} placeholder="https://…" aria-label={`Link ${index + 1} address`} autoCapitalize="off" autoCorrect="off" />
                <input value={link.title} onChange={(event) => setLink(index, { title: event.target.value })} placeholder="Title (optional)" aria-label={`Link ${index + 1} title`} maxLength={200} />
                <button type="button" className="link danger-text" onClick={() => setLinks((list) => list.filter((_, i) => i !== index))}>
                  Remove
                </button>
              </div>
            ))}
            {links.length < 20 && (
              <button type="button" className="link add" onClick={() => setLinks((list) => [...list, { url: '', title: '' }])}>
                + Add link
              </button>
            )}
          </div>
          <ErrorNote error={save.error} />
        </form>
      )}
    </Sheet>
  )
}
