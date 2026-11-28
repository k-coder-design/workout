import sqlite3InitModule, { type Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { openMemoryDatabase, type MemoryDatabase } from './db/wasm'
import type { Context } from './domain/context'
import type { SavedNote, Slot, SlotStore } from './storage/saves'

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

/** Storage fakes: the two save files and the saved note, in memory. */
export function memorySlots(): SlotStore & { data: Array<Uint8Array | null> } {
  const data: Array<Uint8Array | null> = [null, null]
  return {
    data,
    read: async (slot: Slot) => data[slot] ?? null,
    write: async (slot: Slot, bytes: Uint8Array) => {
      data[slot] = bytes.slice()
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
