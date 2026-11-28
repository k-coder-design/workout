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
| W17 | **Name: Workout** — chosen over Rep, Forge, Surge, Stride, Grit and Ember. | 28.11.2026 |
| W18 | **Style A "Chalk"**: Archivo (bundled with the app), off-white `#F2F0EB` background, cards `#FBFAF7`, graphite ink `#1C1D1F`, muted `#5E6166`, signal orange `#C2410C` (white text on it 5.2:1); dark theme `#131416` / `#1E1F22` / `#EDEEF0` / `#A2A6AD` / orange `#FF8A4C` with dark text. Firm 10 px cards, 8 px buttons, uppercase letter-spaced labels. **Icon**: see W21. Options canvas: https://claude.ai/artifact/8DzZx3r3DX8rRjFPdQYeY9 (round 1). | 28.11.2026 |
| W19 | **Dark only** — the app uses the dark Chalk palette of W18 always; no light theme and no Appearance setting. The phase 0 appearance switch goes away when the real screens are built. | 28.11.2026 |
| W20 | **A planned workout can include unplanned exercises**: "+ Exercise" during a workout adds any exercise from the library (or a new one); it is marked as added, does not change the plan, and counts as extra in plan vs actual. | 28.11.2026 |
| W21 | **Icon: a flexed arm as an orange-to-pink gradient line** (`#FF8A4C` → `#FF5C8A`) on the app's near-black `#131416`, the arm running off the right edge. Chosen from four rounds on the canvas's "Icon options" page (option 2 of round 3). Source `build/icon.svg`, PNGs from `swift scripts/render-icons.swift`. | 28.11.2026 |
| W22 | **Library and plan rules (phase 2)**: exercise names are unique in the library (ignoring case and ё); an exercise used in a plan can be archived but not deleted, and archived ones leave the library and pickers while plans keep them. The first plan becomes active; "Start another plan" makes the new one active and keeps the old one under Other plans; deleting the active plan activates the oldest one left. Targets: one reps number means exact; plates weights are typed per side and stored × 2 (W9); weights in 0.25 kg steps. Archivo comes from the `@fontsource-variable/archivo` package, bundled into the build (it has no Cyrillic, so Russian names use the system font). | 28.11.2026 |
| W23 | **A simpler Plan tab** (canvas page "Round 3 — simpler plan", after "I don't understand how to work with the app"): the Plan tab is only the active plan, on one screen, days always open. An empty plan shows "Make your plan in two steps" and "+ Add Day 1", which makes a plan called "My plan" if there is none. A day's name is typed in place (empty means "Day N"). An exercise is added by typing its name into the day and pressing Add: the library exercise with that name (case and ё ignored) or a new one logged by weight; names used before show as chips. Tapping an exercise opens + / − steppers for sets, weight and reps, a "Per side × 2" switch (turns the exercise into plates, W9, keeping the total), a cue, and "More options" for bodyweight or timed. The library moved out of the Plan tab to More and the plan's ⋯ menu; other plans stay under the ⋯ menu ("Rename, switch or start a plan"); a day's ⋯ holds its note, its place and Delete. A dismissible tip explains the rotation. No text entry for the whole plan: rejected in favour of adding days and exercises directly. | 28.11.2026 |

## Open questions

- **Target screen** — assumed the same iPhone as Tide (13 Pro Max, 428 × 926 pt), also checked at 375 pt. To confirm.

## Web app limits on iPhone

- **Removing the Home Screen icon deletes the data** — backups (phase 3) are essential.
- **Reminders**: a web app cannot schedule local notifications without a server; an iOS Shortcuts automation can open the app instead.
- **No widget**; a Shortcut on the Home Screen can open the app straight on a new workout.
- **Apple Health** cannot be read from a web app; a one-time import goes through a script on the Mac (as Tide T12).

## Phases

0. **Setup** ✅ (28.11.2026, v0.0.1) — decisions W1–W16; the project builds and runs; storage works (W5) with tests; offline updates (W6); data model approved 28.11.2026 ([docs/DATA_MODEL.md](docs/DATA_MODEL.md)). A placeholder screen shows the storage status and an appearance switch; checked in a desktop browser at 428 × 926: the choice survives a reload. Not checked yet on the iPhone (needs GitHub Pages, phase 1).
1. **Design** ✅ (approved 28.11.2026, canvas https://claude.ai/artifact/8DzZx3r3DX8rRjFPdQYeY9) — round 1: name Workout (W17), style Chalk (W18), dark only (W19). Round 2: clickable dark screens at 390 × 844 — Today, Workout in progress (with "+ Exercise", W20), Cardio, Calendar, Progress, Plan, Exercise library, Exercise page, Body, More. Round 2 approved 28.11.2026. Published 28.11.2026: public repository https://github.com/k-coder-design/workout, the app at https://k-coder-design.github.io/workout/ (GitHub Pages, every push to `main` after typecheck, tests and build). Checked in a desktop browser: the page opens, the database saves, offline mode is installed. Not checked yet on the iPhone. App icon chosen 28.11.2026 (W21).
2. **Exercise library and plans** ✅ (28.11.2026, v0.0.3) — the real dark screens replace the phase 0 placeholder (no Appearance switch, W19): a tab bar (Today, Plan, Calendar, Progress, More); Plan with the active plan's days in order, each with exercises and optional targets (sets, reps range, weight, duration, a cue), add / rename / reorder / delete days and exercises, switch or start plans; the exercise library with search in English or Russian (case and ё ignored), muscle group filter, an exercise page (description with tappable links, link list, archive, delete) and form; Today previews the next day (Start workout waits for phase 3); Calendar and Progress say what is coming. Rules: W22. Schema migration 2. Tests: 17 (library, plans, migrations, storage). Checked in a desktop browser at 428 × 926 and 375 × 812: a phase 0 database upgrades, a plan with a day and a plates exercise shows "2 × 5 · 10 × 2 kg", Russian search finds "Жим лёжа" from "ЛЕЖА", everything survives a reload. Not checked yet on the iPhone.
   **Simpler Plan tab** ✅ (28.11.2026, v0.0.4, W23) — rebuilt after the round 3 mockups: add a day, type exercises into it, tap one for steppers; the library moved to More. Existing plans are kept as they were (no schema change). Tests: 20. Checked in a desktop browser at 390 × 844: from an empty phone, two days with five exercises (one in Russian, one added from a chip), "Per side × 2" saved as "4 × 10 · 12.5 × 2 kg", Today shows "Day 1 of 2" and what comes after, a day moved earlier, everything survives a reload, no console errors. Not checked yet on the iPhone.
3. **Logging workouts** — Today with the next day of the plan or a spontaneous workout; set by set with pre-fill (W8), per-side weights (W9), uncounted sets (W12), skip, swap, add an exercise; comments on workout, exercise and set; notes for next time; edit past workouts and dates; backup and restore. **First version for the gym.**
4. **Cardio** — the machines of W13, alone or inside a workout.
5. **Calendar and history** — a month calendar of workouts and cardio, day details, streak, workouts per week.
6. **Progress** — per exercise: top weight, estimated 1-rep max, volume, best sets, records; plan vs actual; cardio trends.
7. **Body** — body weight and measurements with charts (W16).
8. **Extras** — weekly backup reminder, a Shortcut for a quick workout, cardio from Apple Health through a Mac script.
