# Workout tracker

A personal iPhone app for tracking strength workouts, cardio and body measurements. A Home Screen web app; data stays on the phone. Version 0.0.1 (phase 0 — setup). Working name.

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

Installing on the iPhone arrives with GitHub Pages after phase 1.
