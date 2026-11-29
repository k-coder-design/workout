import {
  CARDIO_MACHINES,
  type CardioMachine,
  type CardioPoint,
  type ExerciseKind,
  type ExerciseProgress,
  type LeadChange,
  PROGRESS_PERIODS,
  type ProgressHistoryPoint,
  type ProgressLead,
  type ProgressPeriod,
  type StrengthOverview,
  type StrengthOverviewRow,
  type MuscleGroup,
  type PersonalRecord,
  type PlanAdherence,
  type ProgressExercise,
  type ProgressPoint
} from '../../shared/types'
import { toCardio, type CardioRow } from './cardio'
import type { Context } from './context'
import { DomainError } from './errors'
import { toSummary } from './exercises'
import { addDays, FROM_PLAN, validDate } from './workouts'

/** Reps above this make the 1-rep max estimate too rough to show (W36). */
const E1RM_MAX_REPS = 12
/** Plan vs actual looks back this many days, today included. */
const ADHERENCE_DAYS = 28
/** Days in each period, today included (W39); everything has no start. */
const PERIOD_DAYS: Record<ProgressPeriod, number | null> = { '4w': 28, '3m': 91, all: null }

interface SetRow {
  workout_id: string
  date: string
  exercise_id: string
  weight_kg: number | null
  reps: number | null
  counted: number
  duration_s: number | null
}

interface ExerciseRow {
  id: string
  name: string
  kind: ExerciseKind
  cardio_machine: CardioMachine | null
  muscle_group: MuscleGroup | null
  archived: number
}

type CountedSet = Pick<SetRow, 'weight_kg' | 'reps' | 'duration_s'>

const round1 = (value: number): number => Math.round(value * 10) / 10
const maxOf = (values: number[]): number | null => (values.length === 0 ? null : Math.max(...values))
const sumOf = (values: number[]): number | null => (values.length === 0 ? null : values.reduce((a, b) => a + b, 0))

const round2 = (value: number): number => Math.round(value * 100) / 100

export const leadOf = (kind: ExerciseKind): ProgressLead => (kind === 'timed' ? 'time' : 'set')

/** The number the chart and the mini line follow: the top weight (reps without weight), or the longest set. */
export function leadValue(lead: ProgressLead, p: ProgressPoint): number | null {
  if (lead === 'time') return p.longestS
  return p.topWeightKg ?? p.bestReps
}

/** `b` against the earlier `a` (W39): a heavier or lighter top weight decides, then the reps at it; time for timed. */
export function compareLead(lead: ProgressLead, a: ProgressPoint, b: ProgressPoint): LeadChange | null {
  const direction = (delta: number): LeadChange['direction'] => (delta > 0 ? 'up' : delta < 0 ? 'down' : 'same')
  if (lead === 'time') {
    if (a.longestS === null || b.longestS === null) return null
    const seconds = b.longestS - a.longestS
    return { direction: direction(seconds), weightKg: null, reps: null, seconds: seconds === 0 ? null : seconds }
  }
  if (a.topWeightKg !== null && b.topWeightKg !== null && a.topWeightKg !== b.topWeightKg) {
    const weightKg = round2(b.topWeightKg - a.topWeightKg)
    return { direction: direction(weightKg), weightKg, reps: null, seconds: null }
  }
  if (a.bestReps === null || b.bestReps === null) return null
  const reps = b.bestReps - a.bestReps
  return { direction: direction(reps), weightKg: null, reps: reps === 0 ? null : reps, seconds: null }
}

/** Epley's estimate; a single rep is the weight itself. */
export const estimate1rm = (weightKg: number, reps: number): number => (reps === 1 ? weightKg : weightKg * (1 + reps / 30))

/** One workout's numbers from its counted sets (W36). */
export function pointOf(workoutId: string, date: string, sets: CountedSet[]): ProgressPoint {
  const weighted = sets.filter((s): s is CountedSet & { weight_kg: number; reps: number } => s.weight_kg !== null && s.reps !== null)
  const topWeightKg = maxOf(sets.flatMap((s) => (s.weight_kg === null ? [] : [s.weight_kg])))
  const withReps = sets.flatMap((s) => (s.reps === null ? [] : [s.reps]))
  const bestReps = weighted.length > 0 ? maxOf(weighted.filter((s) => s.weight_kg === topWeightKg).map((s) => s.reps)) : maxOf(withReps)
  const e1rm = maxOf(weighted.filter((s) => s.reps >= 1 && s.reps <= E1RM_MAX_REPS && s.weight_kg > 0).map((s) => estimate1rm(s.weight_kg, s.reps)))
  const durations = sets.flatMap((s) => (s.duration_s === null ? [] : [s.duration_s]))
  return {
    workoutId,
    date,
    topWeightKg,
    bestReps,
    e1rmKg: e1rm === null ? null : round1(e1rm),
    volumeKg: weighted.length === 0 ? null : round1(weighted.reduce((sum, s) => sum + s.weight_kg * s.reps, 0)),
    totalReps: sumOf(withReps),
    longestS: maxOf(durations),
    totalS: sumOf(durations),
    sets: sets.length
  }
}

/**
 * Progress (phase 6, W36): per exercise, each finished workout's top weight, estimated 1-rep max, volume and best
 * reps; personal records; plan vs actual; cardio trends. Only counted sets of finished workouts count.
 */
export class ProgressService {
  constructor(private readonly ctx: Context) {}

  /** Exercises with counted sets in finished workouts, the most recently done first (cardio has its own trends). */
  exercises(): ProgressExercise[] {
    const rows = this.ctx.db
      .prepare(
        `SELECT e.id, e.name, e.kind, e.cardio_machine, e.muscle_group, e.archived, COUNT(DISTINCT w.id) AS sessions, MAX(w.date) AS last_date
         FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
         WHERE w.status = 'done' AND s.counted = 1 AND e.kind <> 'cardio'
         GROUP BY e.id ORDER BY last_date DESC, e.name`
      )
      .all() as Array<ExerciseRow & { sessions: number; last_date: string }>
    return rows.map((r) => ({ exercise: toSummary({ ...r, description: null }), sessions: r.sessions, lastDate: r.last_date }))
  }

  /**
   * One exercise's workouts in a period (W39), oldest first, each against the one before and marked when it set a
   * record; the period's change runs from the last workout before it (the first ever for everything).
   */
  exercise(exerciseId: string, today?: string, period: ProgressPeriod = 'all'): ExerciseProgress {
    const row = this.exerciseRow(exerciseId)
    const from = this.periodFrom(today, period)
    const lead = leadOf(row.kind)
    const all = this.sessions(exerciseId).map((s) => pointOf(s.workoutId, s.date, s.sets))
    const recordIds = new Set(this.recordsOf(row).map((r) => r.workoutId))
    const points: ProgressHistoryPoint[] = []
    all.forEach((p, i) => {
      if (from !== null && p.date < from) return
      const before = all[i - 1]
      points.push({ ...p, change: before ? compareLead(lead, before, p) : null, record: recordIds.has(p.workoutId) })
    })
    const earlier = all.length - points.length
    const baseline = from === null ? (all.length > 1 ? all[0]! : null) : (all[earlier - 1] ?? (points.length > 1 ? points[0]! : null))
    const latest = points[points.length - 1]
    return {
      exercise: toSummary({ ...row, description: null }),
      lead,
      period,
      from,
      points,
      baseline,
      change: baseline && latest && baseline.workoutId !== latest.workoutId ? compareLead(lead, baseline, latest) : null,
      earlier
    }
  }

  /**
   * Every exercise at once (W39): those done in the period, the most recently done first, each with its latest best
   * set, the change since the last workout before the period (or the first in it), a mini line and its records; and
   * those not done in it.
   */
  overview(today: string, period: ProgressPeriod): StrengthOverview {
    const to = validDate(today)
    const from = this.periodFrom(to, period)
    const rows: StrengthOverviewRow[] = []
    const resting: StrengthOverview['resting'] = []
    const workouts = new Set<string>()
    for (const e of this.exercises()) {
      const progress = this.exercise(e.exercise.id, to, period)
      const latest = progress.points[progress.points.length - 1]
      if (!latest) {
        resting.push({ exercise: e.exercise, lastDate: e.lastDate })
        continue
      }
      for (const p of progress.points) workouts.add(p.workoutId)
      rows.push({
        exercise: progress.exercise,
        lead: progress.lead,
        latest,
        change: progress.change,
        spark: progress.points.flatMap((p) => {
          const value = leadValue(progress.lead, p)
          return value === null ? [] : [value]
        }),
        sessions: progress.points.length,
        records: progress.points.filter((p) => p.record).length
      })
    }
    const count = (direction: LeadChange['direction']) => rows.filter((r) => r.change?.direction === direction).length
    return {
      period,
      from,
      to,
      workouts: workouts.size,
      rows,
      resting,
      up: count('up'),
      same: count('same'),
      down: count('down'),
      records: rows.reduce((n, r) => n + r.records, 0)
    }
  }

  /**
   * The latest personal records, newest first (W36): a top weight heavier than every earlier workout's, or — at a
   * weight lifted before — more reps than ever at that weight or heavier (for sets without weight, more reps than
   * ever). A first workout sets no record.
   */
  records(limit = 5): PersonalRecord[] {
    const exercises = this.ctx.db
      .prepare(
        `SELECT DISTINCT e.id, e.name, e.kind, e.cardio_machine, e.muscle_group, e.archived FROM exercises e
         JOIN workout_exercises we ON we.exercise_id = e.id JOIN sets s ON s.workout_exercise_id = we.id WHERE e.kind <> 'cardio'`
      )
      .all() as ExerciseRow[]
    const found = exercises.flatMap((e) => this.recordsOf(e))
    return found.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1)).slice(0, Math.max(1, Math.min(50, Math.floor(limit))))
  }

  /** One exercise's records, oldest first (the rules above). */
  private recordsOf(e: ExerciseRow): PersonalRecord[] {
    const summary = toSummary({ ...e, description: null })
    const found: PersonalRecord[] = []
    const earlier: CountedSet[] = []
    for (const session of this.sessions(e.id)) {
      const point = pointOf(session.workoutId, session.date, session.sets)
      if (earlier.length > 0) {
        const earlierTop = maxOf(earlier.flatMap((s) => (s.weight_kg === null ? [] : [s.weight_kg])))
        const top = point.topWeightKg
        if (top !== null && earlierTop !== null && top > earlierTop) {
          found.push({ exercise: summary, workoutId: session.workoutId, date: session.date, type: 'weight', weightKg: top, reps: point.bestReps })
        } else if (top !== null && point.bestReps !== null) {
          const before = maxOf(earlier.flatMap((s) => (s.weight_kg !== null && s.weight_kg >= top && s.reps !== null ? [s.reps] : [])))
          if (before !== null && point.bestReps > before) {
            found.push({ exercise: summary, workoutId: session.workoutId, date: session.date, type: 'reps', weightKg: top, reps: point.bestReps })
          }
        } else if (top === null && point.bestReps !== null) {
          const before = maxOf(earlier.flatMap((s) => (s.weight_kg === null && s.reps !== null ? [s.reps] : [])))
          if (before !== null && point.bestReps > before) {
            found.push({ exercise: summary, workoutId: session.workoutId, date: session.date, type: 'reps', weightKg: null, reps: point.bestReps })
          }
        }
      }
      earlier.push(...session.sets)
    }
    return found
  }

  /**
   * Plan vs actual (W36) over the 28 days up to `today`, in finished workouts of a plan day: the sets the plan asked
   * for, and how many were done (each exercise counts up to its planned sets, warm-ups included); exercises skipped
   * and added.
   */
  adherence(today: string): PlanAdherence {
    const to = validDate(today)
    const from = addDays(to, -(ADHERENCE_DAYS - 1))
    const where = `w.status = 'done' AND w.plan_day_id IS NOT NULL AND w.date BETWEEN ? AND ?`
    const planned = this.ctx.db
      .prepare(
        `SELECT we.planned_sets, we.status, (SELECT COUNT(*) FROM sets s WHERE s.workout_exercise_id = we.id) AS done
         FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id WHERE ${where} AND ${FROM_PLAN}`
      )
      .all(from, to) as Array<{ planned_sets: number | null; status: string; done: number }>
    const added = this.ctx.db
      .prepare(`SELECT COUNT(*) FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id WHERE ${where} AND NOT ${FROM_PLAN} AND we.substitute_for IS NULL`)
      .pluck()
      .get(from, to) as number
    const workouts = this.ctx.db.prepare(`SELECT COUNT(*) FROM workouts w WHERE ${where}`).pluck().get(from, to) as number
    return {
      from,
      to,
      plannedSets: planned.reduce((n, p) => n + (p.planned_sets ?? 0), 0),
      doneSets: planned.reduce((n, p) => n + (p.planned_sets === null ? 0 : Math.min(p.done, p.planned_sets)), 0),
      skipped: planned.filter((p) => p.status === 'skipped').length,
      added,
      workouts
    }
  }

  /** Every saved session on a machine, oldest first, for the cardio trends. */
  cardio(machine: CardioMachine): CardioPoint[] {
    if (!CARDIO_MACHINES.includes(machine)) throw new DomainError('VALIDATION', 'Choose the machine')
    const rows = this.ctx.db
      .prepare(
        `SELECT w.id AS workout_id, w.date, c.* FROM cardio_details c JOIN workout_exercises we ON we.id = c.workout_exercise_id
         JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
         WHERE e.cardio_machine = ? ORDER BY w.date, w.started_at, we.position`
      )
      .all(machine) as Array<CardioRow & { workout_id: string; date: string }>
    return rows.map((r) => ({ workoutId: r.workout_id, date: r.date, details: toCardio(r) }))
  }

  private exerciseRow(exerciseId: string): ExerciseRow {
    const row = this.ctx.db.prepare('SELECT id, name, kind, cardio_machine, muscle_group, archived FROM exercises WHERE id = ?').get(exerciseId) as ExerciseRow | undefined
    if (!row) throw new DomainError('NOT_FOUND', 'Exercise not found')
    return row
  }

  /** The first day of a period ending today; null for everything. */
  private periodFrom(today: string | undefined, period: ProgressPeriod): string | null {
    if (!PROGRESS_PERIODS.includes(period)) throw new DomainError('VALIDATION', 'Period: 4w, 3m or all')
    const days = PERIOD_DAYS[period]
    if (days === null) return null
    return addDays(validDate(today), -(days - 1))
  }

  /** Counted sets of an exercise per finished workout, oldest first (an exercise done twice in one workout is merged). */
  private sessions(exerciseId: string): Array<{ workoutId: string; date: string; sets: CountedSet[] }> {
    const rows = this.ctx.db
      .prepare(
        `SELECT w.id AS workout_id, w.date, s.weight_kg, s.reps, s.duration_s
         FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN workouts w ON w.id = we.workout_id
         WHERE we.exercise_id = ? AND w.status = 'done' AND s.counted = 1
         ORDER BY w.date, w.started_at, w.created_at, we.position, s.position`
      )
      .all(exerciseId) as Array<CountedSet & { workout_id: string; date: string }>
    const sessions: Array<{ workoutId: string; date: string; sets: CountedSet[] }> = []
    for (const r of rows) {
      const lastSession = sessions[sessions.length - 1]
      const set = { weight_kg: r.weight_kg, reps: r.reps, duration_s: r.duration_s }
      if (lastSession?.workoutId === r.workout_id) lastSession.sets.push(set)
      else sessions.push({ workoutId: r.workout_id, date: r.date, sets: [set] })
    }
    return sessions
  }
}
