import type {
  CardioMachine,
  ExerciseKind,
  LastTime,
  MuscleGroup,
  NextNote,
  SetInput,
  StartWorkoutInput,
  Workout,
  WorkoutExercise,
  WorkoutExerciseStatus,
  WorkoutInput,
  WorkoutSet,
  WorkoutStatus,
  WorkoutStreak,
  WorkoutSummary
} from '../../shared/types'
import { lastCardio, toCardio, type CardioRow } from './cardio'
import type { Context } from './context'
import { DomainError } from './errors'
import { ExerciseService, toSummary } from './exercises'
import { cleanText, requiredName } from './text'

const MAX_EXERCISES = 60
const MAX_SETS = 50
/** Workouts a week that keep the streak going (W35, the round 2 Calendar: "2+ workouts every week"). */
const WEEKLY_TARGET = 2

/**
 * A workout, not cardio on its own (W35): it has sets, or nothing at all is logged in it yet — only a workout with
 * cardio numbers and no sets counts as cardio. SQL on `workouts w`.
 */
const IS_WORKOUT = `(EXISTS (SELECT 1 FROM workout_exercises we JOIN sets s ON s.workout_exercise_id = we.id WHERE we.workout_id = w.id)
  OR NOT EXISTS (SELECT 1 FROM workout_exercises we JOIN cardio_details c ON c.workout_exercise_id = we.id WHERE we.workout_id = w.id))`

/** An exercise of a planned workout that came from the plan (not added, not a swap). SQL on `workout_exercises we`. */
export const FROM_PLAN = `(we.substitute_for IS NULL AND (we.plan_item_id IS NOT NULL OR we.planned_sets IS NOT NULL OR we.planned_reps_min IS NOT NULL
  OR we.planned_weight_kg IS NOT NULL OR we.planned_duration_s IS NOT NULL))`

const epochDay = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d) / 86_400_000
}
const fromEpochDay = (n: number): string => new Date(n * 86_400_000).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string): number => epochDay(to) - epochDay(from)
export const addDays = (date: string, days: number): string => fromEpochDay(epochDay(date) + days)
/** The Monday of a date's week (weeks start on Monday). Day 0 of the epoch, 1970-01-01, was a Thursday. */
export const mondayOf = (date: string): string => {
  const n = epochDay(date)
  return fromEpochDay(n - ((n + 3) % 7))
}

interface WorkoutRow {
  id: string
  date: string
  plan_day_id: string | null
  title: string
  status: WorkoutStatus
  started_at: string | null
  finished_at: string | null
  comment: string | null
}

interface ExerciseRow {
  id: string
  workout_id: string
  position: number
  plan_item_id: string | null
  status: WorkoutExerciseStatus
  substitute_for: string | null
  planned_sets: number | null
  planned_reps_min: number | null
  planned_reps_max: number | null
  planned_weight_kg: number | null
  planned_duration_s: number | null
  comment: string | null
  cue: string | null
  ex_id: string
  ex_name: string
  ex_kind: ExerciseKind
  ex_machine: CardioMachine | null
  ex_group: MuscleGroup | null
  ex_archived: number
}

interface SetRow {
  id: string
  workout_exercise_id: string
  weight_kg: number | null
  reps: number | null
  counted: number
  duration_s: number | null
  comment: string | null
}

interface NoteRow {
  id: string
  exercise_id: string
  text: string
  from_workout_id: string | null
  created_at: string
  done_at: string | null
}

const toSet = (r: SetRow): WorkoutSet => ({
  id: r.id,
  weightKg: r.weight_kg,
  reps: r.reps,
  counted: r.counted === 1,
  durationS: r.duration_s,
  comment: r.comment
})

const toNote = (r: NoteRow): NextNote => ({
  id: r.id,
  exerciseId: r.exercise_id,
  text: r.text,
  fromWorkoutId: r.from_workout_id,
  createdAt: r.created_at,
  doneAt: r.done_at
})

/** YYYY-MM-DD that is a real calendar date. */
export function validDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new DomainError('VALIDATION', 'Date: YYYY-MM-DD')
  const [y, m, d] = value.split('-').map(Number) as [number, number, number]
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 2000 || y > 2100) {
    throw new DomainError('VALIDATION', 'That date does not exist')
  }
  return value
}

/** Checks a logged set (W8, W9, W12). Weights are totals in 0.25 kg steps. */
export function validSet(input: SetInput | undefined): SetInput {
  if (typeof input !== 'object' || input === null) throw new DomainError('VALIDATION', 'Nothing to save')
  const counted = input.counted !== false
  let weightKg: number | null = null
  if (input.weightKg !== null && input.weightKg !== undefined) {
    const w = input.weightKg
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 0 || w > 1000) throw new DomainError('VALIDATION', 'Weight: from 0 to 1000 kg')
    if (Math.abs(w * 4 - Math.round(w * 4)) > 1e-9) throw new DomainError('VALIDATION', 'Weight: in steps of 0.25 kg')
    weightKg = Math.round(w * 4) / 4
  }
  const whole = (value: number | null | undefined, field: string, max: number): number | null => {
    if (value === null || value === undefined) return null
    if (!Number.isInteger(value) || value < 1 || value > max) throw new DomainError('VALIDATION', `${field}: a whole number from 1 to ${max}`)
    return value
  }
  const reps = counted ? whole(input.reps, 'Reps', 500) : null
  const durationS = whole(input.durationS, 'Time', 36000)
  if (counted && reps === null && durationS === null) throw new DomainError('VALIDATION', 'Enter the reps, or mark the set as not counted')
  return { weightKg, reps, counted, durationS, comment: cleanText(input.comment, 'Comment', 500) }
}

/**
 * Workouts (phase 3): a plan day copied when it starts (W4) or an empty workout, logged set by set (W14).
 * One workout is in progress at a time; finished ones stay editable, date included.
 */
export class WorkoutService {
  constructor(private readonly ctx: Context) {}

  /** The workout in progress, or null. */
  current(): Workout | null {
    const id = this.ctx.db.prepare("SELECT id FROM workouts WHERE status = 'in_progress'").pluck().get() as string | undefined
    return id === undefined ? null : this.get(id)
  }

  get(id: string): Workout {
    const w = this.row(id)
    const exerciseRows = this.ctx.db
      .prepare(
        `SELECT we.*, pi.note AS cue, e.id AS ex_id, e.name AS ex_name, e.kind AS ex_kind, e.cardio_machine AS ex_machine,
                e.muscle_group AS ex_group, e.archived AS ex_archived
         FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id LEFT JOIN plan_items pi ON pi.id = we.plan_item_id
         WHERE we.workout_id = ? ORDER BY we.position`
      )
      .all(id) as ExerciseRow[]
    const setRows = this.ctx.db
      .prepare(
        `SELECT s.id, s.workout_exercise_id, s.weight_kg, s.reps, s.counted, s.duration_s, s.comment
         FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id WHERE we.workout_id = ? ORDER BY s.position`
      )
      .all(id) as SetRow[]
    const cardioRows = this.ctx.db
      .prepare('SELECT c.* FROM cardio_details c JOIN workout_exercises we ON we.id = c.workout_exercise_id WHERE we.workout_id = ?')
      .all(id) as Array<CardioRow & { workout_exercise_id: string }>
    const dayNumber =
      w.plan_day_id === null
        ? null
        : ((this.ctx.db
            .prepare('SELECT COUNT(*) + 1 FROM plan_days d, plan_days me WHERE me.id = ? AND d.plan_id = me.plan_id AND d.position < me.position')
            .pluck()
            .get(w.plan_day_id) as number | undefined) ?? null)

    const exercises: WorkoutExercise[] = exerciseRows.map((r) => ({
      id: r.id,
      exercise: toSummary({
        id: r.ex_id,
        name: r.ex_name,
        kind: r.ex_kind,
        cardio_machine: r.ex_machine,
        muscle_group: r.ex_group,
        description: null,
        archived: r.ex_archived
      }),
      status: r.status,
      planned:
        r.plan_item_id === null && r.planned_sets === null && r.planned_reps_min === null && r.planned_weight_kg === null && r.planned_duration_s === null
          ? null
          : { sets: r.planned_sets, repsMin: r.planned_reps_min, repsMax: r.planned_reps_max, weightKg: r.planned_weight_kg, durationS: r.planned_duration_s },
      // Not from the plan and not a swap. (A row whose plan item was deleted later, with no targets, looks the same.)
      added:
        w.plan_day_id !== null &&
        r.plan_item_id === null &&
        r.substitute_for === null &&
        r.planned_sets === null &&
        r.planned_reps_min === null &&
        r.planned_weight_kg === null &&
        r.planned_duration_s === null,
      substituteFor: r.substitute_for,
      cue: r.cue,
      comment: r.comment,
      sets: setRows.filter((s) => s.workout_exercise_id === r.id).map(toSet),
      last: r.ex_kind === 'cardio' ? null : this.lastTime(r.ex_id, w),
      notes: this.openNotes(r.ex_id),
      cardio: ((row) => (row ? toCardio(row) : null))(cardioRows.find((c) => c.workout_exercise_id === r.id)),
      lastCardio: r.ex_kind === 'cardio' && r.ex_machine !== null ? lastCardio(this.ctx, r.ex_machine, w) : null
    }))
    return {
      id: w.id,
      date: w.date,
      title: w.title,
      status: w.status,
      planDayId: w.plan_day_id,
      dayNumber,
      startedAt: w.started_at,
      finishedAt: w.finished_at,
      comment: w.comment,
      exercises
    }
  }

  /** Latest workouts first (by date, then start). */
  recent(limit = 10): WorkoutSummary[] {
    return this.summaries('1 = 1', [], 'DESC', Math.max(1, Math.min(100, Math.floor(limit))))
  }

  /** Workouts from one date to another, both included, in the order they happened (the calendar, phase 5). */
  between(from: string, to: string): WorkoutSummary[] {
    const start = validDate(from)
    const end = validDate(to)
    if (end < start) throw new DomainError('VALIDATION', 'The end comes before the start')
    if (daysBetween(start, end) > 62) throw new DomainError('VALIDATION', 'At most 63 days at a time')
    return this.summaries('w.date BETWEEN ? AND ?', [start, end], 'ASC', 1000)
  }

  /**
   * The weekly streak (W35): weeks in a row, Monday to Sunday, with at least WEEKLY_TARGET workouts (cardio on its
   * own doesn't count). The week of `today` adds to the streak once it reaches the target and never breaks it,
   * since it isn't over yet.
   */
  streak(today: string): WorkoutStreak {
    const day = validDate(today)
    const rows = this.ctx.db.prepare(`SELECT w.date FROM workouts w WHERE w.date <= ? AND ${IS_WORKOUT}`).pluck().all(day) as string[]
    const perWeek = new Map<string, number>()
    for (const date of rows) perWeek.set(mondayOf(date), (perWeek.get(mondayOf(date)) ?? 0) + 1)
    const thisMonday = mondayOf(day)
    const thisWeek = perWeek.get(thisMonday) ?? 0
    let weeks = thisWeek >= WEEKLY_TARGET ? 1 : 0
    for (let monday = addDays(thisMonday, -7); (perWeek.get(monday) ?? 0) >= WEEKLY_TARGET; monday = addDays(monday, -7)) weeks++
    return { weeks, thisWeek, target: WEEKLY_TARGET }
  }

  private summaries(where: string, params: unknown[], order: 'ASC' | 'DESC', limit: number): WorkoutSummary[] {
    const rows = this.ctx.db
      .prepare(
        `SELECT w.id, w.date, w.title, w.status, w.started_at, w.finished_at, w.plan_day_id,
                (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id
                   AND (EXISTS (SELECT 1 FROM sets s WHERE s.workout_exercise_id = we.id) OR EXISTS (SELECT 1 FROM cardio_details c WHERE c.workout_exercise_id = we.id))) AS exercise_count,
                (SELECT COUNT(*) FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id WHERE we.workout_id = w.id) AS set_count,
                (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id AND ${FROM_PLAN}) AS planned,
                (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id AND ${FROM_PLAN} AND we.status = 'done') AS planned_done,
                (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id AND we.status = 'skipped') AS skipped,
                (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id AND w.plan_day_id IS NOT NULL AND NOT ${FROM_PLAN}
                   AND we.substitute_for IS NULL) AS added,
                ${IS_WORKOUT} AS is_workout
         FROM workouts w WHERE ${where} ORDER BY w.date ${order}, w.started_at ${order}, w.created_at ${order} LIMIT ?`
      )
      .all(...params, limit) as Array<
      WorkoutRow & { exercise_count: number; set_count: number; planned: number; planned_done: number; skipped: number; added: number; is_workout: number }
    >
    const cardio = this.ctx.db.prepare(
      `SELECT e.cardio_machine, c.* FROM cardio_details c JOIN workout_exercises we ON we.id = c.workout_exercise_id
       JOIN exercises e ON e.id = we.exercise_id WHERE we.workout_id = ? AND e.cardio_machine IS NOT NULL ORDER BY we.position`
    )
    return rows.map((r) => ({
      id: r.id,
      date: r.date,
      title: r.title,
      status: r.status,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
      kind: r.is_workout === 1 ? 'workout' : 'cardio',
      exerciseCount: r.exercise_count,
      setCount: r.set_count,
      planned: r.plan_day_id === null ? null : r.planned,
      plannedDone: r.planned_done,
      skipped: r.skipped,
      added: r.added,
      cardio: (cardio.all(r.id) as Array<CardioRow & { cardio_machine: CardioMachine }>).map((c) => ({ machine: c.cardio_machine, details: toCardio(c) }))
    }))
  }

  /** Starts a plan day (its exercises and targets are copied, W4) or an empty workout. */
  start(input: StartWorkoutInput): Workout {
    const date = validDate(input?.date)
    if (this.ctx.db.prepare("SELECT 1 FROM workouts WHERE status = 'in_progress'").get() !== undefined) {
      throw new DomainError('VALIDATION', 'Finish the workout in progress first')
    }
    const id = this.ctx.newId()
    const now = this.ctx.now()
    this.ctx.db.transaction(() => {
      let title = cleanText(input.title ?? null, 'Title', 80) ?? 'Workout'
      const dayId = input.planDayId ?? null
      if (dayId !== null) {
        const day = this.ctx.db.prepare('SELECT name FROM plan_days WHERE id = ?').get(dayId) as { name: string } | undefined
        if (!day) throw new DomainError('NOT_FOUND', 'Day not found')
        title = day.name
      }
      this.ctx.db
        .prepare(
          `INSERT INTO workouts (id, date, plan_day_id, title, status, started_at, finished_at, comment, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'in_progress', ?, NULL, NULL, ?, ?)`
        )
        .run(id, date, dayId, title, now, now, now)
      if (dayId !== null) {
        const items = this.ctx.db
          .prepare(
            `SELECT id, exercise_id, target_sets, target_reps_min, target_reps_max, target_weight_kg, target_duration_s
             FROM plan_items WHERE plan_day_id = ? ORDER BY position`
          )
          .all(dayId) as Array<{
          id: string
          exercise_id: string
          target_sets: number | null
          target_reps_min: number | null
          target_reps_max: number | null
          target_weight_kg: number | null
          target_duration_s: number | null
        }>
        const insert = this.ctx.db.prepare(
          `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, plan_item_id, status, substitute_for,
             planned_sets, planned_reps_min, planned_reps_max, planned_weight_kg, planned_duration_s, comment)
           VALUES (?, ?, ?, ?, ?, 'pending', NULL, ?, ?, ?, ?, ?, NULL)`
        )
        items.forEach((item, position) =>
          insert.run(
            this.ctx.newId(),
            id,
            item.exercise_id,
            position,
            item.id,
            item.target_sets,
            item.target_reps_min,
            item.target_reps_max,
            item.target_weight_kg,
            item.target_duration_s
          )
        )
      }
    })()
    return this.get(id)
  }

  /** Title, date and comment — also for a finished workout (logging a past day). */
  update(id: string, input: WorkoutInput): Workout {
    this.row(id)
    const title = requiredName(input?.title, 'Title', 80)
    const date = validDate(input?.date)
    const comment = cleanText(input?.comment, 'Comment', 2000)
    this.ctx.db.prepare('UPDATE workouts SET title = ?, date = ?, comment = ?, updated_at = ? WHERE id = ?').run(title, date, comment, this.ctx.now(), id)
    return this.get(id)
  }

  finish(id: string): Workout {
    const w = this.row(id)
    if (w.status === 'done') return this.get(id)
    const now = this.ctx.now()
    this.ctx.db.prepare("UPDATE workouts SET status = 'done', finished_at = ?, updated_at = ? WHERE id = ?").run(now, now, id)
    return this.get(id)
  }

  delete(id: string): void {
    this.row(id)
    this.ctx.db.prepare('DELETE FROM workouts WHERE id = ?').run(id)
  }

  /** An exercise not in the plan (W20), by name: from the library or new. */
  addExerciseByName(workoutId: string, name: string): Workout {
    this.row(workoutId)
    return this.ctx.db.transaction(() => {
      const exerciseId = new ExerciseService(this.ctx).findOrCreate(name)
      const count = this.exerciseCount(workoutId)
      this.insertExercise(workoutId, exerciseId, count, null)
      return this.touch(workoutId)
    })()
  }

  /** Replaces an exercise with another one right after it; the replaced one is marked skipped if it has no sets. */
  swapExercise(workoutExerciseId: string, name: string): Workout {
    const original = this.exerciseRow(workoutExerciseId)
    return this.ctx.db.transaction(() => {
      const exerciseId = new ExerciseService(this.ctx).findOrCreate(name)
      this.ctx.db.prepare('UPDATE workout_exercises SET position = position + 1 WHERE workout_id = ? AND position > ?').run(original.workout_id, original.position)
      this.insertExercise(original.workout_id, exerciseId, original.position + 1, workoutExerciseId)
      if (this.setCount(workoutExerciseId) === 0) this.ctx.db.prepare("UPDATE workout_exercises SET status = 'skipped' WHERE id = ?").run(workoutExerciseId)
      return this.touch(original.workout_id)
    })()
  }

  /** Skip an exercise without sets, or bring a skipped one back. */
  setExerciseStatus(workoutExerciseId: string, status: 'pending' | 'skipped'): Workout {
    const row = this.exerciseRow(workoutExerciseId)
    if (status !== 'pending' && status !== 'skipped') throw new DomainError('VALIDATION', 'Unknown status')
    const logged = this.setCount(workoutExerciseId) > 0 || this.ctx.db.prepare('SELECT 1 FROM cardio_details WHERE workout_exercise_id = ?').get(workoutExerciseId) !== undefined
    if (status === 'skipped' && logged) throw new DomainError('VALIDATION', 'This exercise is already logged. Clear it to skip it.')
    const next = status === 'pending' && logged ? 'done' : status
    this.ctx.db.prepare('UPDATE workout_exercises SET status = ? WHERE id = ?').run(next, workoutExerciseId)
    return this.touch(row.workout_id)
  }

  commentExercise(workoutExerciseId: string, comment: string | null): Workout {
    const row = this.exerciseRow(workoutExerciseId)
    this.ctx.db.prepare('UPDATE workout_exercises SET comment = ? WHERE id = ?').run(cleanText(comment, 'Comment', 1000), workoutExerciseId)
    return this.touch(row.workout_id)
  }

  /** Takes an exercise out of the workout, with its sets. */
  removeExercise(workoutExerciseId: string): Workout {
    const row = this.exerciseRow(workoutExerciseId)
    this.ctx.db.transaction(() => {
      this.ctx.db.prepare('DELETE FROM workout_exercises WHERE id = ?').run(workoutExerciseId)
      const ids = this.ctx.db.prepare('SELECT id FROM workout_exercises WHERE workout_id = ? ORDER BY position').pluck().all(row.workout_id) as string[]
      const update = this.ctx.db.prepare('UPDATE workout_exercises SET position = ? WHERE id = ?')
      ids.forEach((id, position) => update.run(position, id))
    })()
    return this.touch(row.workout_id)
  }

  addSet(workoutExerciseId: string, input: SetInput): Workout {
    const row = this.exerciseRow(workoutExerciseId)
    const set = validSet(input)
    const count = this.setCount(workoutExerciseId)
    if (count >= MAX_SETS) throw new DomainError('VALIDATION', `An exercise has at most ${MAX_SETS} sets`)
    this.ctx.db.transaction(() => {
      this.ctx.db
        .prepare(
          `INSERT INTO sets (id, workout_exercise_id, position, weight_kg, reps, counted, duration_s, comment, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(this.ctx.newId(), workoutExerciseId, count, set.weightKg, set.reps, set.counted ? 1 : 0, set.durationS, set.comment, this.ctx.now())
      this.ctx.db.prepare("UPDATE workout_exercises SET status = 'done' WHERE id = ?").run(workoutExerciseId)
    })()
    return this.touch(row.workout_id)
  }

  updateSet(setId: string, input: SetInput): Workout {
    const workoutId = this.workoutOfSet(setId)
    const set = validSet(input)
    this.ctx.db
      .prepare('UPDATE sets SET weight_kg = ?, reps = ?, counted = ?, duration_s = ?, comment = ? WHERE id = ?')
      .run(set.weightKg, set.reps, set.counted ? 1 : 0, set.durationS, set.comment, setId)
    return this.touch(workoutId)
  }

  deleteSet(setId: string): Workout {
    const workoutId = this.workoutOfSet(setId)
    const exerciseId = this.ctx.db.prepare('SELECT workout_exercise_id FROM sets WHERE id = ?').pluck().get(setId) as string
    this.ctx.db.transaction(() => {
      this.ctx.db.prepare('DELETE FROM sets WHERE id = ?').run(setId)
      const ids = this.ctx.db.prepare('SELECT id FROM sets WHERE workout_exercise_id = ? ORDER BY position').pluck().all(exerciseId) as string[]
      const update = this.ctx.db.prepare('UPDATE sets SET position = ? WHERE id = ?')
      ids.forEach((id, position) => update.run(position, id))
      if (ids.length === 0) this.ctx.db.prepare("UPDATE workout_exercises SET status = 'pending' WHERE id = ? AND status = 'done'").run(exerciseId)
    })()
    return this.touch(workoutId)
  }

  /** A note shown the next time this exercise is logged. */
  addNote(exerciseId: string, text: string, fromWorkoutId: string | null): NextNote {
    if (this.ctx.db.prepare('SELECT 1 FROM exercises WHERE id = ?').get(exerciseId) === undefined) throw new DomainError('NOT_FOUND', 'Exercise not found')
    if (fromWorkoutId !== null) this.row(fromWorkoutId)
    const clean = requiredName(text, 'Note', 500)
    const id = this.ctx.newId()
    this.ctx.db
      .prepare('INSERT INTO next_notes (id, exercise_id, text, from_workout_id, created_at, done_at) VALUES (?, ?, ?, ?, ?, NULL)')
      .run(id, exerciseId, clean, fromWorkoutId, this.ctx.now())
    return this.note(id)
  }

  /** Ticks a note off (it stays in the exercise's history) or brings it back. */
  setNoteDone(noteId: string, done: boolean): NextNote {
    this.note(noteId)
    this.ctx.db.prepare('UPDATE next_notes SET done_at = ? WHERE id = ?').run(done ? this.ctx.now() : null, noteId)
    return this.note(noteId)
  }

  private note(id: string): NextNote {
    const row = this.ctx.db.prepare('SELECT * FROM next_notes WHERE id = ?').get(id) as NoteRow | undefined
    if (!row) throw new DomainError('NOT_FOUND', 'Note not found')
    return toNote(row)
  }

  private openNotes(exerciseId: string): NextNote[] {
    return (this.ctx.db.prepare('SELECT * FROM next_notes WHERE exercise_id = ? AND done_at IS NULL ORDER BY created_at').all(exerciseId) as NoteRow[]).map(toNote)
  }

  /** The sets of this exercise in the latest finished workout before this one (W8). */
  private lastTime(exerciseId: string, current: WorkoutRow): LastTime | null {
    const row = this.ctx.db
      .prepare(
        `SELECT we.id, w.id AS workout_id, w.date FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
         WHERE we.exercise_id = ? AND w.id <> ? AND w.status = 'done' AND EXISTS (SELECT 1 FROM sets s WHERE s.workout_exercise_id = we.id)
           AND (w.date < ? OR (w.date = ? AND COALESCE(w.started_at, '') < COALESCE(?, '')))
         ORDER BY w.date DESC, w.started_at DESC, we.position LIMIT 1`
      )
      .get(exerciseId, current.id, current.date, current.date, current.started_at) as { id: string; workout_id: string; date: string } | undefined
    if (!row) return null
    const sets = this.ctx.db
      .prepare('SELECT id, workout_exercise_id, weight_kg, reps, counted, duration_s, comment FROM sets WHERE workout_exercise_id = ? ORDER BY position')
      .all(row.id) as SetRow[]
    return { workoutId: row.workout_id, date: row.date, sets: sets.map(toSet) }
  }

  /** Adds an exercise to a workout at `position`; returns the new row's id. */
  insertExercise(workoutId: string, exerciseId: string, position: number, substituteFor: string | null): string {
    if (this.exerciseCount(workoutId) >= MAX_EXERCISES) throw new DomainError('VALIDATION', `A workout has at most ${MAX_EXERCISES} exercises`)
    const archived = this.ctx.db.prepare('SELECT archived FROM exercises WHERE id = ?').pluck().get(exerciseId) as number | undefined
    if (archived === undefined) throw new DomainError('NOT_FOUND', 'Exercise not found')
    const id = this.ctx.newId()
    this.ctx.db
      .prepare(
        `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, plan_item_id, status, substitute_for,
           planned_sets, planned_reps_min, planned_reps_max, planned_weight_kg, planned_duration_s, comment)
         VALUES (?, ?, ?, ?, NULL, 'pending', ?, NULL, NULL, NULL, NULL, NULL, NULL)`
      )
      .run(id, workoutId, exerciseId, position, substituteFor)
    return id
  }

  exerciseCount(workoutId: string): number {
    return this.ctx.db.prepare('SELECT COUNT(*) FROM workout_exercises WHERE workout_id = ?').pluck().get(workoutId) as number
  }

  private setCount(workoutExerciseId: string): number {
    return this.ctx.db.prepare('SELECT COUNT(*) FROM sets WHERE workout_exercise_id = ?').pluck().get(workoutExerciseId) as number
  }

  private row(id: string): WorkoutRow {
    const row = this.ctx.db.prepare('SELECT id, date, plan_day_id, title, status, started_at, finished_at, comment FROM workouts WHERE id = ?').get(id) as
      | WorkoutRow
      | undefined
    if (!row) throw new DomainError('NOT_FOUND', 'Workout not found')
    return row
  }

  private exerciseRow(id: string): { workout_id: string; position: number } {
    const row = this.ctx.db.prepare('SELECT workout_id, position FROM workout_exercises WHERE id = ?').get(id) as { workout_id: string; position: number } | undefined
    if (!row) throw new DomainError('NOT_FOUND', 'Exercise not found in the workout')
    return row
  }

  private workoutOfSet(setId: string): string {
    const id = this.ctx.db
      .prepare('SELECT we.workout_id FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id WHERE s.id = ?')
      .pluck()
      .get(setId) as string | undefined
    if (id === undefined) throw new DomainError('NOT_FOUND', 'Set not found')
    return id
  }

  touch(workoutId: string): Workout {
    this.ctx.db.prepare('UPDATE workouts SET updated_at = ? WHERE id = ?').run(this.ctx.now(), workoutId)
    return this.get(workoutId)
  }
}
