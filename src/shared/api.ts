import type {
  AppStatus,
  BodyDayInput,
  BodyTypeSummary,
  MeasurementEntry,
  MeasurementType,
  MeasurementTypeInput,
  CardioInput,
  CardioMachine,
  CardioPoint,
  ExerciseProgress,
  PersonalRecord,
  PlanAdherence,
  ProgressExercise,
  ProgressPeriod,
  StrengthOverview,
  LastCardio,
  LogCardioInput,
  DayInput,
  Exercise,
  ExerciseInput,
  ExerciseKind,
  ExerciseQuery,
  ExerciseSummary,
  ItemInput,
  Plan,
  PlanInput,
  PlanSummary,
  NextNote,
  SetInput,
  BackupReminder,
  Settings,
  StartWorkoutInput,
  Workout,
  WorkoutInput,
  WorkoutStreak,
  WorkoutSummary
} from './types'

/**
 * Everything the interface can ask the core (in the Worker). The interface never touches the database:
 * it calls these methods through the client (src/ui/lib/client.ts).
 */
export interface ApiContract {
  'app.status'(): AppStatus
  'settings.get'(): Settings
  /** Whether to remind to save a backup on `today` (W41). */
  'settings.backupReminder'(today: string): BackupReminder
  /** "Not now": hides the backup reminder for a few days. */
  'settings.snoozeBackupReminder'(today: string): void

  'exercises.list'(query?: ExerciseQuery): ExerciseSummary[]
  'exercises.get'(id: string): Exercise
  'exercises.create'(input: ExerciseInput): Exercise
  'exercises.update'(id: string, input: ExerciseInput): Exercise
  'exercises.setKind'(id: string, kind: ExerciseKind): Exercise
  'exercises.setArchived'(id: string, archived: boolean): Exercise
  'exercises.delete'(id: string): void

  'plans.list'(): PlanSummary[]
  'plans.active'(): Plan | null
  'plans.get'(id: string): Plan
  'plans.create'(input: PlanInput): Plan
  'plans.update'(id: string, input: PlanInput): Plan
  'plans.setActive'(id: string): Plan
  'plans.delete'(id: string): void
  'plans.addDay'(planId: string, input: DayInput): Plan
  'plans.addDayToActive'(input: DayInput): Plan
  'plans.updateDay'(dayId: string, input: DayInput): Plan
  'plans.moveDay'(dayId: string, toIndex: number): Plan
  'plans.deleteDay'(dayId: string): Plan
  'plans.addItem'(dayId: string, exerciseId: string, input?: ItemInput): Plan
  'plans.addItemByName'(dayId: string, name: string): Plan
  'plans.updateItem'(itemId: string, input: ItemInput): Plan
  'plans.moveItem'(itemId: string, toIndex: number): Plan
  'plans.deleteItem'(itemId: string): Plan

  'workouts.current'(): Workout | null
  'workouts.get'(id: string): Workout
  'workouts.recent'(limit?: number): WorkoutSummary[]
  /** Workouts from one local date to another, both included, oldest first (the calendar, at most 63 days). */
  'workouts.between'(from: string, to: string): WorkoutSummary[]
  /** Weeks in a row with enough workouts, as of the phone's local date (W35). */
  'workouts.streak'(today: string): WorkoutStreak
  'workouts.start'(input: StartWorkoutInput): Workout
  'workouts.update'(id: string, input: WorkoutInput): Workout
  'workouts.finish'(id: string): Workout
  'workouts.delete'(id: string): void
  'workouts.addExerciseByName'(workoutId: string, name: string): Workout
  'workouts.swapExercise'(workoutExerciseId: string, name: string): Workout
  'workouts.setExerciseStatus'(workoutExerciseId: string, status: 'pending' | 'skipped'): Workout
  'workouts.commentExercise'(workoutExerciseId: string, comment: string | null): Workout
  'workouts.removeExercise'(workoutExerciseId: string): Workout
  'workouts.addSet'(workoutExerciseId: string, input: SetInput): Workout
  'workouts.updateSet'(setId: string, input: SetInput): Workout
  'workouts.deleteSet'(setId: string): Workout
  'notes.add'(exerciseId: string, text: string, fromWorkoutId: string | null): NextNote
  'notes.setDone'(noteId: string, done: boolean): NextNote

  /** Cardio on its own (phase 4): a finished "Cardio" workout on that date. */
  'cardio.log'(input: LogCardioInput): Workout
  /** A machine's exercise added to a workout, waiting for its numbers. */
  'cardio.addToWorkout'(workoutId: string, machine: CardioMachine): Workout
  'cardio.save'(workoutExerciseId: string, input: CardioInput): Workout
  'cardio.clear'(workoutExerciseId: string): Workout
  'cardio.last'(machine: CardioMachine): LastCardio | null

  /** Progress (phase 6, W36): exercises with logged sets, the most recently done first. */
  'progress.exercises'(): ProgressExercise[]
  /** One exercise's workouts in a period (W39); `today` is needed unless the period is everything. */
  'progress.exercise'(exerciseId: string, today?: string, period?: ProgressPeriod): ExerciseProgress
  /** Every exercise at once over a period (W39). */
  'progress.overview'(today: string, period: ProgressPeriod): StrengthOverview
  'progress.records'(limit?: number): PersonalRecord[]
  /** Plan vs actual over the 28 days up to the phone's local date. */
  'progress.adherence'(today: string): PlanAdherence
  'progress.cardio'(machine: CardioMachine): CardioPoint[]

  /** Body (phase 7, W38): every measurement type in order, hidden ones marked, with first and latest values. */
  'body.types'(): BodyTypeSummary[]
  /** One type's values, oldest first. */
  'body.entries'(typeId: string): MeasurementEntry[]
  'body.day'(date: string): MeasurementEntry[]
  /** The values typed for a day: a number sets it, null clears it; returns the day's values. */
  'body.saveDay'(input: BodyDayInput): MeasurementEntry[]
  'body.deleteEntry'(id: string): void
  'body.createType'(input: MeasurementTypeInput): MeasurementType
  'body.updateType'(id: string, input: MeasurementTypeInput): MeasurementType
  'body.setTypeArchived'(id: string, archived: boolean): MeasurementType

  /** A backup file of everything (W3), marked inside as made on `today` (the phone's local date). */
  'backup.create'(today: string): Promise<Uint8Array>
  /** The file was shared or downloaded: remembered as the last backup, and the reminder starts over (W41). */
  'backup.saved'(today: string): void
  /** Replaces everything with a backup file after checking it. */
  'backup.restore'(bytes: Uint8Array): Promise<void>
}

export type ApiMethod = keyof ApiContract

export type ApiHandlers = { [M in ApiMethod]: (...args: Parameters<ApiContract[M]>) => ReturnType<ApiContract[M]> }

const READ_METHODS: readonly ApiMethod[] = [
  'app.status',
  'settings.get',
  'settings.backupReminder',
  'exercises.list',
  'exercises.get',
  'plans.list',
  'plans.active',
  'plans.get',
  'workouts.current',
  'workouts.get',
  'workouts.recent',
  'workouts.between',
  'workouts.streak',
  'cardio.last',
  'progress.exercises',
  'progress.exercise',
  'progress.overview',
  'progress.records',
  'progress.adherence',
  'progress.cardio',
  'body.types',
  'body.entries',
  'body.day',
  // Makes a file but leaves this phone's data as it was (W41).
  'backup.create'
]

/** Methods that change data: the Worker saves the database after each of them. */
export const WRITE_METHODS: ReadonlySet<ApiMethod> = new Set<ApiMethod>([
  'settings.snoozeBackupReminder',
  'exercises.create',
  'exercises.update',
  'exercises.setKind',
  'exercises.setArchived',
  'exercises.delete',
  'plans.create',
  'plans.update',
  'plans.setActive',
  'plans.delete',
  'plans.addDay',
  'plans.addDayToActive',
  'plans.updateDay',
  'plans.moveDay',
  'plans.deleteDay',
  'plans.addItem',
  'plans.addItemByName',
  'plans.updateItem',
  'plans.moveItem',
  'plans.deleteItem',
  'workouts.start',
  'workouts.update',
  'workouts.finish',
  'workouts.delete',
  'workouts.addExerciseByName',
  'workouts.swapExercise',
  'workouts.setExerciseStatus',
  'workouts.commentExercise',
  'workouts.removeExercise',
  'workouts.addSet',
  'workouts.updateSet',
  'workouts.deleteSet',
  'notes.add',
  'notes.setDone',
  'cardio.log',
  'cardio.addToWorkout',
  'cardio.save',
  'cardio.clear',
  'body.saveDay',
  'body.deleteEntry',
  'body.createType',
  'body.updateType',
  'body.setTypeArchived',
  'backup.saved',
  'backup.restore'
])

const METHODS: ReadonlySet<string> = new Set<ApiMethod>([...READ_METHODS, ...WRITE_METHODS])

export const isApiMethod = (method: unknown): method is ApiMethod => typeof method === 'string' && METHODS.has(method)
