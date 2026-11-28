import type { Db } from '../db/types'

/** What every domain service needs: the database, the clock and new ids (replaceable in tests). */
export interface Context {
  db: Db
  /** Current moment, ISO 8601 UTC. */
  now(): string
  newId(): string
}

export function createContext(db: Db): Context {
  return { db, now: () => new Date().toISOString(), newId: () => crypto.randomUUID() }
}
