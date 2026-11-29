import { useEffect, useState } from 'react'
import { MEASUREMENT_UNITS, type MeasurementUnit } from '../../shared/types'
import { ErrorNote, Field, Segmented, Sheet, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { kg, localToday, num, plural, shortDate } from '../lib/format'
import { measure } from './BodyView'

/**
 * A day's measurements (W38): a field for each shown measurement, filled with that day's values; empty fields are
 * left alone, and emptying a field that had a value clears it. The date can be moved to log a missed day.
 */
export function BodyDaySheet({ date: initial, onClose, onChanged }: { date: string; onClose: () => void; onChanged: () => void }) {
  const today = localToday()
  const [date, setDate] = useState(initial)
  const { data: types } = useLoad(() => api('body.types'), [])
  const { data: day } = useLoad(() => api('body.day', date).then((entries) => ({ date, entries })), [date])
  const [texts, setTexts] = useState<Record<string, string>>({})
  const save = useAction()
  const loaded = day?.date === date ? day.entries : undefined

  // Each date starts from its own values.
  useEffect(() => {
    if (loaded) setTexts(Object.fromEntries(loaded.map((e) => [e.typeId, kg(e.value)])))
  }, [loaded])

  const shown = types?.filter((t) => !t.type.archived || loaded?.some((e) => e.typeId === t.type.id)) ?? []
  const submit = () =>
    void save
      .run(async () => {
        const values = shown.flatMap((t): Array<{ typeId: string; value: number | null }> => {
          const text = texts[t.type.id] ?? ''
          const had = loaded?.some((e) => e.typeId === t.type.id) ?? false
          const value = num(text)
          if (value === null) return had ? [{ typeId: t.type.id, value: null }] : []
          if (Number.isNaN(value)) throw new Error(`${t.type.name}: type a number, like 62.5`)
          return [{ typeId: t.type.id, value }]
        })
        if (values.length > 0) await api('body.saveDay', { date, values })
      })
      .then((ok) => {
        if (!ok) return
        onChanged()
        onClose()
      })

  return (
    <Sheet title={date === today ? 'Today' : shortDate(date)} onClose={onClose} action={{ label: 'Save', onClick: submit, busy: save.busy, disabled: !loaded }}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Field label="Date">
          <input type="date" value={date} max={today} onChange={(event) => event.target.value && setDate(event.target.value)} />
        </Field>
        <div className="body-fields">
          {shown.map((t) => (
            <Field key={t.type.id} label={`${t.type.name}, ${t.type.unit}`}>
              <input
                inputMode="decimal"
                enterKeyHint="done"
                value={texts[t.type.id] ?? ''}
                placeholder={t.latest ? kg(t.latest.value) : ''}
                onChange={(event) => setTexts({ ...texts, [t.type.id]: event.target.value })}
              />
            </Field>
          ))}
        </div>
        <p className="muted small">Fill in only what you measured. Grey numbers are the latest values; empty a field to clear that day's value.</p>
        <ErrorNote error={save.error} />
        <button type="submit" className="button primary wide" disabled={save.busy || !loaded}>
          Save
        </button>
      </form>
    </Sheet>
  )
}

const UNIT_LABELS: Record<MeasurementUnit, string> = { kg: 'kg', cm: 'cm', '%': '%' }

/** A new measurement type, or renaming, changing the unit (while empty) and hiding one (W38). */
export function BodyTypeSheet({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { data: types } = useLoad(() => api('body.types'), [])
  const current = id ? types?.find((t) => t.type.id === id) : undefined
  const [name, setName] = useState('')
  const [unit, setUnit] = useState<MeasurementUnit>('cm')
  const save = useAction()

  useEffect(() => {
    if (!current) return
    setName(current.type.name)
    setUnit(current.type.unit)
  }, [current])

  const done = (ok: boolean) => {
    if (!ok) return
    onChanged()
    onClose()
  }
  const submit = () =>
    void save.run(() => (id ? api('body.updateType', id, { name, unit }) : api('body.createType', { name, unit }))).then(done)
  const toggle = () => void save.run(() => api('body.setTypeArchived', id!, !current!.type.archived)).then(done)
  const locked = (current?.entries ?? 0) > 0

  if (id && !current) return null
  return (
    <Sheet title={id ? current!.type.name : 'New measurement'} onClose={onClose} action={{ label: 'Save', onClick: submit, busy: save.busy }}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Field label="Name">
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="Calf, neck, body fat" autoFocus={!id} />
        </Field>
        <div className="field">
          <span className="label">Unit</span>
          {locked ? (
            <p className="muted small">
              {measure(current!.latest!.value, current!.type.unit)} and {plural(current!.entries - 1, 'other value')} are in {current!.type.unit}, so the unit stays.
            </p>
          ) : (
            <Segmented label="Unit" options={MEASUREMENT_UNITS.map((u) => ({ value: u, label: UNIT_LABELS[u] }))} value={unit} onChange={(next) => next && setUnit(next)} />
          )}
        </div>
        <ErrorNote error={save.error} />
        <button type="submit" className="button primary wide" disabled={save.busy}>
          Save
        </button>
        {current && (
          <button type="button" className="button wide" onClick={toggle} disabled={save.busy}>
            {current.type.archived ? 'Show again' : 'Hide'}
          </button>
        )}
        {current && !current.type.archived && <p className="muted small">Hiding takes it off the list and the day form; its values are kept and come back with it.</p>}
      </form>
    </Sheet>
  )
}
