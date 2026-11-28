import { useState } from 'react'
import type { WorkoutSummary } from '../../shared/types'
import { Icon } from '../components/Icon'
import { ErrorNote, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { addDays, addMonths, localToday, mondayOf, monthLabel, plural, shortDate, workoutLine } from '../lib/format'
import type { Navigate } from '../navigation'

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/** "Thursday, 26 November". */
function dayTitle(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}

/**
 * The Calendar tab (phase 5, the round 2 design): a month of workouts (a dot) and cardio (a ring), Monday first,
 * with each week's workout count; tap a day for what was done and to log a missed one. Below, the month in numbers
 * and the weekly streak (W35).
 */
export function CalendarScreen({ version, navigate }: { version: number; navigate: Navigate }) {
  const today = localToday()
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [selected, setSelected] = useState(today)

  // Whole weeks: from the Monday on or before the 1st to the Sunday on or after the last day.
  const first = `${month}-01`
  const last = addDays(`${addMonths(month, 1)}-01`, -1)
  const from = mondayOf(first)
  const to = addDays(mondayOf(last), 6)
  const { data: entries, error } = useLoad(() => api('workouts.between', from, to), [from, to, version], `workouts.between:${from}`)
  const { data: streak } = useLoad(() => api('workouts.streak', today), [today, version], 'workouts.streak')

  const byDate = new Map<string, WorkoutSummary[]>()
  for (const w of entries ?? []) byDate.set(w.date, [...(byDate.get(w.date) ?? []), w])
  const weeks: string[][] = []
  for (let monday = from; monday <= to; monday = addDays(monday, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)))
  const target = streak?.target ?? 2
  const inMonth = (entries ?? []).filter((w) => w.date.startsWith(month))
  const workouts = inMonth.filter((w) => w.kind === 'workout').length
  const cardio = inMonth.filter((w) => w.kind === 'cardio').length

  const go = (months: number) => {
    const next = addMonths(month, months)
    setMonth(next)
    setSelected(next === thisMonth ? today : `${next}-01`)
  }
  const dayEntries = byDate.get(selected) ?? []

  return (
    <div className="screen">
      <h1>Calendar</h1>
      <div className="month-nav">
        <button type="button" className="icon-button" aria-label="Previous month" onClick={() => go(-1)}>
          <Icon name="back" size={20} strokeWidth={2.2} />
        </button>
        <h2>{monthLabel(month)}</h2>
        <button type="button" className="icon-button" aria-label="Next month" disabled={month >= thisMonth} onClick={() => go(1)}>
          <Icon name="forward" size={20} strokeWidth={2.2} />
        </button>
      </div>
      <ErrorNote error={error} />

      <section className="card calendar" aria-label={monthLabel(month)}>
        <div className="cal-row head" aria-hidden="true">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
          <span className="cal-week">Wk</span>
        </div>
        {weeks.map((days) => {
          const count = days.reduce((n, date) => n + (byDate.get(date) ?? []).filter((w) => w.kind === 'workout').length, 0)
          return (
            <div key={days[0]} className="cal-row">
              {days.map((date) => {
                const list = byDate.get(date) ?? []
                const hasWorkout = list.some((w) => w.kind === 'workout')
                const hasCardio = list.some((w) => w.kind === 'cardio' || w.cardio.length > 0)
                const classes = ['cal-day', date.startsWith(month) ? '' : 'other', date > today ? 'future' : '', date === today ? 'today' : '', date === selected ? 'on' : '']
                return (
                  <button
                    key={date}
                    type="button"
                    className={classes.join(' ')}
                    aria-pressed={date === selected}
                    aria-label={`${dayTitle(date)}${hasWorkout ? ', workout' : ''}${hasCardio ? ', cardio' : ''}`}
                    onClick={() => setSelected(date)}
                  >
                    <span>{Number(date.slice(8))}</span>
                    <span className="cal-marks" aria-hidden="true">
                      {hasWorkout && <span className="mark workout" />}
                      {hasCardio && <span className="mark cardio" />}
                    </span>
                  </button>
                )
              })}
              <span className={`cal-week ${count >= target ? 'met' : ''}`} aria-label={`${plural(count, 'workout')} this week`}>
                {count > 0 ? count : ''}
              </span>
            </div>
          )
        })}
        <div className="cal-legend">
          <span>
            <span className="mark workout" /> Workout
          </span>
          <span>
            <span className="mark cardio" /> Cardio
          </span>
          <span className="muted">Wk — workouts that week</span>
        </div>
      </section>

      <section className="card day-detail">
        <span className="label">{selected === today ? `Today · ${shortDate(selected)}` : dayTitle(selected)}</span>
        {dayEntries.length > 0 ? (
          dayEntries.map((w) => (
            <button key={w.id} type="button" className="list-row" onClick={() => navigate({ type: 'workout', id: w.id })}>
              <span className="row-text">
                <span className="list-name">{w.title}</span>
                <span className="muted small">{workoutLine(w)}</span>
              </span>
              <Icon name="forward" size={18} />
            </button>
          ))
        ) : (
          <p className="muted">{selected > today ? 'Nothing yet — a future day.' : 'Rest day — no workout logged.'}</p>
        )}
        {selected <= today && (
          <button type="button" className="button wide" onClick={() => navigate({ type: 'logDay', date: selected })}>
            + Log a workout for this day
          </button>
        )}
      </section>

      <section className="card focus month-summary">
        <span className="label">{monthLabel(month).split(' ')[0]}</span>
        <div className="stats">
          <span className="stat">
            <b>{workouts}</b>
            <span className="muted small">{workouts === 1 ? 'workout' : 'workouts'}</span>
          </span>
          <span className="stat">
            <b>{cardio}</b>
            <span className="muted small">cardio</span>
          </span>
          <span className="stat">
            <b>{streak?.weeks ?? '—'}</b>
            <span className="muted small">{streak?.weeks === 1 ? 'week' : 'weeks'} in a row</span>
          </span>
        </div>
        {streak && (
          <p className="muted small">
            The streak, up to today: weeks with {target}+ workouts, Monday to Sunday (cardio on its own doesn't count). This week:{' '}
            {streak.thisWeek} of {target}
            {streak.thisWeek >= target ? ' — done.' : '.'}
          </p>
        )}
      </section>
    </div>
  )
}
