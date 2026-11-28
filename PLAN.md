# Workout tracker — plan

A personal iPhone app for tracking strength workouts, cardio and body measurements: a plan of workout days in rotation, logging set by set in the gym, spontaneous workouts, comments, a calendar and progress per exercise. Working name until phase 1 picks the real one. Data model: [docs/DATA_MODEL.md](docs/DATA_MODEL.md).

## Decisions

| # | Decision | Date |
| --- | --- | --- |
| W1 | **iPhone only, stack as Tide** — a Home Screen web app (React 19, Vite, TypeScript, SQLite WebAssembly in a Worker), published on GitHub Pages. Not native Swift: with a free Apple ID an Xcode app stops opening after 7 days (Recallo D57). No Mac version, no sync. | 28.11.2026 |
| W2 | **For personal use only**: interface in English, no onboarding, no App Store. | 28.11.2026 |
| W3 | **No app lock and no encryption** — workout data is not sensitive; this keeps storage and backups simple. Data stays on the phone; backups are files saved through the Share sheet. | 28.11.2026 |
| W4 | **Plans**: my own plan of workout days that rotate in order (#1 → #2 → … → #1); Today suggests the next one, any day or an empty workout can be started instead. **Targets are optional per exercise** (sets, a reps range, a weight, a duration). A workout copies the plan when it starts, so changing a plan never changes past workouts. | 28.11.2026 |
| W5 | **Storage as built (phase 0)**: the database lives in memory in the Worker; after every change its whole image goes to one of two files in the phone's private storage (OPFS) in turn, each with a save number and a SHA-256 checksum, so a save cut off mid-write falls back to the previous file. Unreadable files stop the app instead of starting empty over them; so do missing files after an earlier save (a note in IndexedDB, as Tide T24). | 28.11.2026 |
| W6 | **Offline and automatic updates as in Tide (T20)**: a service worker keeps the app on the phone; a new version installs by itself at a quiet moment, never while a field is in focus or a save is running. | 28.11.2026 |
| W7 | **Public GitHub repository and GitHub Pages**, as Recallo and Tide. Created once the name is chosen (end of phase 1), so the address does not change later. Only code is published; workout data never leaves the phone. | 28.11.2026 |
| W8 | **Weight is logged per set**, copied from the previous set; a new exercise is pre-filled from the last time it was done (sets and weights; reps as hints). | 28.11.2026 |
| W9 | **Plate-loaded machines** (Smith machine etc.): weight entered **per side**, shown as "10 × 2 = 20 kg", stored as the total; the bar is not counted. | 28.11.2026 |
| W10 | **Exercise descriptions: text and links only** — no photos or videos stored in the app. | 28.11.2026 |
| W11 | **One exercise name in any language** (English or Russian). Search ignores case and treats ё as е. | 28.11.2026 |
| W12 | **Sets can be "done but not counted"** (`?` and "without counting" in the old notes): they count as sets, not in reps, volume or records. | 28.11.2026 |
| W13 | **Cardio machines**: treadmill (time, distance, speed, incline), bike and elliptical (time, distance, level), stair climber (time, floors or steps, level); heart rate and calories optional. Logged alone or inside a workout. | 28.11.2026 |
| W14 | **Logging in the gym, set by set, no rest timer.** | 28.11.2026 |
| W15 | **No import of old notes** — history starts with the first workout in the app. | 28.11.2026 |
| W16 | **Body tracking**: body weight and measurements (waist, hips, chest, thigh, arm, own types), each with a chart. | 28.11.2026 |

## Open questions

- **App name** — options in phase 1.
- **Target screen** — assumed the same iPhone as Tide (13 Pro Max, 428 × 926 pt), also checked at 375 pt. To confirm.

## Web app limits on iPhone

- **Removing the Home Screen icon deletes the data** — backups (phase 3) are essential.
- **Reminders**: a web app cannot schedule local notifications without a server; an iOS Shortcuts automation can open the app instead.
- **No widget**; a Shortcut on the Home Screen can open the app straight on a new workout.
- **Apple Health** cannot be read from a web app; a one-time import goes through a script on the Mac (as Tide T12).

## Phases

0. **Setup** ✅ (28.11.2026, v0.0.1) — decisions W1–W16; the project builds and runs; storage works (W5) with tests; offline updates (W6); data model approved 28.11.2026 ([docs/DATA_MODEL.md](docs/DATA_MODEL.md)). A placeholder screen shows the storage status and an appearance switch; checked in a desktop browser at 428 × 926: the choice survives a reload. Not checked yet on the iPhone (needs GitHub Pages, phase 1).
1. **Design** — app name, style, colours and type (light and dark), icon, clickable mockups at iPhone size: Today, Workout in progress, Plan, Exercise page, Library, Calendar, Progress, Cardio, Body, Settings. Approved on a canvas. Then the GitHub repository and Pages (W7).
2. **Exercise library and plans** — exercises (name, kind, muscle group, description, links), search; plans with workout days in order and optional targets; one active plan.
3. **Logging workouts** — Today with the next day of the plan or a spontaneous workout; set by set with pre-fill (W8), per-side weights (W9), uncounted sets (W12), skip, swap, add an exercise; comments on workout, exercise and set; notes for next time; edit past workouts and dates; backup and restore. **First version for the gym.**
4. **Cardio** — the machines of W13, alone or inside a workout.
5. **Calendar and history** — a month calendar of workouts and cardio, day details, streak, workouts per week.
6. **Progress** — per exercise: top weight, estimated 1-rep max, volume, best sets, records; plan vs actual; cardio trends.
7. **Body** — body weight and measurements with charts (W16).
8. **Extras** — weekly backup reminder, a Shortcut for a quick workout, cardio from Apple Health through a Mac script.
