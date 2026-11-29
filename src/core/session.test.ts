import { describe, expect, it } from 'vitest'
import { SCHEMA_VERSION } from './db/migrations'
import type { MemoryDatabase } from './db/wasm'
import { Session } from './session'
import { loadSqlite, memoryLock, memoryNote, memorySlots, testContext, type WriteFault } from './testing'
import { decodeSave, encodeSave, MissingDataError, StorageError, type StorageLock } from './storage/saves'

const TODAY = '2026-11-28'
const PRESS = { name: 'Bench press', kind: 'weight' as const, cardioMachine: null, muscleGroup: 'chest' as const, description: null, links: [] }

// Ids unique across Sessions: a restarted Session must not hand out ids the saved data already uses.
let ids = 0
const context = (memory: MemoryDatabase) => ({ ...testContext(memory), newId: () => `id-${++ids}` })

async function start(slots = memorySlots(), note = memoryNote(), lock?: StorageLock) {
  const sqlite3 = await loadSqlite()
  return Session.start(sqlite3, slots, note, TODAY, { context, lock })
}

const names = (session: Session) => session.handlers()['exercises.list']().map((e) => e.name)
const exercise = (name: string) => ({ ...PRESS, name })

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

  it('a backup restores everything and remembers its date once saved; damaged or foreign files are refused', async () => {
    const first = await start()
    first.handlers()['exercises.create'](PRESS)
    const backup = await first.handlers()['backup.create']('2026-11-28')
    // Made but not shared yet (the Share sheet may be cancelled): this phone has no backup until it is (W41).
    expect(first.handlers()['settings.get']().lastBackupOn).toBeNull()
    first.handlers()['backup.saved']('2026-11-28')
    expect(first.handlers()['settings.get']().lastBackupOn).toBe('2026-11-28')

    const other = await start()
    expect(other.handlers()['exercises.list']()).toEqual([])
    await other.handlers()['backup.restore'](backup)
    expect(other.handlers()['exercises.list']().map((e) => e.name)).toEqual(['Bench press'])
    // The restored data is the backup: it knows its date, and nothing in it is new since.
    expect(other.handlers()['settings.get']().lastBackupOn).toBe('2026-11-28')
    expect(other.handlers()['settings.backupReminder']('2026-12-30').due).toBe(false)

    const damaged = backup.slice()
    damaged[damaged.length - 1] = (damaged[damaged.length - 1] ?? 0) ^ 0xff
    await expect(other.handlers()['backup.restore'](damaged)).rejects.toThrow(/damaged/)
    await expect(other.handlers()['backup.restore'](new Uint8Array([1, 2, 3]))).rejects.toThrow(/not a Workout backup/)
    // A refused file changes nothing.
    expect(other.handlers()['exercises.list']()).toHaveLength(1)
  })

  describe('saves never leave both files empty (W37)', () => {
    // Seen 28.11.2026 in a desktop browser: both files 0 bytes, 0.6 s apart, with the saved note set.
    it.each<WriteFault>(['lost', 'short'])('a save that reports success but did not land (%s) fails and keeps the other file', async (fault) => {
      const slots = memorySlots()
      const note = memoryNote()
      const session = await start(slots, note)
      session.handlers()['exercises.create'](exercise('Squat'))
      await session.persist() // save 2 in slot 1; save 1 in slot 0

      session.handlers()['exercises.create'](exercise('Deadlift'))
      slots.faults.push(fault, fault)
      // Before W37 both saves "succeeded": slot 0 and then slot 1 were left broken and nothing could be loaded.
      await expect(session.persist()).rejects.toBeInstanceOf(StorageError)
      await expect(session.persist()).rejects.toBeInstanceOf(StorageError)
      expect(await decodeSave(slots.data[1] ?? null)).not.toBeNull()

      // The next save that lands goes to the same file, and the turn passes only then.
      await session.persist()
      expect(names(await start(slots, note))).toEqual(['Deadlift', 'Squat'])
      expect((await start(slots, note)).handlers()['app.status']().saveNumber).toBe(3)
    })

    it('saves cut off mid-write, again and again, always leave the last good save', async () => {
      const slots = memorySlots()
      const note = memoryNote()
      let session = await start(slots, note)
      for (let i = 1; i <= 6; i++) {
        session.handlers()['exercises.create'](exercise(`Exercise ${i}`))
        await session.persist()
        // The Worker dies during its next save (a reload); the next page starts from what is on the phone.
        session.handlers()['exercises.create'](exercise(`Lost ${i}`))
        slots.faults.push('killed')
        await expect(session.persist()).rejects.toThrow(/killed/)
        session = await start(slots, note)
        expect(names(session)).toContain(`Exercise ${i}`)
        expect(names(session)).not.toContain(`Lost ${i}`)
      }
    })

    it('two Sessions without the lock can empty both files', async () => {
      // An old page's Worker still running next to the new page's Worker, each with its own idea of the older file.
      const slots = memorySlots()
      const note = memoryNote()
      const old = await start(slots, note) // save 1 in slot 0; old saves to slot 1 next
      const fresh = await start(slots, note) // loads save 1; also saves to slot 1 next
      fresh.handlers()['exercises.create'](exercise('Squat'))
      await fresh.persist() // save 2 in slot 1; fresh saves to slot 0 next
      slots.faults.push('killed', 'killed')
      await expect(old.persist()).rejects.toThrow(/killed/) // over save 2 in slot 1
      await expect(fresh.persist()).rejects.toThrow(/killed/) // over save 1 in slot 0
      await expect(start(slots, note)).rejects.toBeInstanceOf(MissingDataError)
    })

    it('with the lock, a Session that was taken over never writes again', async () => {
      const slots = memorySlots()
      const note = memoryNote()
      const lock = memoryLock()
      const old = await start(slots, note, lock())
      const fresh = await start(slots, note, lock())
      fresh.handlers()['exercises.create'](exercise('Squat'))
      await fresh.persist()
      const before = slots.data.map((bytes) => bytes?.slice())

      old.handlers()['exercises.create'](exercise('Stale'))
      await expect(old.persist()).rejects.toThrow(/opened again/)
      expect(slots.data).toEqual(before)

      slots.faults.push('killed')
      await expect(fresh.persist()).rejects.toThrow(/killed/)
      expect(names(await start(slots, note, lock()))).toEqual(['Squat'])
    })
  })
})
