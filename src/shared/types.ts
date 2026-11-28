/** Types shared by the core (in the Worker) and the interface. Field names follow docs/DATA_MODEL.md. */

export interface Settings {
  /** Local date YYYY-MM-DD when the app was first opened on this phone. */
  firstOpenedOn: string | null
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

export type ErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'INTERNAL' | 'STORAGE' | 'MISSING'

export interface AppError {
  code: ErrorCode
  message: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }
