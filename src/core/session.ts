import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type { ApiHandlers } from '../shared/api'
import { SCHEMA_VERSION } from './db/migrations'
import { openMemoryDatabase, type MemoryDatabase } from './db/wasm'
import { createContext, type Context } from './domain/context'
import { SettingsService } from './domain/settings'
import { createHandlers } from './services'
import { encodeSave, loadLatest, type SavedNote, type Slot, type SlotStore } from './storage/saves'

/**
 * The open database and its saving (W5): loaded from the latest valid save file, written back
 * to the other file after every change.
 */
export class Session {
  private readonly handlerMap: ApiHandlers

  private constructor(
    private readonly memory: MemoryDatabase,
    private readonly slots: SlotStore,
    private readonly note: SavedNote,
    private saveNumber: number,
    private nextSlot: Slot,
    ctx: Context
  ) {
    this.handlerMap = createHandlers(ctx, { status: () => ({ schemaVersion: SCHEMA_VERSION, saveNumber: this.saveNumber }) })
  }

  static async start(sqlite3: Sqlite3Static, slots: SlotStore, note: SavedNote, today: string, ctx?: (memory: MemoryDatabase) => Context): Promise<Session> {
    const loaded = await loadLatest(slots, note)
    const memory = openMemoryDatabase(sqlite3, loaded.image ?? undefined)
    const context = ctx ? ctx(memory) : createContext(memory.db)
    const session = new Session(memory, slots, note, loaded.number, loaded.nextSlot, context)
    if (loaded.image === null) {
      // A new, empty database: remember the first day and save it right away.
      new SettingsService(context).markFirstOpened(today)
      await session.persist()
    }
    return session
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
