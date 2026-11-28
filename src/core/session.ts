import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type { ApiHandlers } from '../shared/api'
import { SCHEMA_VERSION } from './db/migrations'
import { openMemoryDatabase, type MemoryDatabase } from './db/wasm'
import { createContext, type Context } from './domain/context'
import { SettingsService } from './domain/settings'
import { createHandlers } from './services'
import { decodeBackup, encodeBackup } from './storage/backup'
import { DomainError } from './domain/errors'
import { encodeSave, loadLatest, type SavedNote, type Slot, type SlotStore } from './storage/saves'

/**
 * The open database and its saving (W5): loaded from the latest valid save file, written back
 * to the other file after every change.
 */
export class Session {
  private handlerMap: ApiHandlers

  private constructor(
    private readonly sqlite3: Sqlite3Static,
    private memory: MemoryDatabase,
    private readonly slots: SlotStore,
    private readonly note: SavedNote,
    private saveNumber: number,
    private nextSlot: Slot,
    private readonly makeContext: (memory: MemoryDatabase) => Context
  ) {
    this.handlerMap = this.build()
  }

  static async start(sqlite3: Sqlite3Static, slots: SlotStore, note: SavedNote, today: string, ctx?: (memory: MemoryDatabase) => Context): Promise<Session> {
    const loaded = await loadLatest(slots, note)
    const memory = openMemoryDatabase(sqlite3, loaded.image ?? undefined)
    const makeContext = ctx ?? ((m: MemoryDatabase) => createContext(m.db))
    const session = new Session(sqlite3, memory, slots, note, loaded.number, loaded.nextSlot, makeContext)
    if (loaded.image === null) {
      // A new, empty database: remember the first day and save it right away.
      new SettingsService(session.context).markFirstOpened(today)
      await session.persist()
    }
    return session
  }

  private context!: Context

  private build(): ApiHandlers {
    this.context = this.makeContext(this.memory)
    return createHandlers(this.context, {
      status: () => ({ schemaVersion: SCHEMA_VERSION, saveNumber: this.saveNumber }),
      backup: (today) => this.backup(today),
      restore: (bytes) => this.restore(bytes)
    })
  }

  /** A backup file of everything; remembers the date so More can show it. */
  private async backup(today: string): Promise<Uint8Array> {
    new SettingsService(this.context).markBackup(today)
    return encodeBackup(this.memory.serialize(), SCHEMA_VERSION)
  }

  /** Replaces everything with a backup, after checking it opens as a Workout database. Saved by the caller. */
  private async restore(bytes: Uint8Array): Promise<void> {
    const image = await decodeBackup(bytes, SCHEMA_VERSION)
    let restored: MemoryDatabase
    try {
      restored = openMemoryDatabase(this.sqlite3, image)
    } catch {
      throw new DomainError('VALIDATION', 'This backup could not be opened')
    }
    const ok =
      restored.db.pragma('quick_check', { simple: true }) === 'ok' &&
      restored.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settings'").get() !== undefined
    if (!ok) {
      restored.close()
      throw new DomainError('VALIDATION', 'This backup is damaged')
    }
    const old = this.memory
    this.memory = restored
    this.handlerMap = this.build()
    old.close()
  }

  handlers(): ApiHandlers {
    return this.handlerMap
  }

  /** Writes the whole database to the older of the two save files. */
  async persist(): Promise<void> {
    const number = this.saveNumber + 1
    await this.slots.write(this.nextSlot, await encodeSave(number, this.memory.serialize()))
    this.saveNumber = number
    this.nextSlot = this.nextSlot === 0 ? 1 : 0
    await this.note.set()
  }

  /** The whole database as an image — for backups (phase 3). */
  image(): Uint8Array {
    return this.memory.serialize()
  }

  close(): void {
    this.memory.close()
  }
}
