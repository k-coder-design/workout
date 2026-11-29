import { useState } from 'react'
import type { BodyTypeSummary, MeasurementEntry, MeasurementUnit } from '../../shared/types'
import { Icon } from '../components/Icon'
import { MetricChart } from '../components/MetricChart'
import { ErrorNote, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { kg, localToday, plural, shortDate, signed } from '../lib/format'
import type { Navigate } from '../navigation'

/** "62.6 kg", "70 cm", "18%". */
export const measure = (value: number, unit: MeasurementUnit): string => (unit === '%' ? `${kg(value)}%` : `${kg(value)} ${unit}`)

/** "−0.6 kg since 2 Nov", or how many values there are when it can't say. */
function sinceFirst(t: BodyTypeSummary): string {
  if (!t.first || !t.latest) return 'Nothing yet'
  if (t.entries === 1) return `1 entry · ${shortDate(t.latest.date)}`
  return `${signed(t.latest.value - t.first.value, (v) => measure(v, t.type.unit))} since ${shortDate(t.first.date)}`
}

/**
 * Body (phase 7, the round 2 Body screen, W38): one measurement at a time in the gradient block with its chart of the
 * last 12 entries; below, every measurement with its latest value and change since the first; adding a day's values
 * and new measurement types. Shown under Progress → Body and on More → Body.
 */
export function BodyView({ version, navigate }: { version: number; navigate: Navigate }) {
  const today = localToday()
  const { data: types, error } = useLoad(() => api('body.types'), [version], 'body.types')
  const [typeId, setTypeId] = useState<string | null>(null)
  const visible = types?.filter((t) => !t.type.archived) ?? []
  const hidden = types?.filter((t) => t.type.archived) ?? []
  // The chosen one, else the first with values, else the first.
  const selected = visible.find((t) => t.type.id === typeId) ?? visible.find((t) => t.entries > 0) ?? visible[0]
  const { data: loaded } = useLoad(
    () => (selected ? api('body.entries', selected.type.id).then((entries) => ({ typeId: selected.type.id, entries })) : Promise.resolve(null)),
    [selected?.type.id, version]
  )
  const entries = loaded && selected && loaded.typeId === selected.type.id ? loaded.entries : undefined
  const loggedToday = visible.some((t) => t.latest?.date === today)

  if (error) return <ErrorNote error={error} />
  if (!types) return null

  return (
    <>
      <button type="button" className="button wide" onClick={() => navigate({ type: 'bodyDay', date: today })}>
        {loggedToday ? "Edit today's measurements" : '+ Add today'}
      </button>

      {selected && entries && entries.length > 0 && (
        <MetricChart<MeasurementEntry>
          key={selected.type.id}
          points={entries}
          metrics={[{ id: 'value', label: selected.type.name, get: (e) => e.value, show: (v) => measure(v, selected.type.unit) }]}
          keyOf={(e) => e.id}
          detail={() => 'Tap the list below to change a day'}
          unit={['entry', 'entries']}
          onOpen={(e) => navigate({ type: 'bodyDay', date: e.date })}
        />
      )}
      {selected && entries && entries.length === 0 && (
        <section className="card focus">
          <span className="label">{selected.type.name}</span>
          <p>No values yet. Add one and its chart starts here.</p>
        </section>
      )}

      <section className="card list body-types" aria-label="Measurements">
        {visible.map((t) => (
          <div key={t.type.id} className={`list-row body-type ${t.type.id === selected?.type.id ? 'on' : ''}`}>
            <button type="button" className="row-main" aria-pressed={t.type.id === selected?.type.id} onClick={() => setTypeId(t.type.id)}>
              <span className="list-name">{t.type.name}</span>
              <span className="record-value">
                <b>{t.latest ? measure(t.latest.value, t.type.unit) : '—'}</b>
                <span className="muted small">{sinceFirst(t)}</span>
              </span>
            </button>
            <button type="button" className="icon-button quiet" aria-label={`Edit ${t.type.name}`} onClick={() => navigate({ type: 'bodyType', id: t.type.id })}>
              <Icon name="more" size={20} strokeWidth={2.6} />
            </button>
          </div>
        ))}
      </section>
      <button type="button" className="button wide" onClick={() => navigate({ type: 'bodyType', id: null })}>
        + Add a measurement type
      </button>

      {hidden.length > 0 && (
        <details className="card hidden-types">
          <summary>Hidden · {plural(hidden.length, 'measurement')}</summary>
          {hidden.map((t) => (
            <button key={t.type.id} type="button" className="list-row" onClick={() => navigate({ type: 'bodyType', id: t.type.id })}>
              <span className="list-name">{t.type.name}</span>
              <span className="muted small">{t.entries > 0 ? plural(t.entries, 'entry', 'entries') + ' kept' : 'no values'}</span>
            </button>
          ))}
        </details>
      )}
    </>
  )
}
