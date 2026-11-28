import type { SavedNote, Slot, SlotStore } from '../core/storage/saves'

/**
 * Browser bindings for the save files, used only inside the Worker (as in Tide).
 * The two files live in the origin private file system (OPFS), written through sync access handles
 * (available in Workers on iOS Safari). Older Safari returned promises from these methods, so every call is awaited.
 */
interface SyncHandle {
  getSize(): number | Promise<number>
  read(buffer: Uint8Array, options: { at: number }): number | Promise<number>
  write(buffer: Uint8Array, options: { at: number }): number | Promise<number>
  truncate(size: number): void | Promise<void>
  flush(): void | Promise<void>
  close(): void | Promise<void>
}

type FileHandleWithSync = FileSystemFileHandle & { createSyncAccessHandle(): Promise<SyncHandle> }

const SLOT_FILES = ['workouts-a.bin', 'workouts-b.bin'] as const
const MAX_SLOT_BYTES = 512 * 1024 * 1024

export function opfsSlots(): SlotStore {
  const handle = async (slot: Slot): Promise<SyncHandle> => {
    const dir = await navigator.storage.getDirectory()
    const file = (await dir.getFileHandle(SLOT_FILES[slot], { create: true })) as FileHandleWithSync
    return file.createSyncAccessHandle()
  }
  const write = async (slot: Slot, bytes: Uint8Array) => {
    const access = await handle(slot)
    try {
      await access.truncate(0)
      if (bytes.byteLength > 0) await access.write(bytes, { at: 0 })
      await access.flush()
    } finally {
      await access.close()
    }
  }
  return {
    async read(slot) {
      const access = await handle(slot)
      try {
        const size = await access.getSize()
        if (size === 0) return null
        // A size the file cannot have (seen in Tide right after a reload): fail the read, never guess.
        if (!Number.isSafeInteger(size) || size < 0 || size > MAX_SLOT_BYTES) throw new Error(`Unreadable save size ${size}`)
        const bytes = new Uint8Array(size)
        await access.read(bytes, { at: 0 })
        return bytes
      } finally {
        await access.close()
      }
    },
    write,
    async clear() {
      await write(0, new Uint8Array())
      await write(1, new Uint8Array())
    }
  }
}

const NOTE_DB = 'workouts-meta'
const NOTE_STORE = 'meta'
const SAVED_KEY = 'saved'

function openNoteDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NOTE_DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(NOTE_STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open app storage'))
  })
}

/** "A save was written on this phone" — in IndexedDB, apart from the save files. */
export function indexedDbNote(): SavedNote {
  const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> => {
    const db = await openNoteDb()
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(NOTE_STORE, mode)
        const request = action(tx.objectStore(NOTE_STORE))
        tx.oncomplete = () => resolve(request.result as T)
        tx.onerror = () => reject(tx.error ?? new Error('App storage failed'))
      })
    } finally {
      db.close()
    }
  }
  let known = false
  return {
    has: async () => (await run<unknown>('readonly', (store) => store.get(SAVED_KEY))) === true,
    set: async () => {
      if (known) return
      await run('readwrite', (store) => store.put(true, SAVED_KEY))
      known = true
    },
    clear: async () => {
      await run('readwrite', (store) => store.clear())
      known = false
    }
  }
}
