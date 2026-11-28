import { describe, expect, it } from 'vitest'
import { SCHEMA_VERSION } from './db/migrations'
import { Session } from './session'
import { loadSqlite, memoryNote, memorySlots, testContext } from './testing'
import { decodeSave, encodeSave, MissingDataError, StorageError } from './storage/saves'

const TODAY = '2026-11-28'
const PRESS = { name: 'Bench press', kind: 'weight' as const, cardioMachine: null, muscleGroup: 'chest' as const, description: null, links: [] }

async function start(slots = memorySlots(), note = memoryNote()) {
  const sqlite3 = await loadSqlite()
  return Session.start(sqlite3, slots, note, TODAY, testContext)
}

describe('session and saves', () => {
  it('a new phone gets an empty database, saved at once, with the first day remembered', async () => {
    const slots = memorySlots()
    const note = memoryNote()
    const session = await start(slots, note)
    expect(session.handlers()['app.status']()).toEqual({ schemaVersion: SCHEMA_VERSION, saveNumber: 1 })
    expect(session.handlers()['settings.get']()).toEqual({ firstOpenedOn: TODAY, lastBackupOn: null })
    expect(slots.data[0]).not.toBeNull()
    expect(note.value).toBe(true)
  })

  it('changes survive a restart; saves alternate between the two files', async () => {
    const slots = memorySlots()
    const note = memoryNote()
    const first = await start(slots, note)
    first.handlers()['exercises.create'](PRESS)
    await first.persist()
    expect(slots.data[1]).not.toBeNull()

    const again = await start(slots, note)
    expect(again.handlers()['exercises.list']().map((e) => e.name)).toEqual(['Bench press'])
    expect(again.handlers()['app.status']().saveNumber).toBe(2)
  })

  it('a damaged newer file falls back to the older valid one', async () => {
    const slots = memorySlots()
    const note = memoryNote()
    const first = await start(slots, note)
    first.handlers()['exercises.create'](PRESS)
    await first.persist()
    // Cut the newer save (slot 1) short, as if the phone died mid-write.
    slots.data[1] = slots.data[1]!.subarray(0, 60)

    const again = await start(slots, note)
    expect(again.handlers()['exercises.list']()).toEqual([])
    expect(again.handlers()['app.status']().saveNumber).toBe(1)
  })

  it('unreadable files stop the app instead of starting empty over them', async () => {
    const slots = memorySlots()
    slots.data[0] = new Uint8Array([1, 2, 3, 4, 5])
    await expect(start(slots)).rejects.toBeInstanceOf(StorageError)
    expect(slots.data[0]).toEqual(new Uint8Array([1, 2, 3, 4, 5]))
  })

  it('missing files after an earlier save stop the app', async () => {
    const note = memoryNote()
    note.value = true
    await expect(start(memorySlots(), note)).rejects.toBeInstanceOf(MissingDataError)
  })

  it('the checksum rejects a changed byte', async () => {
    const save = await encodeSave(7, new Uint8Array([10, 20, 30]))
    expect(await decodeSave(save)).toEqual({ number: 7, image: new Uint8Array([10, 20, 30]) })
    save[save.length - 1] = 99
    expect(await decodeSave(save)).toBeNull()
  })

  it('a backup restores everything and remembers its date; damaged or foreign files are refused', async () => {
    const first = await start()
    first.handlers()['exercises.create'](PRESS)
    const backup = await first.handlers()['backup.create']('2026-11-28')
    expect(first.handlers()['settings.get']().lastBackupOn).toBe('2026-11-28')

    const other = await start()
    expect(other.handlers()['exercises.list']()).toEqual([])
    await other.handlers()['backup.restore'](backup)
    expect(other.handlers()['exercises.list']().map((e) => e.name)).toEqual(['Bench press'])

    const damaged = backup.slice()
    damaged[damaged.length - 1] = (damaged[damaged.length - 1] ?? 0) ^ 0xff
    await expect(other.handlers()['backup.restore'](damaged)).rejects.toThrow(/damaged/)
    await expect(other.handlers()['backup.restore'](new Uint8Array([1, 2, 3]))).rejects.toThrow(/not a Workout backup/)
    // A refused file changes nothing.
    expect(other.handlers()['exercises.list']()).toHaveLength(1)
  })
})
