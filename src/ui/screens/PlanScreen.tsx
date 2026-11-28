import { useState } from 'react'
import type { Plan, PlanDay } from '../../shared/types'
import { Icon } from '../components/Icon'
import { ErrorNote, Segmented, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { plural, targetText } from '../lib/format'
import type { Navigate, PlanSection } from '../navigation'
import { LibraryList } from './LibraryList'

const SECTIONS = [
  { value: 'plan', label: 'Plan' },
  { value: 'library', label: 'Exercise library' }
] as const

/** The Plan tab: the active plan's days in order (W4), or the exercise library. */
export function PlanScreen({
  version,
  section,
  onSection,
  navigate,
  onChanged
}: {
  version: number
  section: PlanSection
  onSection: (section: PlanSection) => void
  navigate: Navigate
  onChanged: () => void
}) {
  return (
    <div className="screen">
      <div className="title-row">
        <h1>Plan</h1>
        {section === 'library' && (
          <button type="button" className="button small" onClick={() => navigate({ type: 'exerciseForm', id: null })}>
            + New exercise
          </button>
        )}
      </div>
      <Segmented options={SECTIONS} value={section} onChange={(value) => value && onSection(value)} label="Section" />
      {section === 'plan' ? <ActivePlan version={version} navigate={navigate} onChanged={onChanged} /> : <LibraryList version={version} navigate={navigate} />}
    </div>
  )
}

function ActivePlan({ version, navigate, onChanged }: { version: number; navigate: Navigate; onChanged: () => void }) {
  const { data: plan, error } = useLoad(() => api('plans.active'), [version])
  const [open, setOpen] = useState<Record<string, boolean>>({})

  if (error) return <ErrorNote error={error} />
  if (plan === undefined) return null
  if (plan === null) {
    return (
      <section className="card empty">
        <h2>No plan yet</h2>
        <p className="muted">
          A plan is a few workout days done in order — Day 1, Day 2, then Day 1 again. Today will suggest the next one.
        </p>
        <button type="button" className="button primary" onClick={() => navigate({ type: 'plan', planId: null })}>
          Create a plan
        </button>
      </section>
    )
  }

  const isOpen = (day: PlanDay) => open[day.id] ?? day.id === plan.nextDayId
  return (
    <>
      <section className="card plan-head">
        <div>
          <span className="plan-name-row">
            <span className="plan-name">{plan.name}</span>
            <span className="badge soft">Active</span>
          </span>
          <span className="muted small">
            {plan.days.length === 0 ? 'No days yet' : `${plural(plan.days.length, 'day')} · done in order, then again from Day 1`}
          </span>
        </div>
        <button type="button" className="button" onClick={() => navigate({ type: 'plan', planId: plan.id })}>
          Edit
        </button>
      </section>
      {plan.note && <p className="muted plan-note">{plan.note}</p>}

      {plan.days.map((day, index) => (
        <DayCard
          key={day.id}
          plan={plan}
          day={day}
          index={index}
          open={isOpen(day)}
          onToggle={() => setOpen((o) => ({ ...o, [day.id]: !isOpen(day) }))}
          navigate={navigate}
          onChanged={onChanged}
        />
      ))}
      <button type="button" className="button dashed" onClick={() => navigate({ type: 'day', planId: plan.id, dayId: null })}>
        + Add day
      </button>
    </>
  )
}

function DayCard({
  plan,
  day,
  index,
  open,
  onToggle,
  navigate,
  onChanged
}: {
  plan: Plan
  day: PlanDay
  index: number
  open: boolean
  onToggle: () => void
  navigate: Navigate
  onChanged: () => void
}) {
  const move = useAction()
  const moveDay = (to: number) => void move.run(() => api('plans.moveDay', day.id, to)).then((ok) => ok && onChanged())
  return (
    <section className="card day">
      <button type="button" className="day-head" aria-expanded={open} onClick={onToggle}>
        <span className="day-text">
          <span className="day-label-row">
            <span className="label">Day {day.number}</span>
            {day.id === plan.nextDayId && plan.days.length > 1 && <span className="badge accent">Next</span>}
          </span>
          <span className="day-name">{day.name}</span>
          <span className="muted small">{day.items.length === 0 ? 'No exercises yet' : plural(day.items.length, 'exercise')}</span>
        </span>
        <span className={`chevron ${open ? 'open' : ''}`}>
          <Icon name="down" size={20} />
        </span>
      </button>
      {open && (
        <div className="day-body">
          {day.note && <p className="muted small day-note">{day.note}</p>}
          {day.items.map((item) => (
            <button key={item.id} type="button" className="item-row" onClick={() => navigate({ type: 'item', planId: plan.id, itemId: item.id })}>
              <span className={`item-name ${item.exercise.archived ? 'archived' : ''}`}>{item.exercise.name}</span>
              <span className={`item-target ${item.targets.sets === null && item.targets.repsMin === null && item.targets.weightKg === null && item.targets.durationS === null ? 'muted' : ''}`}>
                {targetText(item.targets, item.exercise.kind)}
              </span>
            </button>
          ))}
          <button type="button" className="link add" onClick={() => navigate({ type: 'pickExercise', dayId: day.id, dayName: day.name })}>
            + Add exercise
          </button>
          <div className="day-tools">
            <button type="button" className="link" onClick={() => navigate({ type: 'day', planId: plan.id, dayId: day.id })}>
              Rename
            </button>
            <button type="button" className="link" disabled={index === 0 || move.busy} onClick={() => moveDay(index - 1)}>
              Move up
            </button>
            <button type="button" className="link" disabled={index === plan.days.length - 1 || move.busy} onClick={() => moveDay(index + 1)}>
              Move down
            </button>
          </div>
          <ErrorNote error={move.error} />
        </div>
      )}
    </section>
  )
}
