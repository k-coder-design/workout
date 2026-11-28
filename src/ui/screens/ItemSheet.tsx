import { useEffect, useState } from 'react'
import type { ExerciseKind, PlanItem, Targets } from '../../shared/types'
import { Confirm, ErrorNote, Field, Sheet, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { duration, kg } from '../lib/format'
import type { Navigate } from '../navigation'

interface Draft {
  kind: ExerciseKind
  sets: string
  repsMin: string
  repsMax: string
  /** Per side for plates (W9), added weight for bodyweight, total otherwise. */
  weight: string
  /** Seconds for timed exercises, minutes for cardio. */
  time: string
  note: string
}

const blank = (value: number | null): string => (value === null ? '' : String(value))

function toDraft(item: PlanItem): Draft {
  const t = item.targets
  const kind = item.exercise.kind
  return {
    kind,
    sets: blank(t.sets),
    repsMin: blank(t.repsMin),
    repsMax: t.repsMax !== null && t.repsMax !== t.repsMin ? String(t.repsMax) : '',
    weight: t.weightKg === null ? '' : kg(kind === 'plates' ? t.weightKg / 2 : t.weightKg),
    time: t.durationS === null ? '' : kind === 'cardio' ? kg(t.durationS / 60) : String(t.durationS),
    note: item.note ?? ''
  }
}

/** Text from a number field → number or null; "12,5" is read as 12.5. Anything else goes to the core to refuse. */
const num = (text: string): number | null => {
  const clean = text.trim().replace(',', '.')
  return clean === '' ? null : Number(clean)
}

function toTargets(d: Draft): Targets {
  const weight = num(d.weight)
  const time = num(d.time)
  const strength = d.kind !== 'cardio'
  return {
    sets: strength ? num(d.sets) : null,
    repsMin: strength && d.kind !== 'timed' ? num(d.repsMin) : null,
    repsMax: strength && d.kind !== 'timed' ? num(d.repsMax) : null,
    weightKg: !strength || weight === null ? null : d.kind === 'plates' ? weight * 2 : weight,
    durationS: time === null || (d.kind !== 'timed' && d.kind !== 'cardio') ? null : d.kind === 'cardio' ? Math.round(time * 60) : time
  }
}

const KIND_CHOICES: ReadonlyArray<{ kind: ExerciseKind; label: string }> = [
  { kind: 'weight', label: 'Weight' },
  { kind: 'bodyweight', label: 'Bodyweight' },
  { kind: 'timed', label: 'Timed' }
]

/** One exercise of a plan day (W23): + and − for the optional targets (W4), "Per side × 2", a cue, its place in the day. */
export function ItemSheet({ planId, itemId, navigate, onClose, onChanged }: { planId: string; itemId: string; navigate: Navigate; onClose: () => void; onChanged: () => void }) {
  const { data: plan, error } = useLoad(() => api('plans.get', planId), [planId])
  const day = plan?.days.find((d) => d.items.some((i) => i.id === itemId))
  const index = day?.items.findIndex((i) => i.id === itemId) ?? -1
  const item = day?.items[index]
  const [draft, setDraft] = useState<Draft | null>(null)
  const [more, setMore] = useState(false)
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
  const submit = () => {
    if (!item || !draft) return
    void save
      .run(async () => {
        if (draft.kind !== item.exercise.kind) await api('exercises.setKind', item.exercise.id, draft.kind)
        await api('plans.updateItem', itemId, { targets: toTargets(draft), note: draft.note })
      })
      .then(done)
  }

  /** "Per side × 2" keeps the total: 30 kg becomes 15 per side. */
  const togglePlates = () => {
    if (!draft) return
    const w = num(draft.weight)
    const plates = draft.kind !== 'plates'
    set({ kind: plates ? 'plates' : 'weight', weight: w === null || Number.isNaN(w) ? draft.weight : kg(plates ? w / 2 : w * 2) })
  }

  const kind = draft?.kind
  const weightKind = kind === 'weight' || kind === 'plates'
  const perSide = kind === 'plates' ? num(draft?.weight ?? '') : null

  return (
    <Sheet title={item?.exercise.name ?? 'Exercise'} onClose={onClose} action={{ label: 'Done', onClick: submit, busy: save.busy, disabled: !draft }}>
      <ErrorNote error={error} />
      {item && draft && day && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div>
            <p className="label">
              Day {day.number}
              {day.name !== `Day ${day.number}` ? ` · ${day.name}` : ''}
            </p>
            <p className="muted small">All optional. Empty means “start from last time”.</p>
          </div>

          {kind === 'cardio' ? (
            <div className="steppers">
              <Stepper label="Minutes" value={draft.time} onChange={(time) => set({ time })} step={5} start={20} max={600} />
            </div>
          ) : (
            <div className="steppers">
              <Stepper label="Sets" value={draft.sets} onChange={(sets) => set({ sets })} step={1} start={3} max={20} />
              <Stepper
                label={kind === 'plates' ? 'Kg per side' : kind === 'bodyweight' ? 'Added kg' : 'Weight, kg'}
                value={draft.weight}
                onChange={(weight) => set({ weight })}
                step={kind === 'plates' ? 1.25 : 2.5}
                start={kind === 'plates' ? 10 : 20}
                max={1000}
                decimal
              />
              {kind === 'timed' ? (
                <Stepper label="Seconds" value={draft.time} onChange={(time) => set({ time })} step={15} start={60} max={36000} hint={num(draft.time) ? duration(num(draft.time) ?? 0) : undefined} />
              ) : (
                <>
                  <Stepper label="Reps from" value={draft.repsMin} onChange={(repsMin) => set({ repsMin })} step={1} start={10} max={200} />
                  <Stepper label="Reps to" value={draft.repsMax} onChange={(repsMax) => set({ repsMax })} step={1} start={num(draft.repsMin) ?? 12} max={200} />
                </>
              )}
            </div>
          )}

          {weightKind && (
            <button type="button" className="switch-row" role="switch" aria-checked={kind === 'plates'} onClick={togglePlates}>
              <span className="row-text">
                <span className="switch-title">Per side × 2</span>
                <span className="muted small">
                  {perSide !== null && !Number.isNaN(perSide) ? `${kg(perSide)} × 2 = ${kg(perSide * 2)} kg · the bar is not counted` : 'For the Smith and other plate machines'}
                </span>
              </span>
              <span className={`switch ${kind === 'plates' ? 'on' : ''}`} aria-hidden="true" />
            </button>
          )}

          <Field label="Cue for this plan" hint="Shown while logging this exercise.">
            <input value={draft.note} onChange={(event) => set({ note: event.target.value })} maxLength={500} placeholder="Slow on the way down" />
          </Field>
          <ErrorNote error={save.error} />

          {kind !== 'cardio' && (
            <div className="more-options">
              <button type="button" className="link" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                {more ? 'Fewer options' : 'More options'}
              </button>
              {more && (
                <>
                  <div className="chips" role="radiogroup" aria-label="Logged as">
                    {KIND_CHOICES.map((choice) => {
                      const on = choice.kind === 'weight' ? weightKind : kind === choice.kind
                      return (
                        <button key={choice.kind} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => set({ kind: choice.kind })}>
                          {choice.label}
                        </button>
                      )
                    })}
                  </div>
                  <p className="muted small">How sets are logged — for this exercise in every day it’s in. Cardio is set in the exercise details.</p>
                </>
              )}
            </div>
          )}

          <div className="sheet-tools">
            <button type="button" className="button" onClick={() => navigate({ type: 'exercise', id: item.exercise.id, back: 'Back' })}>
              Exercise details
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
                text={`Remove “${item.exercise.name}” from this day? It stays in your exercises.`}
                confirm="Remove"
                busy={save.busy}
                onCancel={() => setConfirmRemove(false)}
                onConfirm={() => void save.run(() => api('plans.deleteItem', itemId)).then(done)}
              />
            ) : (
              <button type="button" className="button danger-text" onClick={() => setConfirmRemove(true)}>
                Remove from day
              </button>
            )}
          </div>
        </form>
      )}
    </Sheet>
  )
}

/** − [value] +: the value can also be typed. + on an empty value starts from `start`; − below the step empties it. */
function Stepper({
  label,
  value,
  onChange,
  step,
  start,
  max,
  decimal = false,
  hint
}: {
  label: string
  value: string
  onChange: (value: string) => void
  step: number
  start: number
  max: number
  decimal?: boolean
  hint?: string
}) {
  const bump = (direction: 1 | -1) => {
    const current = num(value)
    if (current === null || Number.isNaN(current)) {
      if (direction === 1) onChange(kg(start))
      return
    }
    const next = Math.round((current + direction * step) * 100) / 100
    onChange(next < step / 2 || next <= 0 ? '' : kg(Math.min(max, next)))
  }
  return (
    <div className="stepper">
      <span className="label">{label}</span>
      <div className="stepper-row">
        <button type="button" aria-label={`Less: ${label}`} onClick={() => bump(-1)}>
          −
        </button>
        <input aria-label={label} inputMode={decimal ? 'decimal' : 'numeric'} value={value} onChange={(event) => onChange(event.target.value)} placeholder="—" />
        <button type="button" aria-label={`More: ${label}`} onClick={() => bump(1)}>
          +
        </button>
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}
