/** Types shared by the core (in the Worker) and the interface. Field names follow docs/DATA_MODEL.md. */

export interface Settings {
  /** Local date YYYY-MM-DD when the app was first opened on this phone. */
  firstOpenedOn: string | null
  /** Local date of the last backup saved from this phone. */
  lastBackupOn: string | null
}

export interface AppStatus {
  schemaVersion: number
  /** How many times the database has been saved on this phone. */
  saveNumber: number
}

/** How sets of an exercise are logged (docs/DATA_MODEL.md, "Kinds"). */
export type ExerciseKind = 'weight' | 'plates' | 'bodyweight' | 'timed' | 'cardio'
export type CardioMachine = 'treadmill' | 'bike' | 'elliptical' | 'stairs'
export type MuscleGroup = 'back' | 'chest' | 'shoulders' | 'arms' | 'legs' | 'glutes' | 'core' | 'full_body' | 'cardio'

export const EXERCISE_KINDS: readonly ExerciseKind[] = ['weight', 'plates', 'bodyweight', 'timed', 'cardio']
export const CARDIO_MACHINES: readonly CardioMachine[] = ['treadmill', 'bike', 'elliptical', 'stairs']
export const MUSCLE_GROUPS: readonly MuscleGroup[] = ['back', 'chest', 'shoulders', 'arms', 'legs', 'glutes', 'core', 'full_body', 'cardio']

export interface ExerciseLink {
  url: string
  title: string | null
}

/** A row of the library list. */
export interface ExerciseSummary {
  id: string
  name: string
  kind: ExerciseKind
  cardioMachine: CardioMachine | null
  muscleGroup: MuscleGroup | null
  archived: boolean
}

export interface Exercise extends ExerciseSummary {
  description: string | null
  links: ExerciseLink[]
  /** Plans whose days use this exercise — it cannot be deleted while used, only archived. */
  usedInPlans: string[]
}

/** What the exercise form sends; the core trims text and checks it. */
export interface ExerciseInput {
  name: string
  kind: ExerciseKind
  cardioMachine: CardioMachine | null
  muscleGroup: MuscleGroup | null
  description: string | null
  links: ExerciseLink[]
}

export interface ExerciseQuery {
  /** Any part of the name, English or Russian; case and ё/е are ignored (W11). */
  text?: string
  muscleGroup?: MuscleGroup
  includeArchived?: boolean
}

/** Optional targets of a plan item (W4); all null — no target. */
export interface Targets {
  sets: number | null
  repsMin: number | null
  repsMax: number | null
  /** Total kilograms. */
  weightKg: number | null
  durationS: number | null
}

export interface PlanItem {
  id: string
  exercise: ExerciseSummary
  targets: Targets
  note: string | null
}

export interface PlanDay {
  id: string
  /** 1, 2, … — the order of rotation. */
  number: number
  name: string
  note: string | null
  items: PlanItem[]
}

export interface Plan {
  id: string
  name: string
  note: string | null
  isActive: boolean
  days: PlanDay[]
  /** The day Today will suggest (W4). Null when the plan has no days. */
  nextDayId: string | null
}

export interface PlanSummary {
  id: string
  name: string
  isActive: boolean
  dayCount: number
}

export interface PlanInput {
  name: string
  note: string | null
}

export interface DayInput {
  name: string
  note: string | null
}

export interface ItemInput {
  targets: Targets
  note: string | null
}

export type WorkoutStatus = 'in_progress' | 'done'
/** `pending` — not started; `done` — has sets; `skipped` — left out on purpose. */
export type WorkoutExerciseStatus = 'pending' | 'done' | 'skipped'

export interface WorkoutSet {
  id: string
  /** Total kilograms (plates: both sides, W9; bodyweight: added weight). */
  weightKg: number | null
  /** Null for a set done but not counted (W12). */
  reps: number | null
  counted: boolean
  durationS: number | null
  comment: string | null
}

export interface SetInput {
  weightKg: number | null
  reps: number | null
  counted: boolean
  durationS: number | null
  comment: string | null
}

/** The last earlier workout with this exercise, for pre-filling (W8). */
export interface LastTime {
  workoutId: string
  date: string
  sets: WorkoutSet[]
}

/** "Next time, reduce it to 7.5 × 2" — shown the next time the exercise is logged. */
export interface NextNote {
  id: string
  exerciseId: string
  text: string
  fromWorkoutId: string | null
  createdAt: string
  doneAt: string | null
}

export interface WorkoutExercise {
  id: string
  exercise: ExerciseSummary
  status: WorkoutExerciseStatus
  /** The plan's targets when the workout started; null for an exercise not from the plan. */
  planned: Targets | null
  /** Added during a planned workout, not from the plan (W20). */
  added: boolean
  /** The exercise this one replaced (a swap). */
  substituteFor: string | null
  /** The plan's cue for this exercise, while the plan still has it. */
  cue: string | null
  comment: string | null
  sets: WorkoutSet[]
  last: LastTime | null
  /** Notes for next time not ticked off yet. */
  notes: NextNote[]
}

export interface Workout {
  id: string
  date: string
  title: string
  status: WorkoutStatus
  planDayId: string | null
  /** The plan day's number now, while that day still exists. */
  dayNumber: number | null
  startedAt: string | null
  finishedAt: string | null
  comment: string | null
  exercises: WorkoutExercise[]
}

export interface WorkoutSummary {
  id: string
  date: string
  title: string
  status: WorkoutStatus
  startedAt: string | null
  finishedAt: string | null
  /** Exercises with at least one set. */
  exerciseCount: number
  setCount: number
}

export interface StartWorkoutInput {
  /** A day of a plan, or null for a workout without a plan. */
  planDayId: string | null
  /** Local date YYYY-MM-DD. */
  date: string
  /** For a workout without a plan; "Workout" when empty. */
  title?: string | null
}

export interface WorkoutInput {
  title: string
  date: string
  comment: string | null
}

export type ErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'INTERNAL' | 'STORAGE' | 'MISSING'

export interface AppError {
  code: ErrorCode
  message: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }
