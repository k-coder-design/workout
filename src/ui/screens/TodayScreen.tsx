import { ErrorNote, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { longDate, targetText } from '../lib/format'
import type { PlanSection, Tab } from '../navigation'

/** Today: the next day of the active plan (W4). Starting and logging a workout arrives in phase 3. */
export function TodayScreen({ version, openTab }: { version: number; openTab: (tab: Tab, section?: PlanSection) => void }) {
  const { data: plan, error } = useLoad(() => api('plans.active'), [version])
  const next = plan?.days.find((d) => d.id === plan.nextDayId)

  return (
    <div className="screen">
      <div>
        <p className="label">{longDate(new Date())}</p>
        <h1>Today</h1>
      </div>
      <ErrorNote error={error} />
      {plan === null && (
        <section className="card empty">
          <h2>Set up your plan</h2>
          <p className="muted">Add your exercises and workout days; Today will then suggest the next day each time.</p>
          <button type="button" className="button primary" onClick={() => openTab('plan', 'plan')}>
            Go to Plan
          </button>
        </section>
      )}
      {plan && !next && (
        <section className="card empty">
          <h2>{plan.name} has no days yet</h2>
          <button type="button" className="button primary" onClick={() => openTab('plan', 'plan')}>
            Add a day
          </button>
        </section>
      )}
      {plan && next && (
        <section className="card next-day">
          <span className="day-label-row">
            <span className="label">Next · Day {next.number}</span>
          </span>
          <span className="day-name big">{next.name}</span>
          <span className="muted small">{plan.name}</span>
          {next.items.length > 0 ? (
            <div className="day-body flush">
              {next.items.map((item) => (
                <div key={item.id} className="item-row static">
                  <span className="item-name">{item.exercise.name}</span>
                  <span className="item-target">{targetText(item.targets, item.exercise.kind)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No exercises in this day yet.</p>
          )}
          <button type="button" className="button primary wide" disabled>
            Start workout
          </button>
          <p className="muted small center">Logging workouts arrives in the next update.</p>
        </section>
      )}
    </div>
  )
}
