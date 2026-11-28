import type { PlanDay } from '../../shared/types'
import { Icon } from '../components/Icon'
import { ErrorNote, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { ago, cardioLine, hasTargets, localToday, longDate, MACHINE_SHORT, plural, shortDate, targetText } from '../lib/format'
import type { Navigate, Tab } from '../navigation'

const dayLabel = (day: PlanDay): string => (day.name === `Day ${day.number}` ? day.name : `Day ${day.number} · ${day.name}`)

/** Today: the workout in progress, or the next day of the plan (W4) and anything else; then recent workouts. */
export function TodayScreen({ version, openTab, navigate, onChanged }: { version: number; openTab: (tab: Tab) => void; navigate: Navigate; onChanged: () => void }) {
  const { data: current, error: currentError } = useLoad(() => api('workouts.current'), [version], 'workouts.current')
  const { data: plan, error } = useLoad(() => api('plans.active'), [version], 'plans.active')
  const { data: recent } = useLoad(() => api('workouts.recent', 6), [version], 'workouts.recent')
  const start = useAction()

  const next = plan?.days.find((d) => d.id === plan.nextDayId)
  const after = plan && next && plan.days.length > 1 ? plan.days[next.number % plan.days.length] : undefined
  const begin = (planDayId: string | null) => {
    let id = ''
    void start
      .run(async () => {
        id = (await api('workouts.start', { planDayId, date: localToday() })).id
      })
      .then((ok) => {
        if (!ok) return
        onChanged()
        navigate({ type: 'workout', id })
      })
  }
  const past = recent?.filter((w) => w.status === 'done') ?? []

  return (
    <div className="screen">
      <div>
        <p className="label">{longDate(new Date())}</p>
        <h1>Today</h1>
      </div>
      <ErrorNote error={currentError ?? error ?? start.error} />

      {current ? (
        <section className="card next-day focus">
          <span className="label accent-text">Workout in progress</span>
          <span className="day-name big">{current.title}</span>
          <span className="muted small">
            {plural(current.exercises.reduce((n, e) => n + e.sets.length, 0), 'set')} so far
            {current.startedAt ? ` · started ${ago(current.startedAt)}` : ''}
          </span>
          <button type="button" className="button primary wide" onClick={() => navigate({ type: 'workout', id: current.id })}>
            Continue
          </button>
        </section>
      ) : (
        current === null && (
          <>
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
              <section className="card next-day focus">
                <span className="label accent-text">
                  Next in your plan · Day {next.number} of {plan.days.length}
                </span>
                <span className="day-name big">{next.name}</span>
                {next.note && <span className="day-note clamped">{next.note}</span>}
                <span className="muted small">
                  {after ? `After it comes ${dayLabel(after)}` : 'The same day again next time'}
                </span>
                {next.items.length > 0 ? (
                  <div className="day-body flush">
                    {next.items.map((item) => (
                      <div key={item.id} className="item-row static">
                        <span className="item-name">{item.exercise.name}</span>
                        <span className={`item-target ${hasTargets(item.targets) ? '' : 'muted'}`}>
                          {hasTargets(item.targets) ? targetText(item.targets, item.exercise.kind) : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No exercises in this day yet — you can add them during the workout.</p>
                )}
                <button type="button" className="button primary wide" disabled={start.busy} onClick={() => begin(next.id)}>
                  Start Day {next.number}
                </button>
              </section>
            )}
            <section className="list-group">
              <h2 className="label">Something else today?</h2>
              <div className="choice-grid">
                {plan?.days
                  .filter((d) => d.id !== next?.id)
                  .map((d) => (
                    <button key={d.id} type="button" className="choice" disabled={start.busy} onClick={() => begin(d.id)}>
                      <b>Day {d.number}</b>
                      <span className="muted small">{d.name === `Day ${d.number}` ? 'instead' : d.name}</span>
                    </button>
                  ))}
                <button type="button" className="choice" disabled={start.busy} onClick={() => begin(null)}>
                  <b>Empty</b>
                  <span className="muted small">no plan</span>
                </button>
                <button type="button" className="choice" onClick={() => navigate({ type: 'cardio' })}>
                  <b>Cardio</b>
                  <span className="muted small">on its own</span>
                </button>
              </div>
              <p className="muted small">Doing a day moves the plan on; skipping a gym day changes nothing.</p>
            </section>
          </>
        )
      )}

      {past.length > 0 && (
        <section className="list-group">
          <h2 className="label">Recent workouts</h2>
          <div className="card list">
            {past.map((w) => (
              <button key={w.id} type="button" className="list-row" onClick={() => navigate({ type: 'workout', id: w.id })}>
                <span className="row-text">
                  <span className="list-name">{w.title}</span>
                  <span className="muted small">
                    {[
                      shortDate(w.date),
                      ...(w.setCount > 0 || w.cardio.length === 0 ? [plural(w.exerciseCount, 'exercise'), plural(w.setCount, 'set')] : []),
                      ...w.cardio.map((c) => `${MACHINE_SHORT[c.machine]} ${cardioLine(c.details)}`)
                    ].join(' · ')}
                  </span>
                </span>
                <Icon name="forward" size={18} />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
