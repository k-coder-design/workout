import type { Db } from './types'

/**
 * Schema migrations (docs/DATA_MODEL.md); the current number is stored in PRAGMA user_version.
 * Only append new items to the end of the array; never change applied migrations.
 */
const MIGRATIONS: string[] = [
  // Phase 0 — settings only.
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // Phase 2 — the exercise library and plans.
  `
  CREATE TABLE exercises (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    search_key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('weight', 'plates', 'bodyweight', 'timed', 'cardio')),
    cardio_machine TEXT CHECK (cardio_machine IN ('treadmill', 'bike', 'elliptical', 'stairs')),
    muscle_group TEXT CHECK (muscle_group IN ('back', 'chest', 'shoulders', 'arms', 'legs', 'glutes', 'core', 'full_body', 'cardio')),
    description TEXT,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX exercises_search ON exercises (search_key);

  CREATE TABLE exercise_links (
    id TEXT PRIMARY KEY,
    exercise_id TEXT NOT NULL REFERENCES exercises (id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    title TEXT,
    position INTEGER NOT NULL
  );
  CREATE INDEX exercise_links_exercise ON exercise_links (exercise_id, position);

  CREATE TABLE plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX plans_one_active ON plans (is_active) WHERE is_active = 1;

  CREATE TABLE plan_days (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    note TEXT
  );
  CREATE INDEX plan_days_plan ON plan_days (plan_id, position);

  CREATE TABLE plan_items (
    id TEXT PRIMARY KEY,
    plan_day_id TEXT NOT NULL REFERENCES plan_days (id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL REFERENCES exercises (id),
    position INTEGER NOT NULL,
    target_sets INTEGER,
    target_reps_min INTEGER,
    target_reps_max INTEGER,
    target_weight_kg REAL,
    target_duration_s INTEGER,
    note TEXT
  );
  CREATE INDEX plan_items_day ON plan_items (plan_day_id, position);
  CREATE INDEX plan_items_exercise ON plan_items (exercise_id);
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
