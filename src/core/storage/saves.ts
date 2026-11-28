/**
 * Saving the database on the phone (W5). The database lives in memory; after every change its whole image
 * is written to one of two files in turn, so a save cut off mid-write never destroys the last good one.
 *
 * A save file: magic "WKT1" · save number (8 bytes, big-endian) · image length (4 bytes) ·
 * SHA-256 of (save number + image) (32 bytes) · the SQLite image. On start both files are read and the valid one
 * with the higher number wins. Unlike Tide nothing is encrypted (W3): the checksum only detects damage.
 */
export type Slot = 0 | 1

export interface SlotStore {
  read(slot: Slot): Promise<Uint8Array | null>
  write(slot: Slot, bytes: Uint8Array): Promise<void>
  /** Empties both files (Delete all data). */
  clear(): Promise<void>
}

/**
 * A note kept apart from the save files (IndexedDB in the browser): "a save was written here once".
 * If the note is there but both files are missing, the app stops instead of starting empty (as Tide T24).
 */
export interface SavedNote {
  has(): Promise<boolean>
  set(): Promise<void>
  clear(): Promise<void>
}

/**
 * The right to write the save files, held by one Session at a time (W37). Two Sessions saving in turn each keep
 * their own idea of which file is older, so one of them can overwrite the newest save; with a save cut off in each
 * of them, both files are lost. A Session takes the lock before it loads and saves only while it still holds it.
 */
export interface StorageLock {
  /** Resolves once this Session holds the lock (taking it over from a Session that does not let go). */
  acquire(): Promise<void>
  /** False once another Session has taken the lock over. */
  held(): boolean
}

export class StorageError extends Error {
  override name = 'StorageError'
}

/** Both save files are gone although a save was written before. */
export class MissingDataError extends StorageError {
  override name = 'MissingDataError'
}

const MAGIC = [0x57, 0x4b, 0x54, 0x31] // "WKT1"
const HEADER_BYTES = 4 + 8 + 4 + 32

export interface LoadedSave {
  image: Uint8Array | null
  /** The highest valid save number found (0 when none). */
  number: number
  /** The slot the next save goes to. */
  nextSlot: Slot
}

export async function encodeSave(number: number, image: Uint8Array): Promise<Uint8Array> {
  const out = new Uint8Array(HEADER_BYTES + image.byteLength)
  const view = new DataView(out.buffer)
  out.set(MAGIC, 0)
  view.setBigUint64(4, BigInt(number))
  view.setUint32(12, image.byteLength)
  out.set(image, HEADER_BYTES)
  out.set(await checksum(out.subarray(4, 12), image), 16)
  return out
}

/** The save number and image of a valid file, or null for a missing, damaged or foreign file. */
export async function decodeSave(bytes: Uint8Array | null): Promise<{ number: number; image: Uint8Array } | null> {
  if (!bytes || bytes.byteLength < HEADER_BYTES) return null
  if (MAGIC.some((byte, i) => bytes[i] !== byte)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = view.getUint32(12)
  if (HEADER_BYTES + length !== bytes.byteLength) return null
  const image = bytes.subarray(HEADER_BYTES)
  const expected = await checksum(bytes.subarray(4, 12), image)
  if (expected.some((byte, i) => bytes[16 + i] !== byte)) return null
  return { number: Number(view.getBigUint64(4)), image: image.slice() }
}

export async function loadLatest(slots: SlotStore, note: SavedNote): Promise<LoadedSave> {
  const raw = [await slots.read(0), await slots.read(1)] as const
  const decoded = [await decodeSave(raw[0]), await decodeSave(raw[1])] as const
  const best = [0, 1]
    .map((slot) => ({ slot: slot as Slot, save: decoded[slot as Slot] }))
    .filter((item): item is { slot: Slot; save: { number: number; image: Uint8Array } } => item.save !== null)
    .sort((a, b) => b.save.number - a.save.number)[0]
  if (best) return { image: best.save.image, number: best.save.number, nextSlot: best.slot === 0 ? 1 : 0 }

  const anyBytes = raw.some((bytes) => bytes !== null && bytes.byteLength > 0)
  // Files are there but none can be read: never start empty over them.
  if (anyBytes) throw new StorageError('The saved workouts could not be read. Nothing was changed; restore a backup or contact the developer.')
  if (await note.has()) throw new MissingDataError('Your saved workouts are missing from this phone.')
  return { image: null, number: 0, nextSlot: 0 }
}

async function checksum(numberBytes: Uint8Array, image: Uint8Array): Promise<Uint8Array> {
  const data = new Uint8Array(numberBytes.byteLength + image.byteLength)
  data.set(numberBytes, 0)
  data.set(image, numberBytes.byteLength)
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data))
}
