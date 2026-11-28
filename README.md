# Workout

A personal iPhone app for tracking strength workouts, cardio and body measurements. A Home Screen web app; data stays on the phone. Version 0.0.1 (phases 0–1 done: setup and design; the real screens start in phase 2).

Plan: [PLAN.md](PLAN.md). Data model: [docs/DATA_MODEL.md](docs/DATA_MODEL.md). Notes for AI agents: [AGENTS.md](AGENTS.md).

## Running

Needs Node.js 22+.

```bash
npm install
```

```bash
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Static files in `dist/` |
| `npm run preview` | Serve the built app |
| `npm run typecheck` | Type-check |
| `npm test` | Tests (Vitest) on the same SQLite WebAssembly as the phone |

## Install on iPhone

The app is published at https://k-coder-design.github.io/workout/ on every push to `main` (`.github/workflows/pages.yml`). Only the app's code is there; workouts stay on the phone.

1. Open the link in **Safari** on the iPhone.
2. Share → **Add to Home Screen** → Add.
3. Open Workout from the Home Screen icon and use it only from there: Safari and the Home Screen app keep separate data.

Updates arrive by themselves. Removing the icon deletes the data: keep backups once they arrive (phase 3).
