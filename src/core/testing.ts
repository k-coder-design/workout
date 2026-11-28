import sqlite3InitModule, { type Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { openMemoryDatabase, type MemoryDatabase } from './db/wasm'
import type { Context } from './domain/context'
import type { SavedNote, Slot, SlotStore, StorageLock } from './storage/saves'

/** Test helpers: the same SQLite WebAssembly as on the phone, a fixed clock and readable ids. */
let sqlite3: Sqlite3Static | undefined

export async function loadSqlite(): Promise<Sqlite3Static> {
  sqlite3 ??= await sqlite3InitModule()
  return sqlite3
}

export function openTestMemory(image?: Uint8Array): MemoryDatabase {
  if (!sqlite3) throw new Error('Call loadSqlite() first (vitest setup does it)')
  return openMemoryDatabase(sqlite3, image)
}

export function testContext(memory: MemoryDatabase): Context {
  let ids = 0
  return {
    db: memory.db,
    now: () => new Date(Date.UTC(2026, 10, 28, 12, 0, 0)).toISOString(),
    newId: () => `id-${++ids}`
  }
}

/**
 * What goes wrong with the next writes, in order (W37): `lost` — the write reports success but the file ends up
 * empty; `short` — it reports success with only half the bytes; `killed` — the Worker dies after the file was
 * emptied and before the bytes went in (the write never returns; modelled as a rejection).
 */
export type WriteFault = 'lost' | 'short' | 'killed'

/** Storage fakes: the two save files and the saved note, in memory. */
export function memorySlots(): SlotStore & { data: Array<Uint8Array | null>; faults: WriteFault[] } {
  const data: Array<Uint8Array | null> = [null, null]
  const faults: WriteFault[] = []
  return {
    data,
    faults,
    read: async (slot: Slot) => data[slot] ?? null,
    write: async (slot: Slot, bytes: Uint8Array) => {
      const fault = faults.shift()
      if (fault === 'killed') {
        data[slot] = new Uint8Array()
        throw new Error('Worker killed mid-save')
      }
      data[slot] = fault === 'lost' ? new Uint8Array() : fault === 'short' ? bytes.slice(0, bytes.byteLength >> 1) : bytes.slice()
    },
    clear: async () => {
      data[0] = null
      data[1] = null
    }
  }
}

export function memoryNote(): SavedNote & { value: boolean } {
  const note = {
    value: false,
    has: async () => note.value,
    set: async () => {
      note.value = true
    },
    clear: async () => {
      note.value = false
    }
  }
  return note
}

/** The save files' lock shared by several Sessions: acquiring takes it over, as a new Worker does after waiting. */
export function memoryLock(): () => StorageLock {
  let holder: StorageLock | undefined
  return () => {
    const lock: StorageLock = {
      acquire: async () => {
        holder = lock
      },
      held: () => holder === lock
    }
    return lock
  }
}
