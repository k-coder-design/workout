import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { isApiMethod, WRITE_METHODS } from '../shared/api'
import type { Result } from '../shared/types'
import { DomainError, toAppError } from '../core/domain/errors'
import { Session } from '../core/session'
import { MissingDataError, StorageError } from '../core/storage/saves'
import { indexedDbNote, opfsSlots, webLock } from './browserStorage'

/**
 * The core in a Web Worker: SQLite WebAssembly in memory, loaded from the latest save file
 * and saved again after every change (W5). Calls come from src/ui/lib/client.ts.
 */
const scope = self as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<{ id: number; method: unknown; args: unknown[] }>) => void): void
  postMessage(message: unknown): void
}

const START_TRIES = 5

/** Today's local date on the phone, YYYY-MM-DD. */
function localToday(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * Opens storage, retrying a few times: right after a reload the previous page's Worker may still hold the save
 * files for a moment (as in Tide). Unreadable or missing saves (StorageError) are not retried.
 */
async function start(): Promise<Session> {
  const sqlite3 = await sqlite3InitModule()
  const lock = webLock()
  for (let attempt = 1; ; attempt++) {
    try {
      return await Session.start(sqlite3, opfsSlots(), indexedDbNote(), localToday(), { lock })
    } catch (error) {
      if (error instanceof StorageError) throw error
      console.warn(`Could not open storage (try ${attempt} of ${START_TRIES})`, error)
      if (attempt >= START_TRIES) {
        const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
        throw new StorageError(`The app could not open its storage (${reason}). Close it fully and open it again.`)
      }
      await new Promise((resolve) => setTimeout(resolve, 150 * 2 ** attempt))
    }
  }
}

const ready = start()
// Errors reach the interface through the first call; keep the rejection from being reported as unhandled.
ready.catch(() => undefined)

async function call(method: unknown, args: unknown[]): Promise<unknown> {
  const session = await ready
  if (!isApiMethod(method)) throw new DomainError('NOT_FOUND', 'Unknown method')
  // Backups are asynchronous (checksums); everything else returns at once.
  const data = await (session.handlers()[method] as (...params: unknown[]) => unknown)(...args)
  if (WRITE_METHODS.has(method)) await session.persist()
  return data
}

/** One call at a time, so a write and its save are never interleaved with another call. */
let queue: Promise<unknown> = Promise.resolve()

scope.addEventListener('message', (event) => {
  const { id, method, args } = event.data
  queue = queue.then(async () => {
    let result: Result<unknown>
    try {
      result = { ok: true, data: await call(method, args) }
    } catch (error) {
      result =
        error instanceof MissingDataError
          ? { ok: false, error: { code: 'MISSING', message: error.message } }
          : error instanceof StorageError
          ? { ok: false, error: { code: 'STORAGE', message: error.message } }
          : { ok: false, error: toAppError(error) }
    }
    scope.postMessage({ id, result })
  })
})
