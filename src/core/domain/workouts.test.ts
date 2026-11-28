import { describe, expect, it } from 'vitest'
import type { ApiHandlers } from '../../shared/api'
import type { SetInput } from '../../shared/types'
import { createHandlers } from '../services'
import { openTestMemory, testContext } from '../testing'

function api(): ApiHandlers {
  return createHandlers(testContext(openTestMemory()), { status: () => ({ schemaVersion: 0, saveNumber: 0 }) })
}

const set = (weightKg: number | null, reps: number | null, extra: Partial<SetInput> = {}): SetInput => ({
  weightKg,
  reps,
  counted: true,
  durationS: null,
  comment: null,
  ...extra
})

/** Two days: TOP (Upper block thrust with targets, Box) and LEGS (Squats in Smith). */
function withPlan() {
  const a = api()
  let plan = a['plans.addDayToActive']({ name: 'TOP', note: null })
  const top = plan.days[0]!.id
  plan = a['plans.addItemByName'](top, 'Upper block thrust')
  a['plans.updateItem'](plan.days[0]!.items[0]!.id, { targets: { sets: 3, repsMin: 8, repsMax: 10, weightKg: 30, durationS: null }, note: 'Elbows down' })
  plan = a['plans.addItemByName'](top, 'Box')
  plan = a['plans.addDayToActive']({ name: 'LEGS', note: null })
  const legs = plan.days[1]!.id
  a['plans.addItemByName'](legs, 'Squats in Smith')
  return { a, top, legs }
}

describe('workouts', () => {
  it('starting a plan day copies its exercises and targets; one workout at a time (W4)', () => {
    const { a, top } = withPlan()
    const w = a['workouts.start']({ planDayId: top, date: '2026-11-28' })
    expect(w).toMatchObject({ title: 'TOP', status: 'in_progress', dayNumber: 1, date: '2026-11-28' })
    expect(w.exercises.map((e) => [e.exercise.name, e.status, e.added])).toEqual([
      ['Upper block thrust', 'pending', false],
      ['Box', 'pending', false]
    ])
    expect(w.exercises[0]!.planned).toEqual({ sets: 3, repsMin: 8, repsMax: 10, weightKg: 30, durationS: null })
    expect(w.exercises[0]!.cue).toBe('Elbows down')
    expect(a['workouts.current']()?.id).toBe(w.id)
    expect(() => a['workouts.start']({ planDayId: null, date: '2026-11-28' })).toThrow(/in progress/)

    // Changing the plan later never changes the workout.
    const plan = a['plans.active']()!
    a['plans.updateItem'](plan.days[0]!.items[0]!.id, { targets: { sets: 5, repsMin: 5, repsMax: 5, weightKg: 40, durationS: null }, note: null })
    expect(a['workouts.get'](w.id).exercises[0]!.planned?.weightKg).toBe(30)
  })

  it('logs sets: counted, not counted (W12), per side stored as the total (W9)', () => {
    const { a, top } = withPlan()
    const w = a['workouts.start']({ planDayId: top, date: '2026-11-28' })
    const ex = w.exercises[0]!.id
    a['workouts.addSet'](ex, set(30, null, { counted: false }))
    a['workouts.addSet'](ex, set(30, 10))
    const after = a['workouts.addSet'](ex, set(30, 7, { comment: ' heavy ' }))
    const logged = after.exercises[0]!
    expect(logged.status).toBe('done')
    expect(logged.sets.map((s) => [s.weightKg, s.reps, s.counted])).toEqual([
      [30, null, false],
      [30, 10, true],
      [30, 7, true]
    ])
    expect(logged.sets[2]!.comment).toBe('heavy')
    // A not-counted set drops its reps; a counted one needs reps or a time.
    const notCounted = a['workouts.updateSet'](logged.sets[1]!.id, set(30, 10, { counted: false })).exercises[0]!.sets[1]!
    expect(notCounted).toMatchObject({ reps: null, counted: false })
    expect(() => a['workouts.addSet'](ex, set(30, null))).toThrow(/reps/)
    expect(() => a['workouts.addSet'](ex, set(30.1, 5))).toThrow(/0.25/)

    let back = a['workouts.deleteSet'](logged.sets[0]!.id)
    back = a['workouts.deleteSet'](back.exercises[0]!.sets[0]!.id)
    back = a['workouts.deleteSet'](back.exercises[0]!.sets[0]!.id)
    expect(back.exercises[0]!.status).toBe('pending')
  })

  it('pre-fills from the last finished workout with the exercise (W8) and rotates the next day', () => {
    const { a, top, legs } = withPlan()
    expect(a['plans.active']()!.nextDayId).toBe(top)
    const first = a['workouts.start']({ planDayId: top, date: '2026-11-23' })
    a['workouts.addSet'](first.exercises[0]!.id, set(30, 10))
    a['workouts.addSet'](first.exercises[0]!.id, set(30, 7))
    a['workouts.finish'](first.id)
    expect(a['plans.active']()!.nextDayId).toBe(legs)

    const legDay = a['workouts.start']({ planDayId: legs, date: '2026-11-25' })
    a['workouts.finish'](legDay.id)
    expect(a['plans.active']()!.nextDayId).toBe(top)

    const second = a['workouts.start']({ planDayId: top, date: '2026-11-28' })
    expect(second.exercises[0]!.last).toMatchObject({ workoutId: first.id, date: '2026-11-23' })
    expect(second.exercises[0]!.last!.sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [30, 10],
      [30, 7]
    ])
    // Box had no sets last time: nothing to pre-fill.
    expect(second.exercises[1]!.last).toBeNull()
    expect(a['workouts.recent']().map((r) => [r.date, r.setCount])).toEqual([
      ['2026-11-28', 0],
      ['2026-11-25', 0],
      ['2026-11-23', 2]
    ])
  })

  it('skips, swaps and adds exercises (W20)', () => {
    const { a, top } = withPlan()
    const w = a['workouts.start']({ planDayId: top, date: '2026-11-28' })
    const [thrust, box] = w.exercises
    let now = a['workouts.setExerciseStatus'](box!.id, 'skipped')
    expect(now.exercises[1]!.status).toBe('skipped')
    now = a['workouts.setExerciseStatus'](box!.id, 'pending')
    expect(now.exercises[1]!.status).toBe('pending')

    now = a['workouts.swapExercise'](thrust!.id, 'Lat pulldown')
    expect(now.exercises.map((e) => [e.exercise.name, e.status, e.substituteFor])).toEqual([
      ['Upper block thrust', 'skipped', null],
      ['Lat pulldown', 'pending', thrust!.id],
      ['Box', 'pending', null]
    ])
    now = a['workouts.addExerciseByName'](w.id, 'box')
    expect(now.exercises).toHaveLength(4)
    expect(now.exercises[3]).toMatchObject({ added: true, planned: null })
    // "box" is the library's Box, not a new exercise.
    expect(now.exercises[3]!.exercise.id).toBe(box!.exercise.id)

    a['workouts.addSet'](now.exercises[1]!.id, set(40, 12))
    expect(() => a['workouts.setExerciseStatus'](now.exercises[1]!.id, 'skipped')).toThrow(/already logged/)
    now = a['workouts.removeExercise'](now.exercises[3]!.id)
    expect(now.exercises.map((e) => e.exercise.name)).toEqual(['Upper block thrust', 'Lat pulldown', 'Box'])
  })

  it('comments, edits a finished workout and its date, deletes', () => {
    const { a } = withPlan()
    const w = a['workouts.start']({ planDayId: null, date: '2026-11-28', title: '  Hotel gym ' })
    expect(w.title).toBe('Hotel gym')
    const withEx = a['workouts.addExerciseByName'](w.id, 'Push-ups')
    expect(withEx.exercises[0]!.added).toBe(false)
    a['workouts.commentExercise'](withEx.exercises[0]!.id, 'Too easy')
    const done = a['workouts.finish'](w.id)
    expect(done.status).toBe('done')
    expect(done.finishedAt).not.toBeNull()
    const edited = a['workouts.update'](w.id, { title: 'Hotel', date: '2026-11-27', comment: 'Short one' })
    expect(edited).toMatchObject({ title: 'Hotel', date: '2026-11-27', comment: 'Short one' })
    expect(edited.exercises[0]!.comment).toBe('Too easy')
    expect(() => a['workouts.update'](w.id, { title: 'Hotel', date: '2026-02-30', comment: null })).toThrow(/does not exist/)
    a['workouts.delete'](w.id)
    expect(a['workouts.recent']()).toEqual([])
  })

  it('notes for next time show until ticked off', () => {
    const { a, top } = withPlan()
    const w = a['workouts.start']({ planDayId: top, date: '2026-11-28' })
    const thrust = w.exercises[0]!
    const note = a['notes.add'](thrust.exercise.id, 'Reduce it to 7.5 × 2', w.id)
    expect(a['workouts.get'](w.id).exercises[0]!.notes.map((n) => n.text)).toEqual(['Reduce it to 7.5 × 2'])
    a['notes.setDone'](note.id, true)
    expect(a['workouts.get'](w.id).exercises[0]!.notes).toEqual([])
  })

  it('an exercise with logged workouts can be archived, not deleted', () => {
    const a = api()
    const w = a['workouts.start']({ planDayId: null, date: '2026-11-28' })
    const now = a['workouts.addExerciseByName'](w.id, 'Plank')
    expect(() => a['exercises.delete'](now.exercises[0]!.exercise.id)).toThrow(/logged workouts/)
  })
})
