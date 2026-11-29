import { describe, expect, it } from 'vitest'
import { createHandlers } from '../services'
import { openTestMemory, testContext } from '../testing'
import { SettingsService } from './settings'

/** Handlers on a database first opened on 1 November; a backup is "saved" with `backup.saved`, as after the Share sheet. */
function setup() {
  const ctx = testContext(openTestMemory())
  new SettingsService(ctx).markFirstOpened('2026-11-01')
  return createHandlers(ctx, { status: () => ({ schemaVersion: 0, saveNumber: 0 }) })
}

describe('backup reminder (W41)', () => {
  it('reminds a week after the first opening once something was logged, and not before', () => {
    const a = setup()
    // Nothing logged yet: no reminder, however long.
    expect(a['settings.backupReminder']('2026-11-20')).toEqual({ due: false, lastBackupOn: null, days: 19 })
    a['exercises.create']({ name: 'Row', kind: 'weight', cardioMachine: null, muscleGroup: null, description: null, links: [] })
    expect(a['settings.backupReminder']('2026-11-07').due).toBe(false)
    expect(a['settings.backupReminder']('2026-11-08')).toEqual({ due: true, lastBackupOn: null, days: 7 })
  })

  it('a saved backup clears it until something changes and a week passes; reads do not count', () => {
    const a = setup()
    a['plans.addDayToActive']({ name: 'TOP', note: null })
    a['backup.saved']('2026-11-10')
    a['plans.active']()
    expect(a['settings.backupReminder']('2026-11-30')).toEqual({ due: false, lastBackupOn: '2026-11-10', days: 20 })
    a['body.saveDay']({ date: '2026-11-12', values: [{ typeId: a['body.types']()[0]!.type.id, value: 62.4 }] })
    expect(a['settings.backupReminder']('2026-11-16').due).toBe(false)
    expect(a['settings.backupReminder']('2026-11-17')).toEqual({ due: true, lastBackupOn: '2026-11-10', days: 7 })
    // A write that fails changes nothing.
    a['backup.saved']('2026-11-17')
    expect(() => a['body.saveDay']({ date: '2026-11-18', values: [{ typeId: 'nope', value: 1 }] })).toThrow()
    expect(a['settings.backupReminder']('2026-12-30').due).toBe(false)
  })

  it('"Not now" hides it for three days', () => {
    const a = setup()
    a['plans.addDayToActive']({ name: 'TOP', note: null })
    a['settings.snoozeBackupReminder']('2026-11-20')
    expect(a['settings.backupReminder']('2026-11-22').due).toBe(false)
    expect(a['settings.backupReminder']('2026-11-23').due).toBe(true)
    expect(() => a['settings.backupReminder']('today')).toThrow(/Date/)
  })
})
