import type { ApiHandlers } from '../shared/api'
import type { AppStatus } from '../shared/types'
import type { Context } from './domain/context'
import { ExerciseService } from './domain/exercises'
import { PlanService } from './domain/plans'
import { SettingsService } from './domain/settings'

/** The core's API: each method is a call into the domain layer. */
export function createHandlers(ctx: Context, app: { status(): AppStatus }): ApiHandlers {
  const settings = new SettingsService(ctx)
  const exercises = new ExerciseService(ctx)
  const plans = new PlanService(ctx)
  return {
    'app.status': () => app.status(),
    'settings.get': () => settings.get(),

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
    'plans.deleteItem': (itemId) => plans.deleteItem(itemId)
  }
}
