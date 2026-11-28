# Workout tracker — notes for AI agents

A personal iPhone Home Screen web app (React + Vite + TypeScript) for tracking workouts, cardio and body measurements. Same stack and architecture as Tide (`~/Documents/Tide`), without encryption or an app lock (W3). Plan and decisions — [PLAN.md](PLAN.md), data model — [docs/DATA_MODEL.md](docs/DATA_MODEL.md).

## Commands

- `npm install` — dependencies.
- `npm run dev` — development server; `npm run build` — static files in `dist/`.
- `npm run typecheck`, `npm test` — checks.

## Rules

- Data stays on the phone. Never add analytics, telemetry, external fonts or any network requests with user data.
- Everything in the repository is in English: code, comments, docs, test names — even when the discussion is in Russian. Exercise names typed by the user may be in any language (W11).
- Business rules live only in the domain layer (`src/core/domain`); the interface calls it through `src/ui/lib/client.ts`, never the database directly.
- Schema changes are new migrations appended to `src/core/db/migrations.ts`; never edit an applied one. Keep docs/DATA_MODEL.md in step.
- After user-visible changes, update PLAN.md (phase result, decision Wn) and the version in package.json (and package-lock.json).
- Versions follow Semantic Versioning, `MAJOR.MINOR.PATCH` (W33): PATCH for fixes that change nothing else (0.1.0 → 0.1.1); MINOR for new features that keep everything working — a new screen or option, a schema migration that upgrades data on its own (0.1.1 → 0.2.0, PATCH back to 0); MAJOR for breaking changes — the user must act, or older backups or saved data can no longer be opened (1.4.2 → 2.0.0). While MAJOR is 0 the app is still being built; 1.0.0 is the first version declared finished. Bump once per release (per push), by its biggest change.

- The app must fit iPhone 13 Pro Max (428 × 926 pt) and iPhone 14 Pro Max (430 × 932 pt) at the same time (W29): no fixed page widths, safe areas through `env(safe-area-inset-*)`, and check new screens at both sizes.

## Layout

- `src/core` — the domain layer and the database (runs in a Web Worker); `src/core/storage` — the save files.
- `src/worker` — the Worker entry and its browser storage (OPFS, IndexedDB).
- `src/shared` — types and the API contract between the interface and the core.
- `src/ui` — React screens.
