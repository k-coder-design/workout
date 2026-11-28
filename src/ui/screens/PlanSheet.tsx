import { useEffect, useState } from 'react'
import { Confirm, ErrorNote, Field, Sheet, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { plural } from '../lib/format'

/** A new plan, or the active plan's name and note — plus switching to another plan and deleting. */
export function PlanSheet({ planId, onClose, onChanged }: { planId: string | null; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { data: plans } = useLoad(() => api('plans.list'), [])
  const save = useAction()

  useEffect(() => {
    if (planId === null) return
    void api('plans.get', planId).then((plan) => {
      setName(plan.name)
      setNote(plan.note ?? '')
    })
  }, [planId])

  const done = (ok: boolean) => {
    if (!ok) return
    onChanged()
    onClose()
  }
  const submit = () => void save.run(() => (planId === null ? api('plans.create', { name, note }) : api('plans.update', planId, { name, note }))).then(done)
  const others = plans?.filter((p) => p.id !== planId) ?? []

  return (
    <Sheet title={planId === null ? 'New plan' : 'Plan'} onClose={onClose} action={{ label: planId === null ? 'Create' : 'Save', onClick: submit, busy: save.busy, disabled: name.trim() === '' }}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Field label="Name">
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoFocus={planId === null} placeholder="Gym plan" enterKeyHint="done" />
        </Field>
        <Field label="Note">
          <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={2000} placeholder="Optional" />
        </Field>
        <ErrorNote error={save.error} />
      </form>

      {planId !== null && (
        <>
          {others.length > 0 && (
            <section className="list-group">
              <h2 className="label">Other plans</h2>
              <div className="card list">
                {others.map((p) => (
                  <div key={p.id} className="list-row static">
                    <span className="list-name">
                      {p.name}
                      <span className="muted small"> · {plural(p.dayCount, 'day')}</span>
                    </span>
                    <button type="button" className="link strong" disabled={save.busy} onClick={() => void save.run(() => api('plans.setActive', p.id)).then(done)}>
                      Make active
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          <div className="sheet-tools">
            <button
              type="button"
              className="button"
              disabled={save.busy}
              onClick={() => void save.run(async () => api('plans.setActive', (await api('plans.create', { name: 'New plan', note: null })).id)).then(done)}
            >
              + Start another plan
            </button>
            <p className="muted small">The new plan becomes active; this one stays under Other plans.</p>
            {confirmDelete ? (
              <Confirm
                text={`Delete “${name}” with all its days? Exercises stay in the library.`}
                confirm="Delete plan"
                busy={save.busy}
                onCancel={() => setConfirmDelete(false)}
                onConfirm={() => void save.run(() => api('plans.delete', planId)).then(done)}
              />
            ) : (
              <button type="button" className="button danger-text" onClick={() => setConfirmDelete(true)}>
                Delete plan
              </button>
            )}
          </div>
        </>
      )}
    </Sheet>
  )
}
