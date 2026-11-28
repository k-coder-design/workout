import { useEffect, useState } from 'react'
import { Confirm, ErrorNote, Field, Sheet, useAction } from '../components/controls'
import { api } from '../lib/client'
import { plural } from '../lib/format'

/** A day's name, note and place in the rotation, or deleting it (from the day's ⋯ on the Plan tab). */
export function DaySheet({ planId, dayId, onClose, onChanged }: { planId: string; dayId: string | null; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [info, setInfo] = useState<{ number: number; items: number; days: number } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const save = useAction()

  useEffect(() => {
    void api('plans.get', planId).then((plan) => {
      const day = plan.days.find((d) => d.id === dayId)
      if (day) {
        setName(day.name)
        setNote(day.note ?? '')
        setInfo({ number: day.number, items: day.items.length, days: plan.days.length })
      } else {
        setInfo({ number: plan.days.length + 1, items: 0, days: plan.days.length + 1 })
      }
    })
  }, [planId, dayId])

  const done = (ok: boolean) => {
    if (!ok) return
    onChanged()
    onClose()
  }
  const submit = () => void save.run(() => (dayId === null ? api('plans.addDay', planId, { name, note }) : api('plans.updateDay', dayId, { name, note }))).then(done)

  return (
    <Sheet title={dayId === null ? 'New day' : `Day ${info?.number ?? ''}`} onClose={onClose} action={{ label: dayId === null ? 'Add' : 'Save', onClick: submit, busy: save.busy, disabled: info === null }}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Field label="Name" hint={info ? `Leave empty to call it Day ${info.number}.` : undefined}>
          <input value={name === `Day ${info?.number}` ? '' : name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Top + body" enterKeyHint="done" />
        </Field>
        <Field label="Note">
          <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={2000} placeholder="Optional" />
        </Field>
        <ErrorNote error={save.error} />
        {dayId !== null && info && info.days > 1 && (
          <div className="tool-pair">
            <button type="button" className="button" disabled={info.number === 1 || save.busy} onClick={() => void save.run(() => api('plans.moveDay', dayId, info.number - 2)).then(done)}>
              Move earlier
            </button>
            <button type="button" className="button" disabled={info.number === info.days || save.busy} onClick={() => void save.run(() => api('plans.moveDay', dayId, info.number)).then(done)}>
              Move later
            </button>
          </div>
        )}
        {dayId !== null &&
          (confirmDelete ? (
            <Confirm
              text={`Delete this day${info && info.items > 0 ? ` and its ${plural(info.items, 'exercise')}` : ''}? The exercises stay in your exercises.`}
              confirm="Delete day"
              busy={save.busy}
              onCancel={() => setConfirmDelete(false)}
              onConfirm={() => void save.run(() => api('plans.deleteDay', dayId)).then(done)}
            />
          ) : (
            <button type="button" className="button danger-text" onClick={() => setConfirmDelete(true)}>
              Delete day
            </button>
          ))}
      </form>
    </Sheet>
  )
}
