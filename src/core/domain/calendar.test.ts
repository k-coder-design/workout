import { describe, expect, it } from 'vitest'
import type { ApiHandlers } from '../../shared/api'
import { createHandlers } from '../services'
import { openTestMemory, testContext } from '../testing'
import { mondayOf } from './workouts'

function api(): ApiHandlers {
  return createHandlers(testContext(openTestMemory()), { status: () => ({ schemaVersion: 0, saveNumber: 0 }) })
}

const set = { weightKg: 20, reps: 10, counted: true, durationS: null, comment: null }
const cardioNumbers = { durationS: 1200, distanceM: 2600, inclinePct: null, level: null, floors: null, steps: null, avgHeartRate: null, calories: null }

/** A finished workout with one set of `name` on `date`. */
function logWorkout(a: ApiHandlers, date: string, planDayId: string | null = null): string {
  let w = a['workouts.start']({ planDayId, date })
  if (w.exercises.length === 0) w = a['workouts.addExerciseByName'](w.id, 'Face pull')
  a['workouts.addSet'](w.exercises[0]!.id, set)
  a['workouts.finish'](w.id)
  return w.id
}

describe('calendar (phase 5, W35)', () => {
  it('weeks start on Monday', () => {
    expect(mondayOf('2026-11-28')).toBe('2026-11-23') // a Saturday
    expect(mondayOf('2026-11-23')).toBe('2026-11-23')
    expect(mondayOf('2026-11-29')).toBe('2026-11-23') // Sunday ends the week
    expect(mondayOf('2027-01-01')).toBe('2026-12-28')
  })

  it('lists workouts between two dates, oldest first, telling workouts from cardio', () => {
    const a = api()
    logWorkout(a, '2026-11-26')
    a['cardio.log']({ machine: 'treadmill', date: '2026-11-25', comment: null, ...cardioNumbers })
    logWorkout(a, '2026-12-01')
    const list = a['workouts.between']('2026-11-23', '2026-11-29')
    expect(list.map((w) => [w.date, w.kind, w.title])).toEqual([
      ['2026-11-25', 'cardio', 'Cardio'],
      ['2026-11-26', 'workout', 'Workout']
    ])
    expect(() => a['workouts.between']('2026-11-29', '2026-11-23')).toThrow(/before/)
    expect(() => a['workouts.between']('2026-01-01', '2026-12-31')).toThrow(/63/)
  })

  it('a planned workout tells how much of the plan was done, skipped and added', () => {
    const a = api()
    let plan = a['plans.addDayToActive']({ name: 'TOP', note: null })
    const day = plan.days[0]!.id
    for (const name of ['Row', 'Press', 'Curl']) plan = a['plans.addItemByName'](day, name)
    let w = a['workouts.start']({ planDayId: day, date: '2026-11-26' })
    a['workouts.addSet'](w.exercises[0]!.id, set)
    a['workouts.setExerciseStatus'](w.exercises[1]!.id, 'skipped')
    w = a['workouts.addExerciseByName'](w.id, 'Plank')
    a['workouts.addSet'](w.exercises[3]!.id, set)
    w = a['workouts.swapExercise'](w.exercises[2]!.id, 'Hammer curl')
    // Row done, Press skipped, Curl swapped (so skipped) for Hammer curl, Plank added.
    expect(a['workouts.between']('2026-11-26', '2026-11-26')[0]).toMatchObject({ status: 'in_progress', planned: 3, plannedDone: 1, skipped: 2, added: 1 })
    a['workouts.finish'](w.id)
    const [summary] = a['workouts.between']('2026-11-26', '2026-11-26')
    expect(summary).toMatchObject({ kind: 'workout', status: 'done', exerciseCount: 2, setCount: 2 })
    // Without a plan day there is nothing planned.
    logWorkout(a, '2026-11-27')
    expect(a['workouts.between']('2026-11-27', '2026-11-27')[0]).toMatchObject({ planned: null, added: 0 })
  })

  it('the streak counts weeks in a row with 2+ workouts; this week only adds, cardio does not count', () => {
    const a = api()
    // Week of 9 Nov: 2 workouts. Week of 16 Nov: 2. Week of 23 Nov: 1 workout and cardio so far.
    for (const date of ['2026-11-09', '2026-11-12', '2026-11-16', '2026-11-19', '2026-11-24']) logWorkout(a, date)
    a['cardio.log']({ machine: 'bike', date: '2026-11-25', comment: null, ...cardioNumbers })
    expect(a['workouts.streak']('2026-11-28')).toEqual({ weeks: 2, thisWeek: 1, target: 2 })
    logWorkout(a, '2026-11-26')
    expect(a['workouts.streak']('2026-11-28')).toEqual({ weeks: 3, thisWeek: 2, target: 2 })
    // A week with fewer than two breaks it: from 7 December, the week of 30 November was empty.
    expect(a['workouts.streak']('2026-12-07')).toEqual({ weeks: 0, thisWeek: 0, target: 2 })
    // Workouts after the given day are not counted.
    expect(a['workouts.streak']('2026-11-15')).toMatchObject({ weeks: 1 })
  })
})
