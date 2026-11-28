import { ErrorNote, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { hasTargets, longDate, targetText } from '../lib/format'
import type { Tab } from '../navigation'

/** Today: the next day of the active plan (W4, W23). Starting and logging a workout arrives in phase 3. */
export function TodayScreen({ version, openTab }: { version: number; openTab: (tab: Tab) => void }) {
  const { data: plan, error } = useLoad(() => api('plans.active'), [version])
  const next = plan?.days.find((d) => d.id === plan.nextDayId)
  const after = plan && next && plan.days.length > 1 ? plan.days[next.number % plan.days.length] : undefined

  return (
    <div className="screen">
      <div>
        <p className="label">{longDate(new Date())}</p>
        <h1>Today</h1>
      </div>
      <ErrorNote error={error} />
      {(plan === null || (plan && !next)) && (
        <section className="card empty">
          <h2>Make your plan first</h2>
          <p className="muted">On the Plan tab, add a day and type its exercises. Today will then offer the next day each time.</p>
          <button type="button" className="button primary" onClick={() => openTab('plan')}>
            Go to Plan
          </button>
        </section>
      )}
      {plan && next && (
        <section className="card next-day">
          <span className="day-label-row">
            <span className="label accent-text">
              Next in your plan · Day {next.number} of {plan.days.length}
            </span>
          </span>
          <span className="day-name big">{next.name}</span>
          <span className="muted small">
            {after ? `After it comes Day ${after.number}${after.name !== `Day ${after.number}` ? ` · ${after.name}` : ''}` : 'The same day again next time'}
          </span>
          {next.items.length > 0 ? (
            <div className="day-body flush">
              {next.items.map((item) => (
                <div key={item.id} className="item-row static">
                  <span className="item-name">{item.exercise.name}</span>
                  <span className={`item-target ${hasTargets(item.targets) ? '' : 'muted'}`}>{hasTargets(item.targets) ? targetText(item.targets, item.exercise.kind) : '—'}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No exercises in this day yet.</p>
          )}
          <button type="button" className="button primary wide" disabled>
            Start Day {next.number}
          </button>
          <p className="muted small center">Logging workouts arrives in the next update. Doing a day moves the plan on; skipping a gym day changes nothing.</p>
        </section>
      )}
    </div>
  )
}
