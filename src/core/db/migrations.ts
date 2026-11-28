import type { Db } from './types'

/**
 * Schema migrations (docs/DATA_MODEL.md); the current number is stored in PRAGMA user_version.
 * Only append new items to the end of the array; never change applied migrations.
 */
const MIGRATIONS: string[] = [
  // Phase 0 — settings only. The workout tables (docs/DATA_MODEL.md) arrive in phase 2, once the model is approved.
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `
]

/** For the migration tests only. */
export const MIGRATION_SQL: readonly string[] = MIGRATIONS

export function migrate(db: Db): void {
  const current = db.pragma('user_version', { simple: true }) as number
  for (let version = current; version < MIGRATIONS.length; version++) {
    const sql = MIGRATIONS[version]
    if (sql === undefined) break
    db.transaction(() => {
      db.exec(sql)
      db.pragma(`user_version = ${version + 1}`)
    })()
  }
}

export const SCHEMA_VERSION = MIGRATIONS.length
