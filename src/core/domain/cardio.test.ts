import { describe, expect, it } from 'vitest'
import type { ApiHandlers } from '../../shared/api'
import type { CardioInput } from '../../shared/types'
import { createHandlers } from '../services'
import { openTestMemory, testContext } from '../testing'

function api(): ApiHandlers {
  return createHandlers(testContext(openTestMemory()), { status: () => ({ schemaVersion: 0, saveNumber: 0 }) })
}

const numbers = (extra: Partial<CardioInput> = {}): CardioInput => ({
  durationS: 1500,
  distanceM: 3200,
  inclinePct: null,
  level: null,
  floors: null,
  steps: null,
  avgHeartRate: null,
  calories: null,
  ...extra
})

describe('cardio (phase 4, W13)', () => {
  it('cardio on its own is a finished "Cardio" workout; the machine exercise is made once', () => {
    const a = api()
    const w = a['cardio.log']({ machine: 'treadmill', date: '2026-11-28', comment: 'Easy pace', ...numbers({ inclinePct: 4, level: 6, floors: 10 }) })
    expect(w).toMatchObject({ title: 'Cardio', status: 'done', date: '2026-11-28', planDayId: null })
    expect(w.exercises).toHaveLength(1)
    const ex = w.exercises[0]!
    expect(ex.exercise).toMatchObject({ name: 'Treadmill', kind: 'cardio', cardioMachine: 'treadmill', muscleGroup: 'cardio' })
    expect(ex.status).toBe('done')
    expect(ex.comment).toBe('Easy pace')
    // Level and floors are not treadmill numbers; the speed is worked out: 3.2 km in 25 min.
    expect(ex.cardio).toEqual({ durationS: 1500, distanceM: 3200, avgSpeedKmh: 7.7, inclinePct: 4, level: null, floors: null, steps: null, avgHeartRate: null, calories: null })

    a['cardio.log']({ machine: 'treadmill', date: '2026-11-29', comment: null, ...numbers() })
    expect(a['exercises.list']({ text: 'treadmill' })).toHaveLength(1)
    // "Cardio" can't be logged without a time, and the numbers are checked.
    expect(() => a['cardio.log']({ machine: 'bike', date: '2026-11-28', comment: null, ...numbers({ durationS: null }) })).toThrow(/time/)
    expect(() => a['cardio.log']({ machine: 'treadmill', date: '2026-11-28', comment: null, ...numbers({ inclinePct: 2.3 }) })).toThrow(/0.5/)
    expect(() => a['cardio.log']({ machine: 'stairs', date: '2026-11-28', comment: null, ...numbers({ avgHeartRate: 20 }) })).toThrow(/Heart rate/)
    expect(() => a['cardio.log']({ machine: 'rowing' as never, date: '2026-11-28', comment: null, ...numbers() })).toThrow(/machine/)
  })

  it('recent workouts list cardio, and count it as an exercise', () => {
    const a = api()
    a['cardio.log']({ machine: 'stairs', date: '2026-11-28', comment: null, ...numbers({ distanceM: 500, floors: 60, level: 7 }) })
    const [summary] = a['workouts.recent']()
    expect(summary).toMatchObject({ title: 'Cardio', exerciseCount: 1, setCount: 0 })
    expect(summary!.cardio).toEqual([{ machine: 'stairs', details: expect.objectContaining({ durationS: 1500, floors: 60, level: 7, distanceM: null }) }])
  })

  it('inside a workout: added, saved, cleared; last time comes from the latest earlier session on the machine', () => {
    const a = api()
    a['cardio.log']({ machine: 'bike', date: '2026-11-20', comment: null, ...numbers({ distanceM: 9400, level: 6 }) })
    a['cardio.log']({ machine: 'bike', date: '2026-11-25', comment: null, ...numbers({ distanceM: 10000, level: 7 }) })
    expect(a['cardio.last']('bike')).toMatchObject({ date: '2026-11-25', details: { level: 7 } })
    expect(a['cardio.last']('elliptical')).toBeNull()

    let w = a['workouts.start']({ planDayId: null, date: '2026-11-28' })
    w = a['workouts.addExerciseByName'](w.id, 'Face pull')
    w = a['cardio.addToWorkout'](w.id, 'bike')
    const bike = w.exercises[1]!
    expect(bike).toMatchObject({ status: 'pending', cardio: null, added: false, last: null })
    expect(bike.lastCardio).toMatchObject({ date: '2026-11-25', details: { distanceM: 10000 } })
    expect(() => a['cardio.save'](w.exercises[0]!.id, numbers())).toThrow(/not a cardio/)

    w = a['cardio.save'](bike.id, numbers({ durationS: 1800, distanceM: 10000, level: 8 }))
    expect(w.exercises[1]).toMatchObject({ status: 'done', cardio: { durationS: 1800, avgSpeedKmh: 20, level: 8 } })
    expect(() => a['workouts.setExerciseStatus'](bike.id, 'skipped')).toThrow(/logged/)
    // Saving again replaces the numbers.
    w = a['cardio.save'](bike.id, numbers({ durationS: 1200, distanceM: null, level: 5 }))
    expect(w.exercises[1]!.cardio).toMatchObject({ durationS: 1200, distanceM: null, avgSpeedKmh: null, level: 5 })
    w = a['cardio.clear'](bike.id)
    expect(w.exercises[1]).toMatchObject({ status: 'pending', cardio: null })
    // Removing the exercise removes its numbers with it.
    a['cardio.save'](bike.id, numbers())
    w = a['workouts.removeExercise'](bike.id)
    expect(w.exercises).toHaveLength(1)
    expect(a['cardio.last']('bike')).toMatchObject({ date: '2026-11-25' })
  })

  it('a machine name already used by a strength exercise gets "(cardio)"', () => {
    const a = api()
    a['exercises.create']({ name: 'Bike', kind: 'weight', cardioMachine: null, muscleGroup: null, description: null, links: [] })
    const w = a['cardio.log']({ machine: 'bike', date: '2026-11-28', comment: null, ...numbers() })
    expect(w.exercises[0]!.exercise.name).toBe('Bike (cardio)')
  })
})
