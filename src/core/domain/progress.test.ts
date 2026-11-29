import { describe, expect, it } from 'vitest'
import type { ApiHandlers } from '../../shared/api'
import type { SetInput } from '../../shared/types'
import { createHandlers } from '../services'
import { openTestMemory, testContext } from '../testing'
import { estimate1rm } from './progress'

function api(): ApiHandlers {
  return createHandlers(testContext(openTestMemory()), { status: () => ({ schemaVersion: 0, saveNumber: 0 }) })
}

const set = (weightKg: number | null, reps: number | null, extra: Partial<SetInput> = {}): SetInput => ({ weightKg, reps, counted: true, durationS: null, comment: null, ...extra })

/** A finished workout on `date` with these sets of `name`. */
function log(a: ApiHandlers, date: string, name: string, sets: SetInput[]): string {
  let w = a['workouts.start']({ planDayId: null, date })
  w = a['workouts.addExerciseByName'](w.id, name)
  for (const s of sets) a['workouts.addSet'](w.exercises[0]!.id, s)
  a['workouts.finish'](w.id)
  return w.id
}

const idOf = (a: ApiHandlers, name: string): string => a['exercises.list']({ text: name })[0]!.id

describe('progress (phase 6, W36)', () => {
  it("one workout's numbers come from its counted sets", () => {
    const a = api()
    // A warm-up not counted, then 3 sets: top weight 30 kg with 10 reps.
    log(a, '2026-11-02', 'Row', [set(null, null, { counted: false }), set(25, 12), set(30, 10), set(30, 8)])
    const [p] = a['progress.exercise'](idOf(a, 'Row')).points
    expect(p).toMatchObject({ date: '2026-11-02', topWeightKg: 30, bestReps: 10, sets: 3, totalReps: 30, longestS: null })
    // 25×12 + 30×10 + 30×8; the best estimate is 30 × (1 + 10/30) = 40.
    expect(p!.volumeKg).toBe(840)
    expect(p!.e1rmKg).toBe(40)
    expect(estimate1rm(100, 1)).toBe(100)
  })

  it('sets of more than 12 reps give no 1-rep max; bodyweight and timed have their own numbers', () => {
    const a = api()
    log(a, '2026-11-02', 'Light curl', [set(5, 20)])
    expect(a['progress.exercise'](idOf(a, 'Light curl')).points[0]).toMatchObject({ topWeightKg: 5, e1rmKg: null, volumeKg: 100 })
    a['exercises.create']({ name: 'Pull-up', kind: 'bodyweight', cardioMachine: null, muscleGroup: null, description: null, links: [] })
    log(a, '2026-11-03', 'Pull-up', [set(null, 8), set(null, 6)])
    expect(a['progress.exercise'](idOf(a, 'Pull-up')).points[0]).toMatchObject({ topWeightKg: null, bestReps: 8, totalReps: 14, volumeKg: null, e1rmKg: null })
    a['exercises.create']({ name: 'Plank', kind: 'timed', cardioMachine: null, muscleGroup: null, description: null, links: [] })
    log(a, '2026-11-04', 'Plank', [set(null, null, { durationS: 60 }), set(null, null, { durationS: 45 })])
    expect(a['progress.exercise'](idOf(a, 'Plank')).points[0]).toMatchObject({ longestS: 60, totalS: 105, bestReps: null })
  })

  it('lists exercises with logged sets, the most recent first; workouts in progress and cardio are left out', () => {
    const a = api()
    log(a, '2026-11-02', 'Row', [set(30, 10)])
    log(a, '2026-11-05', 'Press', [set(20, 8)])
    log(a, '2026-11-09', 'Row', [set(30, 11)])
    a['cardio.log']({ machine: 'bike', date: '2026-11-10', comment: null, durationS: 600, distanceM: null, inclinePct: null, level: 5, floors: null, steps: null, avgHeartRate: null, calories: null })
    const live = a['workouts.addExerciseByName'](a['workouts.start']({ planDayId: null, date: '2026-11-11' }).id, 'Squat')
    a['workouts.addSet'](live.exercises[0]!.id, set(40, 5))
    expect(a['progress.exercises']().map((e) => [e.exercise.name, e.sessions, e.lastDate])).toEqual([
      ['Row', 2, '2026-11-09'],
      ['Press', 1, '2026-11-05']
    ])
  })

  it('records: a heavier top weight, or more reps at a weight lifted before; newest first', () => {
    const a = api()
    log(a, '2026-11-02', 'Row', [set(25, 10)]) // first time: no record
    log(a, '2026-11-05', 'Row', [set(27.5, 8)]) // heavier
    log(a, '2026-11-09', 'Row', [set(27.5, 7)]) // nothing new
    log(a, '2026-11-12', 'Row', [set(25, 12)]) // 12 reps at 25 beats 10 at 25+
    log(a, '2026-11-16', 'Row', [set(27.5, 9)]) // 9 at 27.5 beats 8
    log(a, '2026-11-19', 'Face pull', [set(12.5, 12)])
    log(a, '2026-11-23', 'Face pull', [set(12.5, 13)])
    expect(a['progress.records'](10).map((r) => [r.exercise.name, r.date, r.type, r.weightKg, r.reps])).toEqual([
      ['Face pull', '2026-11-23', 'reps', 12.5, 13],
      ['Row', '2026-11-16', 'reps', 27.5, 9],
      ['Row', '2026-11-12', 'reps', 25, 12],
      ['Row', '2026-11-05', 'weight', 27.5, 8]
    ])
    expect(a['progress.records'](2)).toHaveLength(2)
  })

  it('plan vs actual over the last 28 days: planned sets, sets done towards them, skipped and added', () => {
    const a = api()
    let plan = a['plans.addDayToActive']({ name: 'TOP', note: null })
    const day = plan.days[0]!.id
    for (const name of ['Row', 'Press']) plan = a['plans.addItemByName'](day, name)
    for (const item of plan.days[0]!.items) a['plans.updateItem'](item.id, { targets: { sets: 3, repsMin: 8, repsMax: 10, weightKg: 20, durationS: null }, note: null })
    // 20 Nov: Row 4 sets (counts as 3), Press skipped, Plank added.
    let w = a['workouts.start']({ planDayId: day, date: '2026-11-20' })
    for (let i = 0; i < 4; i++) a['workouts.addSet'](w.exercises[0]!.id, set(20, 10))
    a['workouts.setExerciseStatus'](w.exercises[1]!.id, 'skipped')
    w = a['workouts.addExerciseByName'](w.id, 'Plank')
    a['workouts.finish'](w.id)
    // 25 Nov: Row 2 sets, Press 3.
    w = a['workouts.start']({ planDayId: day, date: '2026-11-25' })
    for (let i = 0; i < 2; i++) a['workouts.addSet'](w.exercises[0]!.id, set(20, 10))
    for (let i = 0; i < 3; i++) a['workouts.addSet'](w.exercises[1]!.id, set(20, 10))
    a['workouts.finish'](w.id)
    expect(a['progress.adherence']('2026-11-28')).toEqual({ from: '2026-11-01', to: '2026-11-28', plannedSets: 12, doneSets: 8, skipped: 1, added: 1, workouts: 2 })
    // Five weeks later both workouts are out of the window.
    expect(a['progress.adherence']('2027-01-02')).toMatchObject({ plannedSets: 0, workouts: 0 })
  })

  it('cardio trends list every session on a machine, oldest first', () => {
    const a = api()
    const numbers = { inclinePct: null, level: null, floors: null, steps: null, avgHeartRate: null, calories: null }
    a['cardio.log']({ machine: 'treadmill', date: '2026-11-18', comment: null, durationS: 1200, distanceM: 2600, ...numbers })
    a['cardio.log']({ machine: 'treadmill', date: '2026-11-11', comment: null, durationS: 1500, distanceM: 3000, ...numbers })
    a['cardio.log']({ machine: 'bike', date: '2026-11-12', comment: null, durationS: 1500, distanceM: 9000, ...numbers })
    expect(a['progress.cardio']('treadmill').map((p) => [p.date, p.details.distanceM])).toEqual([
      ['2026-11-11', 3000],
      ['2026-11-18', 2600]
    ])
  })

  it('one exercise over a period: each workout against the one before, records marked, the change from the last workout before', () => {
    const a = api()
    log(a, '2026-08-03', 'Row', [set(20, 10)]) // long before
    log(a, '2026-10-26', 'Row', [set(25, 10)]) // before the 4 weeks
    log(a, '2026-11-05', 'Row', [set(27.5, 8)]) // heavier: a record
    log(a, '2026-11-12', 'Row', [set(27.5, 7)]) // one rep fewer
    log(a, '2026-11-19', 'Row', [set(25, 12)]) // lighter, a reps record at 25
    const id = idOf(a, 'Row')
    const p = a['progress.exercise'](id, '2026-11-28', '4w')
    expect([p.lead, p.from, p.earlier, p.baseline?.date]).toEqual(['set', '2026-11-01', 2, '2026-10-26'])
    expect(p.points.map((x) => [x.date, x.change?.direction, x.change?.weightKg, x.change?.reps, x.record])).toEqual([
      ['2026-11-05', 'up', 2.5, null, true],
      ['2026-11-12', 'down', null, -1, false],
      ['2026-11-19', 'down', -2.5, null, true]
    ])
    // 25 × 12 against 25 × 10 before the period: same weight, 2 more reps.
    expect(p.change).toEqual({ direction: 'up', weightKg: null, reps: 2, seconds: null })
    // Everything: measured from the first workout ever.
    const all = a['progress.exercise'](id)
    expect([all.points.length, all.baseline?.date, all.change?.weightKg]).toEqual([5, '2026-08-03', 5])
    expect(() => a['progress.exercise'](id, '2026-11-28', 'week' as never)).toThrow(/Period/)
  })

  it('the overview: exercises done in the period with their change and records, the rest resting', () => {
    const a = api()
    log(a, '2026-10-01', 'Squat', [set(60, 8)])
    log(a, '2026-10-20', 'Row', [set(25, 10)])
    log(a, '2026-11-10', 'Row', [set(27.5, 10)])
    log(a, '2026-11-24', 'Row', [set(27.5, 11)])
    a['exercises.create']({ name: 'Plank', kind: 'timed', cardioMachine: null, muscleGroup: null, description: null, links: [] })
    log(a, '2026-11-12', 'Plank', [set(null, null, { durationS: 60 })])
    log(a, '2026-11-26', 'Plank', [set(null, null, { durationS: 50 })])
    log(a, '2026-11-27', 'Press', [set(20, 8)]) // the first time: no change
    const o = a['progress.overview']('2026-11-28', '4w')
    expect(o.rows.map((r) => [r.exercise.name, r.lead, r.change?.direction, r.spark, r.sessions, r.records])).toEqual([
      ['Press', 'set', undefined, [20], 1, 0],
      ['Plank', 'time', 'down', [60, 50], 2, 0],
      ['Row', 'set', 'up', [27.5, 27.5], 2, 2]
    ])
    expect(o.rows[1]!.change?.seconds).toBe(-10)
    expect(o.resting.map((r) => [r.exercise.name, r.lastDate])).toEqual([['Squat', '2026-10-01']])
    expect([o.from, o.workouts, o.up, o.same, o.down, o.records]).toEqual(['2026-11-01', 5, 1, 0, 1, 2])
    expect(a['progress.overview']('2026-11-28', 'all').rows).toHaveLength(4)
  })
})
