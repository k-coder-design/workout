import { useEffect, useState } from 'react'
import { ErrorNote, Field, Sheet, useAction } from '../components/controls'
import { api } from '../lib/client'

/** A day's name and note (the day's ⋯ → Edit on the Plan tab); reordering and deleting are in that menu (W30). */
export function DaySheet({ planId, dayId, onClose, onChanged }: { planId: string; dayId: string | null; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [info, setInfo] = useState<{ number: number } | null>(null)
  const save = useAction()

  useEffect(() => {
    void api('plans.get', planId).then((plan) => {
      const day = plan.days.find((d) => d.id === dayId)
      if (day) {
        setName(day.name)
        setNote(day.note ?? '')
        setInfo({ number: day.number })
      } else {
        setInfo({ number: plan.days.length + 1 })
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
      </form>
    </Sheet>
  )
}
