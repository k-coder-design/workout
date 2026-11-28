import { useEffect, useState } from 'react'
import type { PlanItem, Targets } from '../../shared/types'
import { Confirm, ErrorNote, Field, Sheet, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { kg, kindLabel } from '../lib/format'
import type { Navigate } from '../navigation'

interface Draft {
  sets: string
  repsMin: string
  repsMax: string
  /** Per side for plates (W9), added weight for bodyweight, total otherwise. */
  weight: string
  minutes: string
  seconds: string
  note: string
}

const blank = (value: number | null): string => (value === null ? '' : String(value))

function toDraft(item: PlanItem): Draft {
  const t = item.targets
  const weight = t.weightKg === null ? '' : kg(item.exercise.kind === 'plates' ? t.weightKg / 2 : t.weightKg)
  return {
    sets: blank(t.sets),
    repsMin: blank(t.repsMin),
    repsMax: t.repsMax !== null && t.repsMax !== t.repsMin ? String(t.repsMax) : '',
    weight,
    minutes: t.durationS === null ? '' : String(Math.floor(t.durationS / 60)),
    seconds: t.durationS === null ? '' : String(t.durationS % 60),
    note: item.note ?? ''
  }
}

/** Text from a number field → number or null; "12,5" is read as 12.5. Anything else goes to the core to refuse. */
const num = (text: string): number | null => {
  const clean = text.trim().replace(',', '.')
  return clean === '' ? null : Number(clean)
}

function toTargets(draft: Draft, plates: boolean): Targets {
  const weight = num(draft.weight)
  const minutes = num(draft.minutes)
  const seconds = num(draft.seconds)
  return {
    sets: num(draft.sets),
    repsMin: num(draft.repsMin),
    repsMax: num(draft.repsMax),
    weightKg: weight === null ? null : plates ? weight * 2 : weight,
    durationS: minutes === null && seconds === null ? null : (minutes ?? 0) * 60 + (seconds ?? 0)
  }
}

/** One exercise of a plan day: optional targets (W4), a cue for this plan, its place in the day. */
export function ItemSheet({ planId, itemId, navigate, onClose, onChanged }: { planId: string; itemId: string; navigate: Navigate; onClose: () => void; onChanged: () => void }) {
  const { data: plan, error } = useLoad(() => api('plans.get', planId), [planId])
  const day = plan?.days.find((d) => d.items.some((i) => i.id === itemId))
  const index = day?.items.findIndex((i) => i.id === itemId) ?? -1
  const item = day?.items[index]
  const [draft, setDraft] = useState<Draft | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const save = useAction()

  useEffect(() => {
    if (item && draft === null) setDraft(toDraft(item))
  }, [item, draft])

  const done = (ok: boolean) => {
    if (!ok) return
    onChanged()
    onClose()
  }
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const kind = item?.exercise.kind
  const submit = () => {
    if (!item || !draft) return
    void save.run(() => api('plans.updateItem', itemId, { targets: toTargets(draft, kind === 'plates'), note: draft.note })).then(done)
  }

  return (
    <Sheet title={item?.exercise.name ?? 'Exercise'} onClose={onClose} action={{ label: 'Save', onClick: submit, busy: save.busy, disabled: !draft }}>
      <ErrorNote error={error} />
      {item && draft && day && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <p className="muted small">
            {day.name} · {kindLabel(item.exercise)} · targets are optional; leave empty to use last time’s numbers.
          </p>
          {kind !== 'cardio' && (
            <div className="field-row">
              <Field label="Sets">
                <input inputMode="numeric" value={draft.sets} onChange={(event) => set({ sets: event.target.value })} placeholder="—" />
              </Field>
              {kind !== 'timed' && (
                <>
                  <Field label="Reps">
                    <input inputMode="numeric" value={draft.repsMin} onChange={(event) => set({ repsMin: event.target.value })} placeholder="—" />
                  </Field>
                  <Field label="Up to">
                    <input inputMode="numeric" value={draft.repsMax} onChange={(event) => set({ repsMax: event.target.value })} placeholder="—" />
                  </Field>
                </>
              )}
            </div>
          )}
          {kind !== 'cardio' && (
            <Field
              label={kind === 'plates' ? 'Weight per side, kg' : kind === 'bodyweight' ? 'Added weight, kg' : 'Weight, kg'}
              hint={kind === 'plates' && num(draft.weight) !== null ? `${draft.weight} × 2 = ${kg((num(draft.weight) ?? 0) * 2)} kg total; the bar is not counted` : undefined}
            >
              <input inputMode="decimal" value={draft.weight} onChange={(event) => set({ weight: event.target.value })} placeholder="—" />
            </Field>
          )}
          {(kind === 'timed' || kind === 'cardio') && (
            <div className="field-row">
              <Field label="Minutes">
                <input inputMode="numeric" value={draft.minutes} onChange={(event) => set({ minutes: event.target.value })} placeholder="0" />
              </Field>
              <Field label="Seconds">
                <input inputMode="numeric" value={draft.seconds} onChange={(event) => set({ seconds: event.target.value })} placeholder="0" />
              </Field>
            </div>
          )}
          <Field label="Cue for this plan" hint="Shown while logging this exercise.">
            <input value={draft.note} onChange={(event) => set({ note: event.target.value })} maxLength={500} placeholder="Slow on the way down" />
          </Field>
          <ErrorNote error={save.error} />

          <div className="sheet-tools">
            <button type="button" className="button" onClick={() => navigate({ type: 'exercise', id: item.exercise.id, back: 'Back' })}>
              Open exercise
            </button>
            <div className="tool-pair">
              <button type="button" className="button" disabled={index === 0 || save.busy} onClick={() => void save.run(() => api('plans.moveItem', itemId, index - 1)).then(done)}>
                Move up
              </button>
              <button type="button" className="button" disabled={index === day.items.length - 1 || save.busy} onClick={() => void save.run(() => api('plans.moveItem', itemId, index + 1)).then(done)}>
                Move down
              </button>
            </div>
            {confirmRemove ? (
              <Confirm
                text={`Remove “${item.exercise.name}” from ${day.name}? It stays in the library.`}
                confirm="Remove"
                busy={save.busy}
                onCancel={() => setConfirmRemove(false)}
                onConfirm={() => void save.run(() => api('plans.deleteItem', itemId)).then(done)}
              />
            ) : (
              <button type="button" className="button danger-text" onClick={() => setConfirmRemove(true)}>
                Remove from this day
              </button>
            )}
          </div>
        </form>
      )}
    </Sheet>
  )
}
