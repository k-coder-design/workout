import { describe, expect, it } from 'vitest'
import type { ApiHandlers } from '../../shared/api'
import { createHandlers } from '../services'
import { openTestMemory, testContext } from '../testing'

function api(): ApiHandlers {
  return createHandlers(testContext(openTestMemory()), { status: () => ({ schemaVersion: 0, saveNumber: 0 }) })
}

describe('body (phase 7, W38)', () => {
  it('starts with body weight and five measurements, in order and empty', () => {
    const a = api()
    expect(a['body.types']().map((t) => [t.type.name, t.type.unit, t.entries, t.latest])).toEqual([
      ['Body weight', 'kg', 0, null],
      ['Waist', 'cm', 0, null],
      ['Hips', 'cm', 0, null],
      ['Chest', 'cm', 0, null],
      ['Thigh', 'cm', 0, null],
      ['Arm', 'cm', 0, null]
    ])
  })

  it('keeps one value per type per day: saving the day again replaces it, null clears it', () => {
    const a = api()
    a['body.saveDay']({ date: '2026-11-02', values: [{ typeId: 'body-weight', value: 63.2 }, { typeId: 'waist', value: 71 }] })
    a['body.saveDay']({ date: '2026-11-23', values: [{ typeId: 'body-weight', value: 62.6 }] })
    const day = a['body.saveDay']({ date: '2026-11-02', values: [{ typeId: 'body-weight', value: 63.04 }, { typeId: 'waist', value: null }] })
    expect(day.map((e) => [e.typeId, e.value])).toEqual([['body-weight', 63.04]])
    expect(a['body.entries']('body-weight').map((e) => [e.date, e.value])).toEqual([
      ['2026-11-02', 63.04],
      ['2026-11-23', 62.6]
    ])
    const weight = a['body.types']()[0]!
    expect([weight.entries, weight.first?.value, weight.latest?.date]).toEqual([2, 63.04, '2026-11-23'])
    expect(a['body.types']()[1]!.entries).toBe(0)
    a['body.deleteEntry'](a['body.day']('2026-11-23')[0]!.id)
    expect(a['body.entries']('body-weight')).toHaveLength(1)
  })

  it('refuses impossible values and saves nothing of that day', () => {
    const a = api()
    expect(() => a['body.saveDay']({ date: '2026-11-02', values: [{ typeId: 'waist', value: 70 }, { typeId: 'body-weight', value: 0 }] })).toThrow(/above 0/)
    expect(() => a['body.saveDay']({ date: '2026-11-02', values: [{ typeId: 'waist', value: 900 }] })).toThrow(/at most 300 cm/)
    expect(() => a['body.saveDay']({ date: '2026-02-30', values: [{ typeId: 'waist', value: 70 }] })).toThrow(/does not exist/)
    expect(() => a['body.saveDay']({ date: '2026-11-02', values: [{ typeId: 'nope', value: 70 }] })).toThrow(/not found/)
    expect(a['body.day']('2026-11-02')).toEqual([])
  })

  it('adds, renames and hides types; names are unique, and the unit is fixed once there are values', () => {
    const a = api()
    const fat = a['body.createType']({ name: '  Body  fat ', unit: '%' })
    expect(fat).toMatchObject({ name: 'Body fat', unit: '%', archived: false })
    expect(a['body.types']().at(-1)!.type.name).toBe('Body fat')
    expect(() => a['body.createType']({ name: 'WAIST', unit: 'cm' })).toThrow(/already there/)
    expect(() => a['body.saveDay']({ date: '2026-11-02', values: [{ typeId: fat.id, value: 120 }] })).toThrow(/at most 100 %/)
    expect(a['body.updateType'](fat.id, { name: 'Fat', unit: 'kg' })).toMatchObject({ name: 'Fat', unit: 'kg' })
    a['body.saveDay']({ date: '2026-11-02', values: [{ typeId: 'arm', value: 27 }] })
    expect(() => a['body.updateType']('arm', { name: 'Arm', unit: 'kg' })).toThrow(/already has values in cm/)
    expect(a['body.updateType']('arm', { name: 'Biceps', unit: 'cm' }).name).toBe('Biceps')
    expect(a['body.setTypeArchived']('arm', true).archived).toBe(true)
    // Hidden, but its values are kept.
    expect(a['body.types']().find((t) => t.type.id === 'arm')).toMatchObject({ type: { archived: true }, entries: 1 })
  })
})
