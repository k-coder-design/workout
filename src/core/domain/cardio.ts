import { CARDIO_MACHINES, type CardioDetails, type CardioInput, type CardioMachine, type LastCardio, type LogCardioInput, type Workout } from '../../shared/types'
import type { Context } from './context'
import { DomainError } from './errors'
import { ExerciseService } from './exercises'
import { searchKey } from './text'
import { validDate, WorkoutService } from './workouts'

/** The library exercise made for a machine the first time it is used. */
const MACHINE_NAMES: Record<CardioMachine, string> = {
  treadmill: 'Treadmill',
  bike: 'Bike',
  elliptical: 'Elliptical',
  stairs: 'Stair climber'
}

/** What each machine shows (W13); heart rate and calories go with every machine. */
const MACHINE_FIELDS: Record<CardioMachine, ReadonlyArray<keyof CardioInput>> = {
  treadmill: ['durationS', 'distanceM', 'inclinePct'],
  bike: ['durationS', 'distanceM', 'level'],
  elliptical: ['durationS', 'distanceM', 'level'],
  stairs: ['durationS', 'floors', 'steps', 'level']
}

export const machineHas = (machine: CardioMachine, field: keyof CardioInput): boolean =>
  field === 'avgHeartRate' || field === 'calories' || MACHINE_FIELDS[machine].includes(field)

export interface CardioRow {
  duration_s: number | null
  distance_m: number | null
  avg_speed_kmh: number | null
  incline_pct: number | null
  level: number | null
  floors: number | null
  steps: number | null
  avg_heart_rate: number | null
  calories: number | null
}

export const toCardio = (r: CardioRow): CardioDetails => ({
  durationS: r.duration_s,
  distanceM: r.distance_m,
  avgSpeedKmh: r.avg_speed_kmh,
  inclinePct: r.incline_pct,
  level: r.level,
  floors: r.floors,
  steps: r.steps,
  avgHeartRate: r.avg_heart_rate,
  calories: r.calories
})

/** Checks the numbers for a machine (W13): time is needed; fields the machine doesn't have are dropped. */
export function validCardio(machine: CardioMachine, input: CardioInput | undefined): CardioDetails {
  if (typeof input !== 'object' || input === null) throw new DomainError('VALIDATION', 'Nothing to save')
  const whole = (field: keyof CardioInput, label: string, min: number, max: number, unit = ''): number | null => {
    const value = input[field]
    if (!machineHas(machine, field) || value === null || value === undefined) return null
    if (!Number.isInteger(value) || value < min || value > max) throw new DomainError('VALIDATION', `${label}: a whole number from ${min} to ${max}${unit}`)
    return value
  }
  const durationS = whole('durationS', 'Time', 1, 36000, ' seconds')
  if (durationS === null) throw new DomainError('VALIDATION', 'Enter the time')
  const distanceM = whole('distanceM', 'Distance', 1, 300000, ' m')
  let inclinePct: number | null = null
  if (machineHas(machine, 'inclinePct') && input.inclinePct !== null && input.inclinePct !== undefined) {
    const value = input.inclinePct
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 40) throw new DomainError('VALIDATION', 'Incline: from 0 to 40%')
    if (Math.abs(value * 2 - Math.round(value * 2)) > 1e-9) throw new DomainError('VALIDATION', 'Incline: in steps of 0.5%')
    inclinePct = Math.round(value * 2) / 2
  }
  return {
    durationS,
    distanceM,
    avgSpeedKmh: distanceM === null ? null : Math.round((distanceM / 1000 / (durationS / 3600)) * 10) / 10,
    inclinePct,
    level: whole('level', 'Level', 1, 50),
    floors: whole('floors', 'Floors', 1, 5000),
    steps: whole('steps', 'Steps', 1, 100000),
    avgHeartRate: whole('avgHeartRate', 'Heart rate', 30, 250, ' bpm'),
    calories: whole('calories', 'Calories', 1, 5000, ' kcal')
  }
}

const validMachine = (machine: unknown): CardioMachine => {
  if (!CARDIO_MACHINES.includes(machine as CardioMachine)) throw new DomainError('VALIDATION', 'Choose the machine')
  return machine as CardioMachine
}

/**
 * Cardio (phase 4, W13): a cardio exercise in a workout with one row of machine numbers. On its own it is a
 * finished workout called "Cardio" with that one exercise, so the calendar and history treat it like any workout.
 */
export class CardioService {
  constructor(private readonly ctx: Context) {}

  private workouts(): WorkoutService {
    return new WorkoutService(this.ctx)
  }

  /** The library's exercise for a machine: the oldest one not archived, or a new one named after the machine. */
  exerciseFor(machine: CardioMachine): string {
    validMachine(machine)
    const existing = this.ctx.db
      .prepare("SELECT id FROM exercises WHERE kind = 'cardio' AND cardio_machine = ? AND archived = 0 ORDER BY created_at LIMIT 1")
      .pluck()
      .get(machine) as string | undefined
    if (existing !== undefined) return existing
    const taken = (name: string) => this.ctx.db.prepare('SELECT 1 FROM exercises WHERE search_key = ? AND archived = 0').get(searchKey(name)) !== undefined
    const name = taken(MACHINE_NAMES[machine]) ? `${MACHINE_NAMES[machine]} (cardio)` : MACHINE_NAMES[machine]
    return new ExerciseService(this.ctx).create({ name, kind: 'cardio', cardioMachine: machine, muscleGroup: 'cardio', description: null, links: [] }).id
  }

  /** Cardio on its own: a finished "Cardio" workout on that date, ending now. */
  log(input: LogCardioInput): Workout {
    const machine = validMachine(input?.machine)
    const date = validDate(input.date)
    const details = validCardio(machine, input)
    const comment = input.comment
    const now = this.ctx.now()
    const started = new Date(Date.parse(now) - (details.durationS ?? 0) * 1000).toISOString()
    const id = this.ctx.newId()
    this.ctx.db.transaction(() => {
      const exerciseId = this.exerciseFor(machine)
      this.ctx.db
        .prepare(
          `INSERT INTO workouts (id, date, plan_day_id, title, status, started_at, finished_at, comment, created_at, updated_at)
           VALUES (?, ?, NULL, 'Cardio', 'done', ?, ?, NULL, ?, ?)`
        )
        .run(id, date, started, now, now, now)
      const workoutExerciseId = this.workouts().insertExercise(id, exerciseId, 0, null)
      this.write(workoutExerciseId, details)
      if (comment !== null && comment !== undefined) this.workouts().commentExercise(workoutExerciseId, comment)
    })()
    return this.workouts().get(id)
  }

  /** Adds a machine's exercise to a workout, waiting for its numbers. */
  addToWorkout(workoutId: string, machine: CardioMachine): Workout {
    const workouts = this.workouts()
    workouts.get(workoutId)
    validMachine(machine)
    return this.ctx.db.transaction(() => {
      const exerciseId = this.exerciseFor(machine)
      workouts.insertExercise(workoutId, exerciseId, workouts.exerciseCount(workoutId), null)
      return workouts.touch(workoutId)
    })()
  }

  /** Saves (or replaces) the numbers of a cardio exercise in a workout; it then counts as done. */
  save(workoutExerciseId: string, input: CardioInput): Workout {
    const { workoutId, machine } = this.cardioExercise(workoutExerciseId)
    const details = validCardio(machine, input)
    this.ctx.db.transaction(() => this.write(workoutExerciseId, details))()
    return this.workouts().touch(workoutId)
  }

  /** Takes the numbers away; the exercise is waiting again. */
  clear(workoutExerciseId: string): Workout {
    const { workoutId } = this.cardioExercise(workoutExerciseId)
    this.ctx.db.transaction(() => {
      this.ctx.db.prepare('DELETE FROM cardio_details WHERE workout_exercise_id = ?').run(workoutExerciseId)
      this.ctx.db.prepare("UPDATE workout_exercises SET status = 'pending' WHERE id = ? AND status = 'done'").run(workoutExerciseId)
    })()
    return this.workouts().touch(workoutId)
  }

  /** The latest session on this machine, for the Cardio page before anything is saved. */
  last(machine: CardioMachine): LastCardio | null {
    return lastCardio(this.ctx, validMachine(machine), null)
  }

  private write(workoutExerciseId: string, d: CardioDetails): void {
    this.ctx.db
      .prepare(
        `INSERT INTO cardio_details (workout_exercise_id, duration_s, distance_m, avg_speed_kmh, incline_pct, level, floors, steps, avg_heart_rate, calories)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (workout_exercise_id) DO UPDATE SET duration_s = excluded.duration_s, distance_m = excluded.distance_m,
           avg_speed_kmh = excluded.avg_speed_kmh, incline_pct = excluded.incline_pct, level = excluded.level, floors = excluded.floors,
           steps = excluded.steps, avg_heart_rate = excluded.avg_heart_rate, calories = excluded.calories`
      )
      .run(workoutExerciseId, d.durationS, d.distanceM, d.avgSpeedKmh, d.inclinePct, d.level, d.floors, d.steps, d.avgHeartRate, d.calories)
    this.ctx.db.prepare("UPDATE workout_exercises SET status = 'done' WHERE id = ?").run(workoutExerciseId)
  }

  private cardioExercise(workoutExerciseId: string): { workoutId: string; machine: CardioMachine } {
    const row = this.ctx.db
      .prepare('SELECT we.workout_id, e.kind, e.cardio_machine FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id WHERE we.id = ?')
      .get(workoutExerciseId) as { workout_id: string; kind: string; cardio_machine: CardioMachine | null } | undefined
    if (!row) throw new DomainError('NOT_FOUND', 'Exercise not found in the workout')
    if (row.kind !== 'cardio' || row.cardio_machine === null) throw new DomainError('VALIDATION', 'This is not a cardio exercise')
    return { workoutId: row.workout_id, machine: row.cardio_machine }
  }
}

/**
 * The latest session on a machine (any of its exercises), before `before` when given: an earlier date, or the
 * same date and an earlier start.
 */
export function lastCardio(ctx: Context, machine: CardioMachine, before: { id: string; date: string; started_at: string | null } | null): LastCardio | null {
  const row = ctx.db
    .prepare(
      `SELECT w.id AS workout_id, w.date, c.* FROM cardio_details c
       JOIN workout_exercises we ON we.id = c.workout_exercise_id JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
       WHERE e.cardio_machine = ? AND (? IS NULL OR (w.id <> ? AND (w.date < ? OR (w.date = ? AND COALESCE(w.started_at, '') < COALESCE(?, '')))))
       ORDER BY w.date DESC, w.started_at DESC, we.position DESC LIMIT 1`
    )
    .get(machine, before?.id ?? null, before?.id ?? null, before?.date ?? null, before?.date ?? null, before?.started_at ?? null) as
    | (CardioRow & { workout_id: string; date: string })
    | undefined
  return row ? { workoutId: row.workout_id, date: row.date, details: toCardio(row) } : null
}
