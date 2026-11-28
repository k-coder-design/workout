import type {
  AppStatus,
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
  Settings
} from './types'

/**
 * Everything the interface can ask the core (in the Worker). The interface never touches the database:
 * it calls these methods through the client (src/ui/lib/client.ts).
 */
export interface ApiContract {
  'app.status'(): AppStatus
  'settings.get'(): Settings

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
}

export type ApiMethod = keyof ApiContract

export type ApiHandlers = { [M in ApiMethod]: (...args: Parameters<ApiContract[M]>) => ReturnType<ApiContract[M]> }

const READ_METHODS: readonly ApiMethod[] = ['app.status', 'settings.get', 'exercises.list', 'exercises.get', 'plans.list', 'plans.active', 'plans.get']

/** Methods that change data: the Worker saves the database after each of them. */
export const WRITE_METHODS: ReadonlySet<ApiMethod> = new Set<ApiMethod>([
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
  'plans.deleteItem'
])

const METHODS: ReadonlySet<string> = new Set<ApiMethod>([...READ_METHODS, ...WRITE_METHODS])

export const isApiMethod = (method: unknown): method is ApiMethod => typeof method === 'string' && METHODS.has(method)
