# Data model

**Status: approved 28.11.2026 (phase 0).** The tables below are built in phase 2 (library and plans — built, migration 2), phase 3 (workouts — built, migration 3), phase 4 (cardio — built, migration 4) and phase 7 (body — built, migration 5).

Storage (W5): one SQLite database, kept in memory in a Web Worker and written after every change to one of two save files on the phone in turn (`src/core/storage/saves.ts`); each save is read back before the next goes to the other file, and only the Worker holding the save lock writes (W37). Not encrypted (W3).

## Conventions

- Ids are random UUIDs (`TEXT`).
- **Dates** of workouts and measurements are local calendar dates `YYYY-MM-DD` — "the day I trained", not a moment. **Moments** (`created_at`, `started_at`…) are ISO 8601 UTC.
- **Units**: weight in kilograms (`REAL`, steps of 0.25 allowed), distance in metres (`INTEGER`), time in seconds (`INTEGER`), speed in km/h, measurements in centimetres (or kg or % for a measurement type in those units). The screens show kg, km, min:sec and cm.
- Booleans are `INTEGER` 0/1. Text fields are trimmed; empty text is stored as `NULL`.
- Lists keep their order in a `position` column (0, 1, 2…).

## Overview

```
exercises ──< exercise_links
    │
    ├──< plan_items >── plan_days >── plans
    │
    ├──< workout_exercises >── workouts
    │         │
    │         ├──< sets
    │         └──1 cardio_details
    │
    └──< next_notes

measurement_types ──< measurements
settings
```

## Exercise library (phase 2)

### `exercises`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| name | TEXT NOT NULL | One name in any language (W11): "Тяга верхнего блока", "Face pull", "Box". |
| search_key | TEXT NOT NULL | The name lowercased, `ё` → `е`, extra spaces removed — searching works the same for Russian and English. Filled by the domain layer. |
| kind | TEXT NOT NULL | How sets are logged — see below. |
| cardio_machine | TEXT | Cardio only: `treadmill`, `bike`, `elliptical`, `stairs`. |
| muscle_group | TEXT | Optional: `back`, `chest`, `shoulders`, `arms`, `legs`, `glutes`, `core`, `full_body`, `cardio`. Used for filters and the calendar colour. |
| description | TEXT | Technique notes, free text ("Pull to the chin, elbows always point down…"). Web addresses in it become tappable. |
| archived | INTEGER NOT NULL DEFAULT 0 | Hidden from the library and pickers; history keeps it. |
| created_at, updated_at | TEXT NOT NULL | |

**Kinds** (`kind`):

| Kind | A set is | Example from your notes |
| --- | --- | --- |
| `weight` | weight (total kg) × reps | Upper block thrust @30kg ?,10,7 |
| `plates` | weight per side × 2 × reps; stored as the **total**, shown as "10 × 2 = 20 kg"; the bar is not counted (W9) | Squats in Smith @20kg (10x2) |
| `bodyweight` | reps, with optional added weight | — |
| `timed` | duration, with optional weight | a plank |
| `cardio` | one `cardio_details` row instead of sets (phase 4) | treadmill, bike, elliptical, stairs |

### `exercise_links`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| exercise_id | TEXT NOT NULL → exercises ON DELETE CASCADE | |
| url | TEXT NOT NULL | `https://…` only. Opens outside the app. |
| title | TEXT | Optional label; otherwise the site name is shown. |
| position | INTEGER NOT NULL | |

No photos or videos (W10).

## Plans (phase 2)

### `plans`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| name | TEXT NOT NULL | "Gym — winter 2026" |
| is_active | INTEGER NOT NULL DEFAULT 0 | At most one active plan (a partial unique index). Today suggests its next day. |
| note | TEXT | |
| archived | INTEGER NOT NULL DEFAULT 0 | |
| created_at, updated_at | TEXT NOT NULL | |

### `plan_days`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| plan_id | TEXT NOT NULL → plans ON DELETE CASCADE | |
| position | INTEGER NOT NULL | The order of rotation: #1, #2, … |
| name | TEXT NOT NULL | "TOP + BODY", "BOTTOM + BUTTOCKS + BODY" |
| note | TEXT | |

### `plan_items`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| plan_day_id | TEXT NOT NULL → plan_days ON DELETE CASCADE | |
| exercise_id | TEXT NOT NULL → exercises | |
| position | INTEGER NOT NULL | |
| target_sets | INTEGER | Optional (W4): many exercises have no target. |
| target_reps_min, target_reps_max | INTEGER | "8–10"; equal for an exact number; both NULL for none. |
| target_weight_kg | REAL | Total weight, e.g. 30. NULL — use last time's weight. |
| target_duration_s | INTEGER | Timed exercises and cardio. |
| note | TEXT | A cue for this plan only, shown while logging. |

**Changing a plan never changes past workouts** (W4): a workout copies what was planned when it starts (`planned_*` columns below), so editing, reordering or deleting plan items affects only future workouts.

**Quick building** (W23, no schema change): adding a day to the active plan when there is none first creates a plan called "My plan"; an empty day name is stored as "Day N" (its place when named); adding an exercise to a day by name uses the non-archived library exercise with the same `search_key`, or creates one with kind `weight`.

**Next day** (W4): the active plan's day after the day of its latest workout, by `position`, wrapping from the last to the first. With no workout from this plan yet, day #1. You can always pick another day or start an empty workout. Until workouts exist (phase 3) it is always day #1.

Rules the domain layer enforces (W22): library names are unique among non-archived exercises by `search_key`; an exercise referenced by `plan_items` can be archived but not deleted; an archived exercise cannot be added to a plan; deleting the active plan activates the oldest remaining one.

## Workouts (phase 3)

### `workouts`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| date | TEXT NOT NULL | Local date; editable (logging a past day). |
| plan_day_id | TEXT → plan_days ON DELETE SET NULL | NULL for a spontaneous workout. |
| title | TEXT NOT NULL | Copied from the plan day ("#1 TOP + BODY") or typed ("Cardio", "Hotel gym"). Kept even if the plan is deleted. |
| status | TEXT NOT NULL | `in_progress` or `done`. One workout in progress at a time. |
| started_at, finished_at | TEXT | Moments; `finished_at` NULL while in progress. Duration = the difference. |
| comment | TEXT | Comment on the whole workout. |
| created_at, updated_at | TEXT NOT NULL | |

### `workout_exercises`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| workout_id | TEXT NOT NULL → workouts ON DELETE CASCADE | |
| exercise_id | TEXT NOT NULL → exercises | |
| position | INTEGER NOT NULL | |
| plan_item_id | TEXT → plan_items ON DELETE SET NULL | Where it came from. NULL — an **unplanned exercise** added during the workout (W20), shown as "Added"; the plan itself does not change. In a spontaneous workout every exercise is unplanned. |
| status | TEXT NOT NULL | `pending`, `done`, `skipped` (your unchecked "Shin flexion"). |
| substitute_for | TEXT → workout_exercises ON DELETE SET NULL | A swap: this exercise replaced or continued another one ("With free standing weight @20kg (+5)" after "Breeding"). |
| planned_sets, planned_reps_min, planned_reps_max, planned_weight_kg, planned_duration_s | | Snapshot of the plan item at the start. |
| comment | TEXT | Comment on this exercise in this workout. |

### `sets`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| workout_exercise_id | TEXT NOT NULL → workout_exercises ON DELETE CASCADE | |
| position | INTEGER NOT NULL | |
| weight_kg | REAL | Total weight. For `plates` the screen asks per side and stores × 2. For `bodyweight` — added weight or NULL. A new set copies the previous set's weight (W8). |
| reps | INTEGER | NULL when not counted. |
| counted | INTEGER NOT NULL DEFAULT 1 | 0 — **done but not counted** (your `?` and "without counting", W12); then `reps` is NULL. |
| duration_s | INTEGER | Timed exercises. |
| comment | TEXT | Comment on this set. |
| created_at | TEXT NOT NULL | |

Pre-filling (W8, W25): the entry for the next set takes its weight and time from the previous set, else the same set last time, else the plan; reps are only a hint. "Last time" is the latest earlier finished workout with sets for that exercise.

The cue shown in a workout is read from the plan item (`plan_items.note`), so it is not copied. Rules in the database: `status` and `counted` are checked, and a partial unique index (`workouts_one_in_progress`) allows only one workout in progress.

**Calendar** (phase 5, W35, no schema change): a workout counts as **cardio** when it has cardio numbers and no sets, otherwise as a **workout** (an empty one included). Weeks run Monday to Sunday. The weekly streak is the number of weeks in a row, up to a given day, with at least 2 workouts; the week of that day counts once it has 2 and never breaks the streak. "Planned" counts a workout's exercises that came from the plan (not swaps), "added" the ones added during a planned workout (W20).

### `next_notes`

"Next time, reduce it to 7.5 × 2" — a note that appears the next time this exercise is logged.

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| exercise_id | TEXT NOT NULL → exercises ON DELETE CASCADE | |
| text | TEXT NOT NULL | |
| from_workout_id | TEXT → workouts ON DELETE SET NULL | Where it was written. |
| created_at | TEXT NOT NULL | |
| done_at | TEXT | Set when you tick it off; it then stays in the history of that exercise. |

## Cardio (phase 4)

A cardio session is a `workout_exercises` row of a `cardio` exercise — inside a strength workout, or as the only item of a workout titled "Cardio". So the calendar and history treat it like any workout.

Rules (W32): each machine has one library exercise, the oldest non-archived `cardio` exercise with that `cardio_machine`, else one made on first use ("Treadmill", "Bike", "Elliptical", "Stair climber"; "(cardio)" is added if a strength exercise already has the name). Cardio on its own is saved as a finished workout titled "Cardio", dated as chosen, ending when saved and starting its duration earlier. A `cardio_details` row makes its exercise `done`; clearing it makes it `pending` again. Time is required; fields a machine doesn't have are stored as NULL; `avg_speed_kmh` is worked out from distance and time, to 0.1. "Last time" is the latest earlier session on any exercise of the same machine.

### `cardio_details`

| Column | Type | Notes |
| --- | --- | --- |
| workout_exercise_id | TEXT PK → workout_exercises ON DELETE CASCADE | |
| duration_s | INTEGER | All machines. |
| distance_m | INTEGER | Treadmill, bike, elliptical. |
| avg_speed_kmh | REAL | Treadmill; computed from distance and time when both are given. |
| incline_pct | REAL | Treadmill. |
| level | INTEGER | Bike, elliptical, stairs (resistance or speed level). |
| floors | INTEGER | Stairs. |
| steps | INTEGER | Stairs. |
| avg_heart_rate | INTEGER | Optional, from the machine or a watch. |
| calories | INTEGER | Optional, as shown by the machine. |

## Body (phase 7, migration 5, W38)

### `measurement_types`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | Seeded with fixed ids: `body-weight`, `waist`, `hips`, `chest`, `thigh`, `arm`; new types get random ids. |
| name | TEXT NOT NULL | Seeded: Body weight (kg), Waist, Hips, Chest, Thigh, Arm (cm). You can add, rename and hide; names are unique (case and ё ignored). At most 30 types. |
| unit | TEXT NOT NULL | `kg`, `cm` or `%`; changes only while the type has no values. |
| position | INTEGER NOT NULL | Seeded 1–6; new types go last. Reordering is not offered yet. |
| archived | INTEGER NOT NULL DEFAULT 0 | Hidden from the list and the day form; values are kept. |

### `measurements`

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| type_id | TEXT NOT NULL → measurement_types ON DELETE CASCADE | |
| date | TEXT NOT NULL | Local date; one value per type per day (unique index `measurements_type_date`; saving the day again replaces it). |
| value | REAL NOT NULL | Above 0, at most 400 kg, 300 cm or 100 %; rounded to 0.01. |
| note | TEXT | Not used by the screens yet. |

## Settings

`settings(key TEXT PK, value TEXT)`: `first_opened_on`; `last_backup_on` (the day of the last backup file shared or downloaded, W41); for the backup reminder (W41), `changed_since_backup` (`1` once anything is added, changed or deleted after the last backup — every write but the backup ones and the snooze) and `backup_snoozed_until` (the day "Not now" ends). A backup file carries all three as if just backed up: that day, nothing changed, no snooze. No schema change: plain keys. No theme: the app is dark only (W19); the `theme` key written by phase 0 is ignored.

## Analytics (phase 6, W36, W39) — computed, never stored

Only **counted** sets of **finished** workouts take part; uncounted sets (warm-ups) and workouts in progress are left out. An exercise done twice in one workout counts as one workout.

| Measure | How |
| --- | --- |
| Top weight | Heaviest `weight_kg` of a counted set in the workout. |
| Estimated 1-rep max | Epley: weight × (1 + reps / 30), from sets of 1–12 reps (1 rep = the weight); the best set of the workout. |
| Volume | Σ weight × reps over counted sets with both. |
| Best reps | Most reps at the workout's top weight; with no weight, most reps in a set. |
| Bodyweight / timed | Best and total reps; longest and total time; added weight when there is one. |
| Personal records | Marked ★ in the Strength overview, chart and table (W39). A top weight heavier than every earlier workout's, or more reps than ever at a weight lifted before (or heavier); for sets without weight, more reps than ever. A first workout sets none. Listed newest first. |
| Plan vs actual | Over the 28 days up to today, in finished workouts of a plan day: planned sets (snapshot) and sets done towards them (each exercise up to its planned sets, warm-ups included); skipped exercises; exercises added (not swaps). |
| Best set (W39) | The lead number: top weight with its reps (reps alone without weight; the longest set for timed exercises). |
| Change (W39) | One workout against an earlier one: a different top weight decides (± kg), else the reps at it (± reps); time for timed. Up, same or down. |
| Period (W39) | 4 weeks (28 days), 3 months (91 days) or everything, up to today. The period's change runs from the last workout before it (everything: the first ever), else the first in it; a single workout ever has none. |
| Treadmill | Distance, time, average speed, incline. |
| Bike / elliptical | Distance, time, average speed, level. |
| Stairs | Floors, time, level, steps. |
| Body (phase 7) | Each measurement over time: the chart of the last 12 entries with the change across it, and the change since the first entry in the list. |

## Your notes in this model

`#1 TOP + BODY` → plan day 1 of the active plan.

| Note line | Stored as |
| --- | --- |
| Upper block thrust @30kg ?,10,7 | exercise `weight`; sets: 30 kg not counted · 30 × 10 · 30 × 7 |
| Pull up to the chin so that the elbows always point down | the exercise's `description` |
| Squats in Smith — @20kg (10x2) — 5,3 | exercise `plates`; sets 20 × 5 · 20 × 3 (shown as 10 × 2) |
| Next time, reduce it to 7.5 × 2 | `next_notes` on Squats in Smith |
| Smith 5x2 | another set of the same exercise at 10 kg (5 × 2) |
| Shin flexion — unchecked | `workout_exercises.status = skipped` |
| Breeding @40kg 12, then free weight @20kg (+5) each side | Breeding: 40 × 12; a second exercise with `substitute_for` → Breeding |
| Flounder in the simulator @20kg without counting | a set of 20 kg, `counted = 0` |
| Box @20kg 18,13 | exercise "Box" (core); 20 × 18 · 20 × 13 |

## Backups (phase 3)

A backup file (`workout-YYYY-MM-DD.workouts`) is the whole SQLite image with a 40-byte header, saved through the Share sheet:

| Bytes | Content |
| --- | --- |
| 0–3 | `WKTB` |
| 4–7 | Schema version, unsigned big-endian |
| 8–39 | SHA-256 of the image |
| 40– | The SQLite image |

Restore, after a confirmation: the header and checksum must match and the schema must not be newer than the app; the image is opened, upgraded by the migrations if older, checked with `PRAGMA quick_check`, and only then replaces the database and is saved (W5).
