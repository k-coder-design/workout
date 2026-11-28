import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Plan } from '../../shared/types'
import { Icon } from '../components/Icon'
import { ErrorNote, useAction } from '../components/controls'
import { api } from '../lib/client'
import { plural } from '../lib/format'

/** Rows are one height, so a finger's travel maps straight to a place in the list. Keep in step with styles.css. */
const ROW = 64
const GAP = 8
const STEP = ROW + GAP

type Drag = { id: string; from: number; startY: number; dy: number }

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value))

/**
 * Reordering days on the Plan tab (W30), opened from a day's ⋯ → Reorder days. Each day is a short row: drag it
 * up or down and the others make room; the order saves when the finger lifts. Arrow keys move a focused row.
 */
export function ReorderDays({ plan, onDone, onChanged }: { plan: Plan; onDone: () => void; onChanged: () => void }) {
  const saved = plan.days.map((d) => d.id)
  const [order, setOrder] = useState(saved)
  const [drag, setDrag] = useState<Drag | null>(null)
  const move = useAction()
  const savedKey = saved.join()
  useEffect(() => setOrder(savedKey.split(',')), [savedKey])
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => done.current?.focus({ preventScroll: true }), [])

  const byId = new Map(plan.days.map((d) => [d.id, d]))
  const last = order.length - 1
  const target = drag ? clamp(Math.round(drag.from + drag.dy / STEP), 0, last) : -1

  const commit = (id: string, from: number, to: number) => {
    if (from === to) return
    const next = order.filter((other) => other !== id)
    next.splice(to, 0, id)
    setOrder(next)
    void move.run(() => api('plans.moveDay', id, to)).then((ok) => {
      if (!ok) setOrder(saved)
      onChanged()
    })
  }

  /** Where row `index` sits while another row is dragged across it: moved up or down by one place, or not at all. */
  const shift = (index: number): number => {
    if (!drag || index === drag.from) return 0
    if (drag.from < target && index > drag.from && index <= target) return -1
    if (drag.from > target && index < drag.from && index >= target) return 1
    return 0
  }

  const down = (event: PointerEvent<HTMLLIElement>, id: string, index: number) => {
    if (move.busy || drag) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ id, from: index, startY: event.clientY, dy: 0 })
  }
  const moveTo = (event: PointerEvent<HTMLLIElement>, id: string) => {
    if (drag?.id !== id) return
    setDrag({ ...drag, dy: event.clientY - drag.startY })
  }
  const up = (id: string, cancelled: boolean) => {
    if (drag?.id !== id) return
    if (!cancelled) commit(id, drag.from, target)
    setDrag(null)
  }
  const key = (event: KeyboardEvent<HTMLLIElement>, id: string, index: number) => {
    if (move.busy) return
    if (event.key === 'ArrowUp' && index > 0) commit(id, index, index - 1)
    else if (event.key === 'ArrowDown' && index < last) commit(id, index, index + 1)
    else return
    event.preventDefault()
  }

  return (
    <>
      <div className="reorder-head">
        <p className="muted">Drag days into the order you do them. Today offers the day after the last one you did.</p>
        <button ref={done} type="button" className="button primary" onClick={onDone}>
          Done
        </button>
      </div>
      <ol className={`reorder ${drag ? 'dragging' : ''}`} aria-label="Days in order">
        {order.map((id, index) => {
          const day = byId.get(id)
          if (!day) return null
          const dragged = drag?.id === id
          const place = dragged ? target : index + shift(index)
          const y = dragged ? clamp(drag.dy, -drag.from * STEP, (last - drag.from) * STEP) : shift(index) * STEP
          const named = day.name !== `Day ${day.number}`
          return (
            <li
              key={id}
              className={`reorder-row ${dragged ? 'lifted' : ''} ${id === plan.nextDayId ? 'focus' : ''}`}
              style={{ transform: `translateY(${y}px)` }}
              tabIndex={0}
              aria-label={`Day ${place + 1}${named ? `, ${day.name}` : ''}. Arrow keys move it.`}
              onPointerDown={(event) => down(event, id, index)}
              onPointerMove={(event) => moveTo(event, id)}
              onPointerUp={() => up(id, false)}
              onPointerCancel={() => up(id, true)}
              onKeyDown={(event) => key(event, id, index)}
            >
              <span className="reorder-grip">
                <Icon name="grip" size={22} strokeWidth={3.2} />
              </span>
              <span className="reorder-text">
                <span className="day-label-row">
                  <span className="label">Day {place + 1}</span>
                  {id === plan.nextDayId && order.length > 1 && <span className="badge accent">Next</span>}
                </span>
                <span className="reorder-name">
                  {named ? day.name : <span className="muted">No name</span>}
                  <span className="muted"> · {day.items.length === 0 ? 'empty' : plural(day.items.length, 'exercise')}</span>
                </span>
              </span>
            </li>
          )
        })}
      </ol>
      <ErrorNote error={move.error} />
    </>
  )
}
