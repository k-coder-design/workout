import { ErrorNote, Sheet, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { shortDate } from '../lib/format'
import type { Navigate } from '../navigation'

/**
 * Logging a workout on another day, from the Calendar (phase 5): a plan day, an empty workout or cardio, dated that
 * day. A workout in progress has to be finished first; cardio can always be logged.
 */
export function LogDaySheet({ date, navigate, onClose, onChanged }: { date: string; navigate: Navigate; onClose: () => void; onChanged: () => void }) {
  const { data: plan } = useLoad(() => api('plans.active'), [])
  const { data: current } = useLoad(() => api('workouts.current'), [])
  const start = useAction()

  const begin = (planDayId: string | null) =>
    void start
      .run(async () => {
        const w = await api('workouts.start', { planDayId, date })
        onChanged()
        onClose()
        navigate({ type: 'workout', id: w.id })
      })
  const busy = start.busy || current === undefined || current !== null

  return (
    <Sheet title={`Log for ${shortDate(date)}`} onClose={onClose}>
      {current && (
        <section className="card">
          <p>
            <b>{current.title}</b> is in progress. Finish it before logging another workout — cardio can still be logged.
          </p>
          <button
            type="button"
            className="button"
            onClick={() => {
              onClose()
              navigate({ type: 'workout', id: current.id })
            }}
          >
            Continue {current.title}
          </button>
        </section>
      )}
      <div className="choice-grid">
        {plan?.days.map((d) => (
          <button key={d.id} type="button" className="choice" disabled={busy} onClick={() => begin(d.id)}>
            <b>Day {d.number}</b>
            <span className="muted small">{d.name === `Day ${d.number}` ? 'from the plan' : d.name}</span>
          </button>
        ))}
        <button type="button" className="choice" disabled={busy} onClick={() => begin(null)}>
          <b>Empty</b>
          <span className="muted small">no plan</span>
        </button>
        <button
          type="button"
          className="choice"
          onClick={() => {
            onClose()
            navigate({ type: 'cardio', date })
          }}
        >
          <b>Cardio</b>
          <span className="muted small">on its own</span>
        </button>
      </div>
      <p className="muted small">The workout opens dated {shortDate(date)}: add its sets, then Finish. Logging a plan day moves the plan on only if it's the latest workout of that plan.</p>
      <ErrorNote error={start.error} />
    </Sheet>
  )
}
