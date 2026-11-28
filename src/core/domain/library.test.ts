import { describe, expect, it } from 'vitest'
import type { ApiHandlers } from '../../shared/api'
import type { ExerciseInput } from '../../shared/types'
import { migrate } from '../db/migrations'
import { createHandlers } from '../services'
import { openTestMemory, testContext } from '../testing'

function api(): ApiHandlers {
  const memory = openTestMemory()
  return createHandlers(testContext(memory), { status: () => ({ schemaVersion: 0, saveNumber: 0 }) })
}

const exercise = (name: string, extra: Partial<ExerciseInput> = {}): ExerciseInput => ({
  name,
  kind: 'weight',
  cardioMachine: null,
  muscleGroup: null,
  description: null,
  links: [],
  ...extra
})

describe('exercise library', () => {
  it('stores one name in any language and finds it ignoring case and ё (W11)', () => {
    const a = api()
    a['exercises.create'](exercise('Тяга верхнего блока', { muscleGroup: 'back' }))
    a['exercises.create'](exercise('Face pull', { muscleGroup: 'back' }))
    a['exercises.create'](exercise('Жим лёжа', { muscleGroup: 'chest' }))

    expect(a['exercises.list']({ text: 'ТЯГА' }).map((e) => e.name)).toEqual(['Тяга верхнего блока'])
    expect(a['exercises.list']({ text: 'лежа' }).map((e) => e.name)).toEqual(['Жим лёжа'])
    expect(a['exercises.list']({ text: '  face   PULL ' }).map((e) => e.name)).toEqual(['Face pull'])
    expect(a['exercises.list']({ muscleGroup: 'back' })).toHaveLength(2)
  })

  it('trims text, keeps https links in order and rejects other addresses (W10)', () => {
    const a = api()
    const created = a['exercises.create'](
      exercise('  Upper   block thrust ', {
        description: '  Pull up to the chin, elbows down.  ',
        links: [
          { url: 'https://example.com/video', title: ' Technique ' },
          { url: 'https://example.org/b', title: '' }
        ]
      })
    )
    expect(created.name).toBe('Upper block thrust')
    expect(created.description).toBe('Pull up to the chin, elbows down.')
    expect(created.links).toEqual([
      { url: 'https://example.com/video', title: 'Technique' },
      { url: 'https://example.org/b', title: null }
    ])
    expect(() => a['exercises.create'](exercise('Other', { links: [{ url: 'http://example.com', title: null }] }))).toThrow(/https/)
    expect(() => a['exercises.create'](exercise('Other', { links: [{ url: 'not a link', title: null }] }))).toThrow(/web address/)
  })

  it('refuses an empty name, a duplicate name and cardio without a machine', () => {
    const a = api()
    a['exercises.create'](exercise('Box'))
    expect(() => a['exercises.create'](exercise('   '))).toThrow(/required/)
    expect(() => a['exercises.create'](exercise('BOX'))).toThrow(/already in the library/)
    expect(() => a['exercises.create'](exercise('Treadmill', { kind: 'cardio' }))).toThrow(/machine/)
    const run = a['exercises.create'](exercise('Treadmill', { kind: 'cardio', cardioMachine: 'treadmill', muscleGroup: 'cardio' }))
    expect(run.cardioMachine).toBe('treadmill')
  })

  it('updates an exercise and replaces its links', () => {
    const a = api()
    const created = a['exercises.create'](exercise('Squats in Smith', { links: [{ url: 'https://a.example', title: null }] }))
    const updated = a['exercises.update'](created.id, exercise('Squats in Smith', { kind: 'plates', muscleGroup: 'legs', links: [] }))
    expect(updated.kind).toBe('plates')
    expect(updated.muscleGroup).toBe('legs')
    expect(updated.links).toEqual([])
  })

  it('an exercise used in a plan can be archived but not deleted; archived ones leave the list', () => {
    const a = api()
    const box = a['exercises.create'](exercise('Box', { muscleGroup: 'core' }))
    const plan = a['plans.create']({ name: 'Gym', note: null })
    const withDay = a['plans.addDay'](plan.id, { name: 'TOP + BODY', note: null })
    a['plans.addItem'](withDay.days[0]!.id, box.id)

    expect(a['exercises.get'](box.id).usedInPlans).toEqual(['Gym'])
    expect(() => a['exercises.delete'](box.id)).toThrow(/in a plan/)
    a['exercises.setArchived'](box.id, true)
    expect(a['exercises.list']()).toEqual([])
    expect(a['exercises.list']({ includeArchived: true })).toHaveLength(1)
    // The plan keeps it, marked archived.
    expect(a['plans.get'](plan.id).days[0]!.items[0]!.exercise.archived).toBe(true)

    const spare = a['exercises.create'](exercise('Spare'))
    a['exercises.delete'](spare.id)
    expect(() => a['exercises.get'](spare.id)).toThrow(/not found/)
  })
})

describe('plans', () => {
  it('the first plan is active; days rotate in order and Today starts from day 1 (W4)', () => {
    const a = api()
    const plan = a['plans.create']({ name: 'Gym plan', note: null })
    expect(plan.isActive).toBe(true)
    expect(plan.nextDayId).toBeNull()

    a['plans.addDay'](plan.id, { name: 'TOP + BODY', note: null })
    const full = a['plans.addDay'](plan.id, { name: 'BOTTOM + BUTTOCKS + BODY', note: null })
    expect(full.days.map((d) => [d.number, d.name])).toEqual([
      [1, 'TOP + BODY'],
      [2, 'BOTTOM + BUTTOCKS + BODY']
    ])
    expect(full.nextDayId).toBe(full.days[0]!.id)
    expect(a['plans.active']()?.id).toBe(plan.id)
  })

  it('only one plan is active at a time; deleting it activates the oldest one left', () => {
    const a = api()
    const first = a['plans.create']({ name: 'Winter', note: null })
    const second = a['plans.create']({ name: 'Summer', note: null })
    expect(second.isActive).toBe(false)

    a['plans.setActive'](second.id)
    expect(a['plans.list']().map((p) => [p.name, p.isActive])).toEqual([
      ['Summer', true],
      ['Winter', false]
    ])
    a['plans.delete'](second.id)
    expect(a['plans.active']()?.id).toBe(first.id)
  })

  it('targets are optional; one reps number is exact; weights go in 0.25 kg steps', () => {
    const a = api()
    const press = a['exercises.create'](exercise('Incline dumbbell press'))
    const plan = a['plans.create']({ name: 'Gym', note: null })
    const day = a['plans.addDay'](plan.id, { name: 'TOP', note: null }).days[0]!

    const bare = a['plans.addItem'](day.id, press.id).days[0]!.items[0]!
    expect(bare.targets).toEqual({ sets: null, repsMin: null, repsMax: null, weightKg: null, durationS: null })

    const set = a['plans.updateItem'](bare.id, {
      targets: { sets: 3, repsMin: 10, repsMax: 8, weightKg: 12.5, durationS: null },
      note: ' Slow on the way down '
    }).days[0]!.items[0]!
    expect(set.targets).toEqual({ sets: 3, repsMin: 8, repsMax: 10, weightKg: 12.5, durationS: null })
    expect(set.note).toBe('Slow on the way down')

    const exact = a['plans.updateItem'](bare.id, { targets: { sets: null, repsMin: 12, repsMax: null, weightKg: null, durationS: null }, note: null })
    expect(exact.days[0]!.items[0]!.targets).toMatchObject({ repsMin: 12, repsMax: 12 })

    const bad = (targets: Partial<Record<string, number>>) =>
      a['plans.updateItem'](bare.id, { targets: { sets: null, repsMin: null, repsMax: null, weightKg: null, durationS: null, ...targets }, note: null })
    expect(() => bad({ weightKg: 12.3 })).toThrow(/0.25/)
    expect(() => bad({ sets: 0 })).toThrow(/Sets/)
    expect(() => bad({ repsMin: 2.5 })).toThrow(/Reps/)
  })

  it('moves and deletes days and exercises, keeping the order without gaps', () => {
    const a = api()
    const ids = ['A', 'B', 'C'].map((name) => a['exercises.create'](exercise(name)).id)
    const plan = a['plans.create']({ name: 'Gym', note: null })
    for (const name of ['Day one', 'Day two', 'Day three']) a['plans.addDay'](plan.id, { name, note: null })
    let current = a['plans.get'](plan.id)
    const dayId = current.days[0]!.id
    for (const id of ids) current = a['plans.addItem'](dayId, id)

    current = a['plans.moveItem'](current.days[0]!.items[2]!.id, 0)
    expect(current.days[0]!.items.map((i) => i.exercise.name)).toEqual(['C', 'A', 'B'])
    current = a['plans.deleteItem'](current.days[0]!.items[1]!.id)
    expect(current.days[0]!.items.map((i) => i.exercise.name)).toEqual(['C', 'B'])

    current = a['plans.moveDay'](current.days[2]!.id, 0)
    expect(current.days.map((d) => d.name)).toEqual(['Day three', 'Day one', 'Day two'])
    current = a['plans.deleteDay'](current.days[1]!.id)
    expect(current.days.map((d) => [d.number, d.name])).toEqual([
      [1, 'Day three'],
      [2, 'Day two']
    ])
    // Deleting a day removes its exercises from the plan, not from the library.
    expect(a['exercises.list']()).toHaveLength(3)
  })

  it('archived exercises cannot be added to a plan', () => {
    const a = api()
    const old = a['exercises.create'](exercise('Old'))
    a['exercises.setArchived'](old.id, true)
    const plan = a['plans.create']({ name: 'Gym', note: null })
    const day = a['plans.addDay'](plan.id, { name: 'Day', note: null }).days[0]!
    expect(() => a['plans.addItem'](day.id, old.id)).toThrow(/archived/)
  })
})

describe('quick plan building (W23)', () => {
  it('adding the first day makes "My plan"; a blank day name becomes "Day N"', () => {
    const a = api()
    expect(a['plans.active']()).toBeNull()
    const plan = a['plans.addDayToActive']({ name: '  ', note: null })
    expect(plan.name).toBe('My plan')
    expect(plan.isActive).toBe(true)
    const two = a['plans.addDayToActive']({ name: 'Legs', note: null })
    expect(two.id).toBe(plan.id)
    expect(two.days.map((d) => d.name)).toEqual(['Day 1', 'Legs'])
    const renamed = a['plans.updateDay'](two.days[1]!.id, { name: '', note: null })
    expect(renamed.days[1]!.name).toBe('Day 2')
    expect(a['plans.list']()).toHaveLength(1)
  })

  it('an unnamed day takes its new number when days move or one is deleted (W30)', () => {
    const a = api()
    a['plans.addDayToActive']({ name: '', note: null })
    a['plans.addDayToActive']({ name: 'Legs', note: null })
    let plan = a['plans.addDayToActive']({ name: '', note: null })
    expect(plan.days.map((d) => d.name)).toEqual(['Day 1', 'Legs', 'Day 3'])
    plan = a['plans.moveDay'](plan.days[2]!.id, 0)
    expect(plan.days.map((d) => d.name)).toEqual(['Day 1', 'Day 2', 'Legs'])
    plan = a['plans.deleteDay'](plan.days[0]!.id)
    expect(plan.days.map((d) => [d.number, d.name])).toEqual([
      [1, 'Day 1'],
      [2, 'Legs']
    ])
  })

  it('adds an exercise by name: reuses the library one, or creates a weight exercise', () => {
    const a = api()
    const press = a['exercises.create'](exercise('Жим лёжа', { kind: 'plates' }))
    const dayId = a['plans.addDayToActive']({ name: 'TOP', note: null }).days[0]!.id

    let plan = a['plans.addItemByName'](dayId, '  жим   ЛЕЖА ')
    expect(plan.days[0]!.items[0]!.exercise.id).toBe(press.id)
    plan = a['plans.addItemByName'](dayId, 'Face pull')
    expect(plan.days[0]!.items[1]!.exercise).toMatchObject({ name: 'Face pull', kind: 'weight' })
    expect(a['exercises.list']()).toHaveLength(2)
    expect(() => a['plans.addItemByName'](dayId, '   ')).toThrow(/required/)
  })

  it('switches how an exercise is logged and keeps the rest', () => {
    const a = api()
    const squat = a['exercises.create'](exercise('Squats in Smith', { muscleGroup: 'legs', description: 'Feet forward' }))
    const plates = a['exercises.setKind'](squat.id, 'plates')
    expect(plates).toMatchObject({ kind: 'plates', muscleGroup: 'legs', description: 'Feet forward' })
    expect(() => a['exercises.setKind'](squat.id, 'cardio')).toThrow(/machine/)
  })
})

describe('migrations', () => {
  it('running them again changes nothing', () => {
    const memory = openTestMemory()
    const before = memory.db.pragma('user_version', { simple: true })
    migrate(memory.db)
    expect(memory.db.pragma('user_version', { simple: true })).toBe(before)
  })
})
