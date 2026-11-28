import { useEffect, useRef, useState } from 'react'
import type { Plan, PlanDay } from '../../shared/types'
import { Icon } from '../components/Icon'
import { Confirm, ContextMenu, ErrorNote, primeCache, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { hasTargets, plural, targetText } from '../lib/format'
import type { Navigate } from '../navigation'
import { ReorderDays } from './ReorderDays'

const HINT_KEY = 'workout.planHintHidden'
const MAX_DAYS = 14

function hintWasHidden(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1'
  } catch {
    return false
  }
}

/** A day still called "Day N" shows an empty name field, so the label isn't repeated. */
const shownName = (day: PlanDay): string => (day.name === `Day ${day.number}` ? '' : day.name)

/**
 * The Plan tab (W23): the active plan on one screen. Days are always open; an exercise is added by typing its
 * name into the day, and its targets are set by tapping it.
 */
export function PlanScreen({ version, navigate, onChanged }: { version: number; navigate: Navigate; onChanged: () => void }) {
  const { data: plan, error } = useLoad(() => api('plans.active'), [version], 'plans.active')
  useEffect(() => {
    if (plan) primeCache(`plans.get:${plan.id}`, plan)
  }, [plan])
  const [menu, setMenu] = useState(false)
  const [hint, setHint] = useState(() => !hintWasHidden())
  const [focusDay, setFocusDay] = useState<string | null>(null)
  const [reordering, setReordering] = useState(false)
  const add = useAction()

  const addDay = () =>
    void add
      .run(async () => {
        const next = await api('plans.addDayToActive', { name: '', note: null })
        setFocusDay(next.days[next.days.length - 1]?.id ?? null)
      })
      .then((ok) => ok && onChanged())
  const hideHint = () => {
    setHint(false)
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {
      // Private mode: the tip simply shows again next time.
    }
  }

  if (error) {
    return (
      <div className="screen">
        <h1>My plan</h1>
        <ErrorNote error={error} />
      </div>
    )
  }
  if (plan === undefined) return <div className="screen" />

  const days = plan?.days ?? []
  if (plan && reordering && days.length > 1) {
    return (
      <div className="screen">
        <div className="title-block">
          <h1>Reorder days</h1>
          <p className="muted small">{plan.name}</p>
        </div>
        <ReorderDays plan={plan} onDone={() => setReordering(false)} onChanged={onChanged} />
      </div>
    )
  }
  return (
    <div className="screen">
      <div className="title-row">
        <div className="title-block">
          <h1>{plan?.name ?? 'My plan'}</h1>
          <p className="muted small">{days.length === 0 ? 'Empty — start with Day 1' : `${plural(days.length, 'day')}, done in turn`}</p>
        </div>
        {plan && (
          <div className="menu-wrap">
            <button type="button" className="icon-button" aria-label="Plan menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <Icon name="more" size={22} strokeWidth={3} />
            </button>
            {menu && (
              <>
                <div className="menu-backdrop" onClick={() => setMenu(false)} />
                <div className="menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false)
                      navigate({ type: 'plan', planId: plan.id })
                    }}
                  >
                    Rename, switch or start a plan
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false)
                      navigate({ type: 'library', back: 'Plan' })
                    }}
                  >
                    Exercise library
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {days.length === 0 ? (
        <section className="card start focus">
          <h2>Make your plan in two steps</h2>
          <div className="start-step">
            <span className="step-no">1</span>
            <p>
              <b>Add a day</b> — one for each workout you rotate, like “Top + body” and “Legs”.
            </p>
          </div>
          <div className="start-step">
            <span className="step-no">2</span>
            <p>
              <b>Add exercises to the day</b> — type a name and press Add. Weights can wait.
            </p>
          </div>
          <button type="button" className="button primary wide" disabled={add.busy} onClick={addDay}>
            + Add Day 1
          </button>
        </section>
      ) : (
        hint && (
          <section className="tip">
            <div>
              <b>How your plan works</b>
              <p>
                Day 1 → Day 2 → Day 1 again. <b>Today</b> offers the next day. Tap an exercise to set weight, sets and reps. Everything saves as you go.
              </p>
            </div>
            <button type="button" className="link strong" onClick={hideHint}>
              Got it
            </button>
          </section>
        )
      )}

      {plan &&
        days.map((day) => (
          <DayCard key={day.id} plan={plan} day={day} autoFocus={day.id === focusDay} navigate={navigate} onReorder={() => setReordering(true)} onChanged={onChanged} />
        ))}

      {days.length > 0 && (
        <button type="button" className="button dashed" disabled={add.busy || days.length >= MAX_DAYS} onClick={addDay}>
          + Add Day {days.length + 1}
        </button>
      )}
      <ErrorNote error={add.error} />
    </div>
  )
}

function DayCard({
  plan,
  day,
  autoFocus,
  navigate,
  onReorder,
  onChanged
}: {
  plan: Plan
  day: PlanDay
  autoFocus: boolean
  navigate: Navigate
  onReorder: () => void
  onChanged: () => void
}) {
  const [name, setName] = useState(shownName(day))
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const rename = useAction()
  const remove = useAction()
  useEffect(() => setName(shownName(day)), [day])

  const saveName = () => {
    if (name.trim() === shownName(day)) return
    void rename.run(() => api('plans.updateDay', day.id, { name, note: day.note })).then((ok) => ok && onChanged())
  }

  return (
    <section className={`card day ${day.id === plan.nextDayId ? 'focus' : ''}`}>
      <div className="day-top">
        <span className="day-label-row">
          <span className="label">Day {day.number}</span>
          {day.id === plan.nextDayId && plan.days.length > 1 && <span className="badge accent">Next</span>}
        </span>
        <button
          type="button"
          className="icon-button quiet"
          aria-label={`Day ${day.number} options`}
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(event) => setMenu(event.currentTarget)}
        >
          <Icon name="more" size={20} strokeWidth={3} />
        </button>
        {menu && (
          <ContextMenu
            anchor={menu}
            label={`Day ${day.number} options`}
            onClose={() => setMenu(null)}
            items={[
              { label: 'Edit name and note', onClick: () => navigate({ type: 'day', planId: plan.id, dayId: day.id }) },
              ...(plan.days.length > 1 ? [{ label: 'Reorder days', onClick: onReorder }] : []),
              { label: 'Delete day', danger: true, onClick: () => setConfirmDelete(true) }
            ]}
          />
        )}
      </div>
      {confirmDelete && (
        <Confirm
          text={`Delete day ${day.number}${day.items.length > 0 ? ` and its ${plural(day.items.length, 'exercise')}` : ''}? The exercises stay in your library.`}
          confirm="Delete day"
          busy={remove.busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void remove.run(() => api('plans.deleteDay', day.id)).then((ok) => ok && onChanged())}
        />
      )}
      <ErrorNote error={remove.error} />
      <label className="day-name-field">
        <span className="visually-hidden">Name of day {day.number}</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={saveName}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          placeholder="Name it, e.g. Top + body"
          maxLength={80}
          enterKeyHint="done"
          autoFocus={autoFocus}
        />
      </label>
      {day.note && (
        <button type="button" className="day-note" aria-label={`Note: ${day.note}. Edit`} onClick={() => navigate({ type: 'day', planId: plan.id, dayId: day.id })}>
          {day.note}
        </button>
      )}
      <ErrorNote error={rename.error} />
      {day.items.map((item) => (
        <button key={item.id} type="button" className="item-row" onClick={() => navigate({ type: 'item', planId: plan.id, itemId: item.id })}>
          <span className={`item-name ${item.exercise.archived ? 'archived' : ''}`}>{item.exercise.name}</span>
          {hasTargets(item.targets) ? (
            <span className="item-target">{targetText(item.targets, item.exercise.kind)}</span>
          ) : (
            <span className="item-target muted">Set weight ›</span>
          )}
        </button>
      ))}
      <AddExercise day={day} onChanged={onChanged} />
    </section>
  )
}

/** "Exercise name" + Add: an exercise from the library or a new one (W23); names used before show as chips. */
function AddExercise({ day, onChanged }: { day: PlanDay; onChanged: () => void }) {
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { data: found } = useLoad(() => (text.trim() === '' ? Promise.resolve([]) : api('exercises.list', { text })), [text])
  const add = useAction()
  const inDay = new Set(day.items.map((i) => i.exercise.id))
  const chips = (found ?? []).filter((e) => !inDay.has(e.id)).slice(0, 4)

  const submit = (name: string) => {
    if (name.trim() === '') return
    void add.run(() => api('plans.addItemByName', day.id, name)).then((ok) => {
      if (!ok) return
      setText('')
      onChanged()
      input.current?.focus()
    })
  }

  return (
    <div className="add-exercise">
      <form
        className="add-row"
        onSubmit={(event) => {
          event.preventDefault()
          submit(text)
        }}
      >
        <label className="add-field">
          <span className="visually-hidden">Add an exercise to day {day.number}</span>
          <input
            ref={input}
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              add.clear()
            }}
            placeholder="Exercise name"
            maxLength={120}
            autoComplete="off"
            enterKeyHint="done"
          />
        </label>
        <button type="submit" className={`button ${text.trim() ? 'primary' : ''}`} disabled={text.trim() === '' || add.busy}>
          Add
        </button>
      </form>
      {chips.length > 0 && (
        <div className="suggestions" aria-label="Exercises you have">
          {chips.map((exercise) => (
            <button key={exercise.id} type="button" disabled={add.busy} onClick={() => submit(exercise.name)}>
              {exercise.name}
            </button>
          ))}
        </div>
      )}
      <ErrorNote error={add.error} />
    </div>
  )
}
