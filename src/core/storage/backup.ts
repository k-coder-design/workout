import { DomainError } from '../domain/errors'

/**
 * A backup file (`.workouts`, saved through the Share sheet, W3): the whole SQLite image with a short header —
 * magic "WKTB" · schema version (4 bytes, big-endian) · SHA-256 of the image · the image.
 * Restoring checks all three before anything on the phone is replaced.
 */
const MAGIC = [0x57, 0x4b, 0x54, 0x42] // "WKTB"
const HEADER_BYTES = 4 + 4 + 32

export async function encodeBackup(image: Uint8Array, schemaVersion: number): Promise<Uint8Array> {
  const out = new Uint8Array(HEADER_BYTES + image.byteLength)
  out.set(MAGIC, 0)
  new DataView(out.buffer).setUint32(4, schemaVersion)
  out.set(await sha256(image), 8)
  out.set(image, HEADER_BYTES)
  return out
}

/** The image inside a backup, or a message saying why it cannot be restored. */
export async function decodeBackup(bytes: Uint8Array, currentSchema: number): Promise<Uint8Array> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength <= HEADER_BYTES || MAGIC.some((byte, i) => bytes[i] !== byte)) {
    throw new DomainError('VALIDATION', 'This file is not a Workout backup')
  }
  const schema = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4)
  if (schema > currentSchema) throw new DomainError('VALIDATION', 'This backup comes from a newer version of the app. Update the app first.')
  const image = bytes.slice(HEADER_BYTES)
  const expected = await sha256(image)
  if (expected.some((byte, i) => bytes[8 + i] !== byte)) throw new DomainError('VALIDATION', 'This backup is damaged')
  return image
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>))
}
