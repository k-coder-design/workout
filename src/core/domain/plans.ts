import type { CardioMachine, DayInput, ExerciseKind, ItemInput, MuscleGroup, Plan, PlanDay, PlanInput, PlanItem, PlanSummary, Targets } from '../../shared/types'
import type { Context } from './context'
import { DomainError } from './errors'
import { toSummary } from './exercises'
import { ExerciseService } from './exercises'
import { cleanText, requiredName } from './text'

const MAX_DAYS = 14
const MAX_ITEMS = 40

interface ItemRow {
  id: string
  plan_day_id: string
  target_sets: number | null
  target_reps_min: number | null
  target_reps_max: number | null
  target_weight_kg: number | null
  target_duration_s: number | null
  note: string | null
  ex_id: string
  ex_name: string
  ex_kind: ExerciseKind
  ex_machine: CardioMachine | null
  ex_group: MuscleGroup | null
  ex_archived: number
}

/** The name a plan gets when the first day is added without making a plan first. */
export const DEFAULT_PLAN_NAME = 'My plan'

const NO_TARGETS: Targets = { sets: null, repsMin: null, repsMax: null, weightKg: null, durationS: null }

/**
 * Plans (W4): workout days done in order (#1 → #2 → … → #1), each a list of exercises with optional targets.
 * At most one plan is active; Today suggests its next day. Workouts copy the plan when they start (phase 3),
 * so every change here affects only future workouts.
 */
export class PlanService {
  constructor(private readonly ctx: Context) {}

  list(): PlanSummary[] {
    const rows = this.ctx.db
      .prepare(
        `SELECT p.id, p.name, p.is_active, (SELECT COUNT(*) FROM plan_days d WHERE d.plan_id = p.id) AS day_count
         FROM plans p WHERE p.archived = 0 ORDER BY p.is_active DESC, p.created_at`
      )
      .all() as Array<{ id: string; name: string; is_active: number; day_count: number }>
    return rows.map((r) => ({ id: r.id, name: r.name, isActive: r.is_active === 1, dayCount: r.day_count }))
  }

  /** The active plan in full, or null when there is none. */
  active(): Plan | null {
    const id = this.ctx.db.prepare('SELECT id FROM plans WHERE is_active = 1').pluck().get() as string | undefined
    return id === undefined ? null : this.get(id)
  }

  get(id: string): Plan {
    const plan = this.ctx.db.prepare('SELECT id, name, note, is_active FROM plans WHERE id = ?').get(id) as
      | { id: string; name: string; note: string | null; is_active: number }
      | undefined
    if (!plan) throw new DomainError('NOT_FOUND', 'Plan not found')
    const dayRows = this.ctx.db
      .prepare('SELECT id, name, note FROM plan_days WHERE plan_id = ? ORDER BY position')
      .all(id) as Array<{ id: string; name: string; note: string | null }>
    const itemRows = this.ctx.db
      .prepare(
        `SELECT i.id, i.plan_day_id, i.target_sets, i.target_reps_min, i.target_reps_max, i.target_weight_kg, i.target_duration_s, i.note,
                e.id AS ex_id, e.name AS ex_name, e.kind AS ex_kind, e.cardio_machine AS ex_machine, e.muscle_group AS ex_group, e.archived AS ex_archived
         FROM plan_items i JOIN plan_days d ON d.id = i.plan_day_id JOIN exercises e ON e.id = i.exercise_id
         WHERE d.plan_id = ? ORDER BY i.position`
      )
      .all(id) as ItemRow[]
    const days: PlanDay[] = dayRows.map((d, index) => ({
      id: d.id,
      number: index + 1,
      name: d.name,
      note: d.note,
      items: itemRows.filter((i) => i.plan_day_id === d.id).map(toItem)
    }))
    return {
      id: plan.id,
      name: plan.name,
      note: plan.note,
      isActive: plan.is_active === 1,
      days,
      nextDayId: this.nextDay(days)
    }
  }

  /** The first plan becomes the active one. */
  create(input: PlanInput): Plan {
    const name = requiredName(input?.name, 'Plan name', 80)
    const note = cleanText(input?.note, 'Note', 2000)
    const id = this.ctx.newId()
    const now = this.ctx.now()
    const hasActive = this.ctx.db.prepare('SELECT 1 FROM plans WHERE is_active = 1').get() !== undefined
    this.ctx.db
      .prepare('INSERT INTO plans (id, name, is_active, note, archived, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)')
      .run(id, name, hasActive ? 0 : 1, note, now, now)
    return this.get(id)
  }

  update(id: string, input: PlanInput): Plan {
    this.get(id)
    const name = requiredName(input?.name, 'Plan name', 80)
    const note = cleanText(input?.note, 'Note', 2000)
    this.ctx.db.prepare('UPDATE plans SET name = ?, note = ?, updated_at = ? WHERE id = ?').run(name, note, this.ctx.now(), id)
    return this.get(id)
  }

  /** Makes this plan the one Today follows; the previous active plan stays, inactive. */
  setActive(id: string): Plan {
    this.get(id)
    this.ctx.db.transaction(() => {
      this.ctx.db.prepare('UPDATE plans SET is_active = 0 WHERE is_active = 1').run()
      this.ctx.db.prepare('UPDATE plans SET is_active = 1, updated_at = ? WHERE id = ?').run(this.ctx.now(), id)
    })()
    return this.get(id)
  }

  /** Deleting the active plan makes the oldest remaining plan active. */
  delete(id: string): void {
    const plan = this.get(id)
    this.ctx.db.transaction(() => {
      this.ctx.db.prepare('DELETE FROM plans WHERE id = ?').run(id)
      if (plan.isActive) {
        this.ctx.db
          .prepare('UPDATE plans SET is_active = 1 WHERE id = (SELECT id FROM plans WHERE archived = 0 ORDER BY created_at LIMIT 1)')
          .run()
      }
    })()
  }

  /** A blank name becomes "Day N" — the day can be named later. */
  addDay(planId: string, input: DayInput): Plan {
    this.get(planId)
    const count = this.ctx.db.prepare('SELECT COUNT(*) FROM plan_days WHERE plan_id = ?').pluck().get(planId) as number
    if (count >= MAX_DAYS) throw new DomainError('VALIDATION', `A plan has at most ${MAX_DAYS} days`)
    const name = dayName(input?.name, count + 1)
    const note = cleanText(input?.note, 'Note', 2000)
    this.ctx.db
      .prepare('INSERT INTO plan_days (id, plan_id, position, name, note) VALUES (?, ?, ?, ?, ?)')
      .run(this.ctx.newId(), planId, count, name, note)
    return this.touch(planId)
  }

  /** Adds a day to the active plan; with no plan yet, first makes one called "My plan" (W23). */
  addDayToActive(input: DayInput): Plan {
    return this.ctx.db.transaction(() => {
      const active = this.ctx.db.prepare('SELECT id FROM plans WHERE is_active = 1').pluck().get() as string | undefined
      const planId = active ?? this.create({ name: DEFAULT_PLAN_NAME, note: null }).id
      return this.addDay(planId, input)
    })()
  }

  updateDay(dayId: string, input: DayInput): Plan {
    const planId = this.planOfDay(dayId)
    const position = this.ctx.db.prepare('SELECT position FROM plan_days WHERE id = ?').pluck().get(dayId) as number
    const name = dayName(input?.name, position + 1)
    const note = cleanText(input?.note, 'Note', 2000)
    this.ctx.db.prepare('UPDATE plan_days SET name = ?, note = ? WHERE id = ?').run(name, note, dayId)
    return this.touch(planId)
  }

  /** Moves a day to a new place in the rotation (0-based). */
  moveDay(dayId: string, toIndex: number): Plan {
    const planId = this.planOfDay(dayId)
    const ids = this.ctx.db.prepare('SELECT id FROM plan_days WHERE plan_id = ? ORDER BY position').pluck().all(planId) as string[]
    this.ctx.db.transaction(() => this.reorder('plan_days', ids, dayId, toIndex))()
    return this.touch(planId)
  }

  deleteDay(dayId: string): Plan {
    const planId = this.planOfDay(dayId)
    this.ctx.db.transaction(() => {
      this.ctx.db.prepare('DELETE FROM plan_days WHERE id = ?').run(dayId)
      const ids = this.ctx.db.prepare('SELECT id FROM plan_days WHERE plan_id = ? ORDER BY position').pluck().all(planId) as string[]
      this.renumber('plan_days', ids)
    })()
    return this.touch(planId)
  }

  /** Adds an exercise to the end of a day. Targets are optional (W4). */
  addItem(dayId: string, exerciseId: string, input: ItemInput = { targets: NO_TARGETS, note: null }): Plan {
    const planId = this.planOfDay(dayId)
    const exercise = this.ctx.db.prepare('SELECT archived FROM exercises WHERE id = ?').get(exerciseId) as { archived: number } | undefined
    if (!exercise) throw new DomainError('NOT_FOUND', 'Exercise not found')
    if (exercise.archived === 1) throw new DomainError('VALIDATION', 'This exercise is archived')
    const count = this.ctx.db.prepare('SELECT COUNT(*) FROM plan_items WHERE plan_day_id = ?').pluck().get(dayId) as number
    if (count >= MAX_ITEMS) throw new DomainError('VALIDATION', `A day has at most ${MAX_ITEMS} exercises`)
    const t = validTargets(input.targets)
    this.ctx.db
      .prepare(
        `INSERT INTO plan_items (id, plan_day_id, exercise_id, position, target_sets, target_reps_min, target_reps_max, target_weight_kg, target_duration_s, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(this.ctx.newId(), dayId, exerciseId, count, t.sets, t.repsMin, t.repsMax, t.weightKg, t.durationS, cleanText(input.note, 'Note', 500))
    return this.touch(planId)
  }

  /**
   * Adds an exercise to a day by its name (W23): the library exercise with that name (ignoring case and ё),
   * or a new one logged by weight, created on the spot.
   */
  addItemByName(dayId: string, name: string): Plan {
    this.planOfDay(dayId)
    return this.ctx.db.transaction(() => this.addItem(dayId, new ExerciseService(this.ctx).findOrCreate(name)))()
  }

  updateItem(itemId: string, input: ItemInput): Plan {
    const planId = this.planOfItem(itemId)
    const t = validTargets(input?.targets)
    this.ctx.db
      .prepare(
        `UPDATE plan_items SET target_sets = ?, target_reps_min = ?, target_reps_max = ?, target_weight_kg = ?, target_duration_s = ?, note = ?
         WHERE id = ?`
      )
      .run(t.sets, t.repsMin, t.repsMax, t.weightKg, t.durationS, cleanText(input?.note, 'Note', 500), itemId)
    return this.touch(planId)
  }

  moveItem(itemId: string, toIndex: number): Plan {
    const planId = this.planOfItem(itemId)
    const dayId = this.ctx.db.prepare('SELECT plan_day_id FROM plan_items WHERE id = ?').pluck().get(itemId) as string
    const ids = this.ctx.db.prepare('SELECT id FROM plan_items WHERE plan_day_id = ? ORDER BY position').pluck().all(dayId) as string[]
    this.ctx.db.transaction(() => this.reorder('plan_items', ids, itemId, toIndex))()
    return this.touch(planId)
  }

  deleteItem(itemId: string): Plan {
    const planId = this.planOfItem(itemId)
    const dayId = this.ctx.db.prepare('SELECT plan_day_id FROM plan_items WHERE id = ?').pluck().get(itemId) as string
    this.ctx.db.transaction(() => {
      this.ctx.db.prepare('DELETE FROM plan_items WHERE id = ?').run(itemId)
      const ids = this.ctx.db.prepare('SELECT id FROM plan_items WHERE plan_day_id = ? ORDER BY position').pluck().all(dayId) as string[]
      this.renumber('plan_items', ids)
    })()
    return this.touch(planId)
  }

  /**
   * The day Today suggests (W4): the day after the one of the latest workout from this plan, wrapping around;
   * day 1 when no workout used this plan yet.
   */
  private nextDay(days: PlanDay[]): string | null {
    if (days.length === 0) return null
    const placeholders = days.map(() => '?').join(', ')
    const last = this.ctx.db
      .prepare(`SELECT plan_day_id FROM workouts WHERE plan_day_id IN (${placeholders}) ORDER BY date DESC, started_at DESC, created_at DESC LIMIT 1`)
      .pluck()
      .get(...days.map((d) => d.id)) as string | undefined
    const index = last === undefined ? -1 : days.findIndex((d) => d.id === last)
    return days[(index + 1) % days.length]!.id
  }

  private planOfDay(dayId: string): string {
    const planId = this.ctx.db.prepare('SELECT plan_id FROM plan_days WHERE id = ?').pluck().get(dayId) as string | undefined
    if (planId === undefined) throw new DomainError('NOT_FOUND', 'Day not found')
    return planId
  }

  private planOfItem(itemId: string): string {
    const planId = this.ctx.db
      .prepare('SELECT d.plan_id FROM plan_items i JOIN plan_days d ON d.id = i.plan_day_id WHERE i.id = ?')
      .pluck()
      .get(itemId) as string | undefined
    if (planId === undefined) throw new DomainError('NOT_FOUND', 'Exercise not found in the plan')
    return planId
  }

  private touch(planId: string): Plan {
    this.ctx.db.prepare('UPDATE plans SET updated_at = ? WHERE id = ?').run(this.ctx.now(), planId)
    return this.get(planId)
  }

  private reorder(table: 'plan_days' | 'plan_items', ids: string[], id: string, toIndex: number): void {
    if (!Number.isInteger(toIndex)) throw new DomainError('VALIDATION', 'Unknown place')
    const rest = ids.filter((other) => other !== id)
    const index = Math.max(0, Math.min(rest.length, toIndex))
    rest.splice(index, 0, id)
    this.renumber(table, rest)
  }

  /** Saves the order. An unnamed day ("Day N") takes its new number, so it never reads "Day 2" in first place (W30). */
  private renumber(table: 'plan_days' | 'plan_items', ids: string[]): void {
    const update = this.ctx.db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`)
    ids.forEach((id, position) => update.run(position, id))
    if (table !== 'plan_days') return
    const name = this.ctx.db.prepare('SELECT name FROM plan_days WHERE id = ?').pluck()
    const rename = this.ctx.db.prepare('UPDATE plan_days SET name = ? WHERE id = ?')
    ids.forEach((id, position) => {
      if (/^Day \d+$/.test(name.get(id) as string)) rename.run(`Day ${position + 1}`, id)
    })
  }
}

function toItem(row: ItemRow): PlanItem {
  return {
    id: row.id,
    exercise: toSummary({
      id: row.ex_id,
      name: row.ex_name,
      kind: row.ex_kind,
      cardio_machine: row.ex_machine,
      muscle_group: row.ex_group,
      description: null,
      archived: row.ex_archived
    }),
    targets: {
      sets: row.target_sets,
      repsMin: row.target_reps_min,
      repsMax: row.target_reps_max,
      weightKg: row.target_weight_kg,
      durationS: row.target_duration_s
    },
    note: row.note
  }
}

function dayName(value: string | undefined, number: number): string {
  return cleanText(typeof value === 'string' ? value.replace(/\s+/g, ' ') : value, 'Day name', 80) ?? `Day ${number}`
}

/** Checks optional targets; one reps number means an exact count (min = max). */
export function validTargets(input: Targets | undefined): Targets {
  const t = input ?? NO_TARGETS
  const int = (value: number | null | undefined, field: string, min: number, max: number): number | null => {
    if (value === null || value === undefined) return null
    if (!Number.isInteger(value) || value < min || value > max) throw new DomainError('VALIDATION', `${field}: a whole number from ${min} to ${max}`)
    return value
  }
  const sets = int(t.sets, 'Sets', 1, 20)
  let repsMin = int(t.repsMin, 'Reps', 1, 200)
  let repsMax = int(t.repsMax, 'Reps', 1, 200)
  if (repsMin === null) repsMin = repsMax
  if (repsMax === null) repsMax = repsMin
  if (repsMin !== null && repsMax !== null && repsMin > repsMax) [repsMin, repsMax] = [repsMax, repsMin]
  let weightKg: number | null = null
  if (t.weightKg !== null && t.weightKg !== undefined) {
    const w = t.weightKg
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 0 || w > 1000) throw new DomainError('VALIDATION', 'Weight: from 0 to 1000 kg')
    if (Math.abs(w * 4 - Math.round(w * 4)) > 1e-9) throw new DomainError('VALIDATION', 'Weight: in steps of 0.25 kg')
    weightKg = Math.round(w * 4) / 4
  }
  const durationS = int(t.durationS, 'Duration', 1, 36000)
  return { sets, repsMin, repsMax, weightKg, durationS }
}
