/** Types shared by the core (in the Worker) and the interface. Field names follow docs/DATA_MODEL.md. */

export interface Settings {
  /** Local date YYYY-MM-DD when the app was first opened on this phone. */
  firstOpenedOn: string | null
  /** Local date of the last backup saved from this phone. */
  lastBackupOn: string | null
}

/** Whether Today should remind to save a backup (W41). */
export interface BackupReminder {
  due: boolean
  /** Local date of the last backup, or null when there has been none. */
  lastBackupOn: string | null
  /** Whole days since the last backup, or since the app was first opened when there has been none. */
  days: number | null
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

/** A cardio session's numbers (W13). Fields a machine doesn't have are null. */
export interface CardioDetails {
  durationS: number | null
  distanceM: number | null
  /** Worked out from distance and time when both are given. */
  avgSpeedKmh: number | null
  inclinePct: number | null
  level: number | null
  floors: number | null
  steps: number | null
  avgHeartRate: number | null
  calories: number | null
}

/** What the cardio form sends; the core keeps only the fields of the machine and works out the speed. */
export interface CardioInput {
  durationS: number | null
  distanceM: number | null
  inclinePct: number | null
  level: number | null
  floors: number | null
  steps: number | null
  avgHeartRate: number | null
  calories: number | null
}

/** Cardio on its own (from Today): saved as a finished workout called "Cardio". */
export interface LogCardioInput extends CardioInput {
  machine: CardioMachine
  /** Local date YYYY-MM-DD. */
  date: string
  comment: string | null
}

/** The latest earlier session on a machine, for "Last time". */
export interface LastCardio {
  workoutId: string
  date: string
  details: CardioDetails
}

export interface CardioBrief {
  machine: CardioMachine
  details: CardioDetails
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
  /** A cardio exercise's numbers once saved (phase 4); null otherwise. */
  cardio: CardioDetails | null
  /** For a cardio exercise: the latest earlier session on the same machine. */
  lastCardio: LastCardio | null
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
  /** `cardio` — only cardio numbers and no sets (cardio on its own); anything else is a workout (W35). */
  kind: 'workout' | 'cardio'
  /** Exercises with at least one set or saved cardio. */
  exerciseCount: number
  setCount: number
  /** Exercises that came from the plan; null for a workout without a plan day. */
  planned: number | null
  /** Of those, how many were done. */
  plannedDone: number
  skipped: number
  /** Added during a planned workout, not from the plan (W20). */
  added: number
  /** Cardio done in this workout, in order. */
  cardio: CardioBrief[]
}

/** Weeks in a row with enough workouts (W35). */
export interface WorkoutStreak {
  weeks: number
  /** Workouts so far in the week of the given day. */
  thisWeek: number
  /** Workouts a week that keep the streak. */
  target: number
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

/** An exercise with logged sets, for the Progress picker (phase 6). */
export interface ProgressExercise {
  exercise: ExerciseSummary
  /** Finished workouts with counted sets of it. */
  sessions: number
  lastDate: string
}

/**
 * One finished workout's numbers for an exercise (W36). Counted sets only; null when the kind has no such number
 * (no weight logged, or no timed sets).
 */
export interface ProgressPoint {
  workoutId: string
  date: string
  /** The heaviest set (total kg; bodyweight: added kg). */
  topWeightKg: number | null
  /** The most reps at the top weight; for sets without weight, the most reps. */
  bestReps: number | null
  /** Estimated 1-rep max, Epley: weight × (1 + reps / 30), from sets of 1–12 reps. */
  e1rmKg: number | null
  /** Weight × reps over the counted sets. */
  volumeKg: number | null
  totalReps: number | null
  longestS: number | null
  totalS: number | null
  sets: number
}

/** The span Progress looks at (W39): the last 4 weeks, 3 months, or everything. */
export const PROGRESS_PERIODS = ['4w', '3m', 'all'] as const
export type ProgressPeriod = (typeof PROGRESS_PERIODS)[number]

/**
 * The number an exercise is followed by (W39): the best set (top weight, then reps at it; reps alone without weight),
 * or the longest set for timed exercises.
 */
export type ProgressLead = 'set' | 'time'

/** How a workout compares with an earlier one, by the lead number: the weight decides first, then the reps. */
export interface LeadChange {
  direction: 'up' | 'same' | 'down'
  /** Set when the top weight differs. */
  weightKg: number | null
  /** Set when the weight is the same (or there is none) and the reps differ. */
  reps: number | null
  /** For timed exercises. */
  seconds: number | null
}

export interface ProgressHistoryPoint extends ProgressPoint {
  /** Against the workout before; null for the first. */
  change: LeadChange | null
  /** A personal record was set in this workout. */
  record: boolean
}

export interface ExerciseProgress {
  exercise: ExerciseSummary
  lead: ProgressLead
  period: ProgressPeriod
  /** The first day of the period; null for everything. */
  from: string | null
  /** The workouts in the period, oldest first. */
  points: ProgressHistoryPoint[]
  /** The last workout before the period (the first ever for everything), the period's change is measured from it. */
  baseline: ProgressPoint | null
  /** The latest workout against the baseline; null with a single workout. */
  change: LeadChange | null
  /** Workouts before the period. */
  earlier: number
}

/** One exercise in the Strength overview (W39). */
export interface StrengthOverviewRow {
  exercise: ExerciseSummary
  lead: ProgressLead
  latest: ProgressPoint
  /** The latest workout against the last one before the period (or the first in it); null when it's the first ever. */
  change: LeadChange | null
  /** The lead number of each workout in the period, oldest first, for the mini line. */
  spark: number[]
  sessions: number
  records: number
}

export interface StrengthOverview {
  period: ProgressPeriod
  from: string | null
  to: string
  /** Finished workouts in the period with counted sets. */
  workouts: number
  /** Exercises done in the period, the most recently done first. */
  rows: StrengthOverviewRow[]
  /** Exercises done before but not in the period. */
  resting: Array<{ exercise: ExerciseSummary; lastDate: string }>
  up: number
  same: number
  down: number
  records: number
}

/** A new best (W36): a heavier top weight than ever before, or more reps at a weight done before. */
export interface PersonalRecord {
  exercise: ExerciseSummary
  workoutId: string
  date: string
  type: 'weight' | 'reps'
  weightKg: number | null
  reps: number | null
}

/** Plan vs actual over the last 28 days up to a day (W36). */
export interface PlanAdherence {
  from: string
  to: string
  plannedSets: number
  /** Sets done towards them: each planned exercise counts up to its planned sets. */
  doneSets: number
  skipped: number
  added: number
  /** Planned workouts in the window. */
  workouts: number
}

/** One cardio session for the trends (oldest first). */
export interface CardioPoint {
  workoutId: string
  date: string
  details: CardioDetails
}

/** Body (phase 7, W16, W38). */
export const MEASUREMENT_UNITS = ['kg', 'cm', '%'] as const
export type MeasurementUnit = (typeof MEASUREMENT_UNITS)[number]

export interface MeasurementType {
  id: string
  name: string
  unit: MeasurementUnit
  archived: boolean
}

export interface MeasurementEntry {
  id: string
  typeId: string
  date: string
  value: number
}

/** A type with its first and latest values, for the Body list. */
export interface BodyTypeSummary {
  type: MeasurementType
  entries: number
  first: MeasurementEntry | null
  latest: MeasurementEntry | null
}

/** The values typed for one day; null clears that type's value for the day. */
export interface BodyDayInput {
  date: string
  values: Array<{ typeId: string; value: number | null }>
}

export interface MeasurementTypeInput {
  name: string
  unit: MeasurementUnit
}

export type ErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'INTERNAL' | 'STORAGE' | 'MISSING'

export interface AppError {
  code: ErrorCode
  message: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }
