import { WRITE_METHODS, type ApiHandlers, type ApiMethod } from '../shared/api'
import type { AppStatus } from '../shared/types'
import { BodyService } from './domain/body'
import { CardioService } from './domain/cardio'
import type { Context } from './domain/context'
import { ExerciseService } from './domain/exercises'
import { PlanService } from './domain/plans'
import { ProgressService } from './domain/progress'
import { SettingsService } from './domain/settings'
import { WorkoutService } from './domain/workouts'

/** The core's API: each method is a call into the domain layer. */
/** What only the session can do: its status, and backups of the whole database. */
export interface AppControl {
  status(): AppStatus
  backup?(today: string): Promise<Uint8Array>
  restore?(bytes: Uint8Array): Promise<void>
}

const unavailable = async (): Promise<never> => {
  throw new Error('Backups are not available here')
}

/** Writes that leave the data as it is in a backup: the reminder itself, a backup and a restore (W41). */
const NOT_CHANGES: ReadonlySet<ApiMethod> = new Set<ApiMethod>(['settings.snoozeBackupReminder', 'backup.saved', 'backup.restore'])

export function createHandlers(ctx: Context, app: AppControl): ApiHandlers {
  const handlers = domainHandlers(ctx, app)
  // Every other write marks the data as changed since the last backup, for the reminder (W41).
  const settings = new SettingsService(ctx)
  for (const method of WRITE_METHODS) {
    if (NOT_CHANGES.has(method)) continue
    const run = handlers[method] as (...args: unknown[]) => unknown
    ;(handlers as Record<ApiMethod, unknown>)[method] = (...args: unknown[]) => {
      const result = run(...args)
      settings.markChanged()
      return result
    }
  }
  return handlers
}

function domainHandlers(ctx: Context, app: AppControl): ApiHandlers {
  const settings = new SettingsService(ctx)
  const exercises = new ExerciseService(ctx)
  const plans = new PlanService(ctx)
  const workouts = new WorkoutService(ctx)
  const cardio = new CardioService(ctx)
  const progress = new ProgressService(ctx)
  const body = new BodyService(ctx)
  return {
    'app.status': () => app.status(),
    'settings.get': () => settings.get(),
    'settings.backupReminder': (today) => settings.backupReminder(today),
    'settings.snoozeBackupReminder': (today) => settings.snoozeBackupReminder(today),

    'exercises.list': (query) => exercises.list(query),
    'exercises.get': (id) => exercises.get(id),
    'exercises.create': (input) => exercises.create(input),
    'exercises.update': (id, input) => exercises.update(id, input),
    'exercises.setKind': (id, kind) => exercises.setKind(id, kind),
    'exercises.setArchived': (id, archived) => exercises.setArchived(id, archived),
    'exercises.delete': (id) => exercises.delete(id),

    'plans.list': () => plans.list(),
    'plans.active': () => plans.active(),
    'plans.get': (id) => plans.get(id),
    'plans.create': (input) => plans.create(input),
    'plans.update': (id, input) => plans.update(id, input),
    'plans.setActive': (id) => plans.setActive(id),
    'plans.delete': (id) => plans.delete(id),
    'plans.addDay': (planId, input) => plans.addDay(planId, input),
    'plans.addDayToActive': (input) => plans.addDayToActive(input),
    'plans.updateDay': (dayId, input) => plans.updateDay(dayId, input),
    'plans.moveDay': (dayId, toIndex) => plans.moveDay(dayId, toIndex),
    'plans.deleteDay': (dayId) => plans.deleteDay(dayId),
    'plans.addItem': (dayId, exerciseId, input) => plans.addItem(dayId, exerciseId, input),
    'plans.addItemByName': (dayId, name) => plans.addItemByName(dayId, name),
    'plans.updateItem': (itemId, input) => plans.updateItem(itemId, input),
    'plans.moveItem': (itemId, toIndex) => plans.moveItem(itemId, toIndex),
    'plans.deleteItem': (itemId) => plans.deleteItem(itemId),

    'workouts.current': () => workouts.current(),
    'workouts.get': (id) => workouts.get(id),
    'workouts.recent': (limit) => workouts.recent(limit),
    'workouts.between': (from, to) => workouts.between(from, to),
    'workouts.streak': (today) => workouts.streak(today),
    'workouts.start': (input) => workouts.start(input),
    'workouts.update': (id, input) => workouts.update(id, input),
    'workouts.finish': (id) => workouts.finish(id),
    'workouts.delete': (id) => workouts.delete(id),
    'workouts.addExerciseByName': (workoutId, name) => workouts.addExerciseByName(workoutId, name),
    'workouts.swapExercise': (id, name) => workouts.swapExercise(id, name),
    'workouts.setExerciseStatus': (id, status) => workouts.setExerciseStatus(id, status),
    'workouts.commentExercise': (id, comment) => workouts.commentExercise(id, comment),
    'workouts.removeExercise': (id) => workouts.removeExercise(id),
    'workouts.addSet': (id, input) => workouts.addSet(id, input),
    'workouts.updateSet': (setId, input) => workouts.updateSet(setId, input),
    'workouts.deleteSet': (setId) => workouts.deleteSet(setId),
    'notes.add': (exerciseId, text, fromWorkoutId) => workouts.addNote(exerciseId, text, fromWorkoutId),
    'notes.setDone': (noteId, done) => workouts.setNoteDone(noteId, done),

    'cardio.log': (input) => cardio.log(input),
    'cardio.addToWorkout': (workoutId, machine) => cardio.addToWorkout(workoutId, machine),
    'cardio.save': (id, input) => cardio.save(id, input),
    'cardio.clear': (id) => cardio.clear(id),
    'cardio.last': (machine) => cardio.last(machine),

    'progress.exercises': () => progress.exercises(),
    'progress.exercise': (id, today, period) => progress.exercise(id, today, period),
    'progress.overview': (today, period) => progress.overview(today, period),
    'progress.records': (limit) => progress.records(limit),
    'progress.adherence': (today) => progress.adherence(today),
    'progress.cardio': (machine) => progress.cardio(machine),

    'body.types': () => body.types(),
    'body.entries': (typeId) => body.entries(typeId),
    'body.day': (date) => body.day(date),
    'body.saveDay': (input) => body.saveDay(input),
    'body.deleteEntry': (id) => body.deleteEntry(id),
    'body.createType': (input) => body.createType(input),
    'body.updateType': (id, input) => body.updateType(id, input),
    'body.setTypeArchived': (id, archived) => body.setTypeArchived(id, archived),

    'backup.create': (today) => (app.backup ? app.backup(today) : unavailable()),
    'backup.saved': (today) => settings.markBackup(today),
    'backup.restore': (bytes) => (app.restore ? app.restore(bytes) : unavailable())
  }
}
