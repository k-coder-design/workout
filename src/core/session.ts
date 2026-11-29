import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type { ApiHandlers } from '../shared/api'
import { SCHEMA_VERSION } from './db/migrations'
import { openMemoryDatabase, type MemoryDatabase } from './db/wasm'
import { createContext, type Context } from './domain/context'
import { SettingsService } from './domain/settings'
import { createHandlers } from './services'
import { decodeBackup, encodeBackup } from './storage/backup'
import { DomainError } from './domain/errors'
import { decodeSave, encodeSave, loadLatest, StorageError, type SavedNote, type Slot, type SlotStore, type StorageLock } from './storage/saves'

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
    private readonly makeContext: (memory: MemoryDatabase) => Context,
    private readonly lock: StorageLock | undefined
  ) {
    this.handlerMap = this.build()
  }

  static async start(
    sqlite3: Sqlite3Static,
    slots: SlotStore,
    note: SavedNote,
    today: string,
    options: { lock?: StorageLock; context?: (memory: MemoryDatabase) => Context } = {}
  ): Promise<Session> {
    // Only one Session writes the save files (W37): take the lock first, then load what the previous one saved.
    await options.lock?.acquire()
    const loaded = await loadLatest(slots, note)
    const memory = openMemoryDatabase(sqlite3, loaded.image ?? undefined)
    const makeContext = options.context ?? ((m: MemoryDatabase) => createContext(m.db))
    const session = new Session(sqlite3, memory, slots, note, loaded.number, loaded.nextSlot, makeContext, options.lock)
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

  /**
   * A backup file of everything, marked as backed up on `today` inside the file. This phone counts it as a backup
   * only once the file was shared or downloaded (`backup.saved`, W41), so a cancelled Share sheet changes nothing.
   */
  private async backup(today: string): Promise<Uint8Array> {
    const settings = new SettingsService(this.context)
    const before = settings.backupState()
    settings.markBackup(today)
    let image: Uint8Array
    try {
      image = this.memory.serialize()
    } finally {
      settings.putBackupState(before)
    }
    return encodeBackup(image, SCHEMA_VERSION)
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

  /**
   * Writes the whole database to the older of the two save files. The other file, with the last good save, is
   * written next time, so this one must hold the new save before the turn passes (W5, W37): it is read back and
   * checked, and a save that did not land fails here, leaving the turn where it was.
   */
  async persist(): Promise<void> {
    this.checkLock()
    const number = this.saveNumber + 1
    const bytes = await encodeSave(number, this.memory.serialize())
    this.checkLock()
    await this.slots.write(this.nextSlot, bytes)
    const written = await decodeSave(await this.slots.read(this.nextSlot))
    if (written?.number !== number) {
      throw new StorageError('This change could not be saved on the phone. Your earlier saved workouts are kept; close the app fully and open it again.')
    }
    this.saveNumber = number
    this.nextSlot = this.nextSlot === 0 ? 1 : 0
    await this.note.set()
  }

  /** Another Session has taken over the save files (the app was opened again): never write over its saves. */
  private checkLock(): void {
    if (this.lock && !this.lock.held()) {
      throw new StorageError('Workout was opened again in another window, so this one stopped saving. Close it and use the other one.')
    }
  }

  /** The whole database as an image — for backups (phase 3). */
  image(): Uint8Array {
    return this.memory.serialize()
  }

  close(): void {
    this.memory.close()
  }
}
