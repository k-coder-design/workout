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
  `,
  // Phase 3 — workouts, their exercises and sets, notes for next time.
  `
  CREATE TABLE workouts (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    plan_day_id TEXT REFERENCES plan_days (id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('in_progress', 'done')),
    started_at TEXT,
    finished_at TEXT,
    comment TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX workouts_one_in_progress ON workouts (status) WHERE status = 'in_progress';
  CREATE INDEX workouts_date ON workouts (date, started_at);
  CREATE INDEX workouts_plan_day ON workouts (plan_day_id);

  CREATE TABLE workout_exercises (
    id TEXT PRIMARY KEY,
    workout_id TEXT NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL REFERENCES exercises (id),
    position INTEGER NOT NULL,
    plan_item_id TEXT REFERENCES plan_items (id) ON DELETE SET NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'done', 'skipped')),
    substitute_for TEXT REFERENCES workout_exercises (id) ON DELETE SET NULL,
    planned_sets INTEGER,
    planned_reps_min INTEGER,
    planned_reps_max INTEGER,
    planned_weight_kg REAL,
    planned_duration_s INTEGER,
    comment TEXT
  );
  CREATE INDEX workout_exercises_workout ON workout_exercises (workout_id, position);
  CREATE INDEX workout_exercises_exercise ON workout_exercises (exercise_id);

  CREATE TABLE sets (
    id TEXT PRIMARY KEY,
    workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    weight_kg REAL,
    reps INTEGER,
    counted INTEGER NOT NULL DEFAULT 1 CHECK (counted IN (0, 1)),
    duration_s INTEGER,
    comment TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX sets_exercise ON sets (workout_exercise_id, position);

  CREATE TABLE next_notes (
    id TEXT PRIMARY KEY,
    exercise_id TEXT NOT NULL REFERENCES exercises (id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    from_workout_id TEXT REFERENCES workouts (id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    done_at TEXT
  );
  CREATE INDEX next_notes_exercise ON next_notes (exercise_id, done_at);
  `,
  // 4 — cardio (phase 4, W13): one row of machine numbers per cardio exercise in a workout.
  `
  CREATE TABLE cardio_details (
    workout_exercise_id TEXT PRIMARY KEY REFERENCES workout_exercises (id) ON DELETE CASCADE,
    duration_s INTEGER,
    distance_m INTEGER,
    avg_speed_kmh REAL,
    incline_pct REAL,
    level INTEGER,
    floors INTEGER,
    steps INTEGER,
    avg_heart_rate INTEGER,
    calories INTEGER
  );
  `,
  // 5 — body (phase 7, W16, W38): measurement types, seeded, and one value per type per day.
  `
  CREATE TABLE measurement_types (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    position INTEGER NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0
  );
  INSERT INTO measurement_types (id, name, unit, position) VALUES
    ('body-weight', 'Body weight', 'kg', 1),
    ('waist', 'Waist', 'cm', 2),
    ('hips', 'Hips', 'cm', 3),
    ('chest', 'Chest', 'cm', 4),
    ('thigh', 'Thigh', 'cm', 5),
    ('arm', 'Arm', 'cm', 6);

  CREATE TABLE measurements (
    id TEXT PRIMARY KEY,
    type_id TEXT NOT NULL REFERENCES measurement_types (id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    value REAL NOT NULL,
    note TEXT
  );
  CREATE UNIQUE INDEX measurements_type_date ON measurements (type_id, date);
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
