import {
  CARDIO_MACHINES,
  EXERCISE_KINDS,
  MUSCLE_GROUPS,
  type CardioMachine,
  type Exercise,
  type ExerciseInput,
  type ExerciseKind,
  type ExerciseLink,
  type ExerciseQuery,
  type ExerciseSummary,
  type MuscleGroup
} from '../../shared/types'
import type { Context } from './context'
import { DomainError } from './errors'
import { cleanText, httpsUrl, requiredName, searchKey } from './text'

const MAX_LINKS = 20

interface ExerciseRow {
  id: string
  name: string
  kind: ExerciseKind
  cardio_machine: CardioMachine | null
  muscle_group: MuscleGroup | null
  description: string | null
  archived: number
}

export function toSummary(row: ExerciseRow): ExerciseSummary {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    cardioMachine: row.cardio_machine,
    muscleGroup: row.muscle_group,
    archived: row.archived === 1
  }
}

/** The exercise library: one name in any language (W11), a kind, a muscle group, a description and links (W10). */
export class ExerciseService {
  constructor(private readonly ctx: Context) {}

  /** Library order: by name, Russian and English sorted together. */
  list(query: ExerciseQuery = {}): ExerciseSummary[] {
    const rows = this.ctx.db
      .prepare(
        `SELECT id, name, kind, cardio_machine, muscle_group, description, archived FROM exercises
         WHERE (@archived = 1 OR archived = 0) AND (@group IS NULL OR muscle_group = @group)`
      )
      .all({ archived: query.includeArchived ? 1 : 0, group: query.muscleGroup ?? null }) as ExerciseRow[]
    const text = query.text ? searchKey(query.text) : ''
    return rows
      .filter((row) => text === '' || searchKey(row.name).includes(text))
      .sort((a, b) => a.name.localeCompare(b.name, ['ru', 'en'], { sensitivity: 'base' }))
      .map(toSummary)
  }

  get(id: string): Exercise {
    const row = this.row(id)
    const links = this.ctx.db
      .prepare('SELECT url, title FROM exercise_links WHERE exercise_id = ? ORDER BY position')
      .all(id) as ExerciseLink[]
    const usedInPlans = this.ctx.db
      .prepare(
        `SELECT DISTINCT p.name FROM plan_items i JOIN plan_days d ON d.id = i.plan_day_id JOIN plans p ON p.id = d.plan_id
         WHERE i.exercise_id = ? ORDER BY p.name`
      )
      .pluck()
      .all(id) as string[]
    return { ...toSummary(row), description: row.description, links, usedInPlans }
  }

  create(input: ExerciseInput): Exercise {
    const clean = this.validate(input, null)
    const id = this.ctx.newId()
    const now = this.ctx.now()
    this.ctx.db.transaction(() => {
      this.ctx.db
        .prepare(
          `INSERT INTO exercises (id, name, search_key, kind, cardio_machine, muscle_group, description, archived, created_at, updated_at)
           VALUES (@id, @name, @key, @kind, @machine, @group, @description, 0, @now, @now)`
        )
        .run({ id, now, ...clean.row })
      this.writeLinks(id, clean.links)
    })()
    return this.get(id)
  }

  update(id: string, input: ExerciseInput): Exercise {
    const existing = this.row(id)
    const clean = this.validate(input, id)
    if (existing.kind !== clean.row.kind && this.isUsed(id) && (existing.kind === 'cardio') !== (clean.row.kind === 'cardio')) {
      throw new DomainError('VALIDATION', 'An exercise used in a plan cannot switch between cardio and strength')
    }
    this.ctx.db.transaction(() => {
      this.ctx.db
        .prepare(
          `UPDATE exercises SET name = @name, search_key = @key, kind = @kind, cardio_machine = @machine, muscle_group = @group,
           description = @description, updated_at = @now WHERE id = @id`
        )
        .run({ id, now: this.ctx.now(), ...clean.row })
      this.ctx.db.prepare('DELETE FROM exercise_links WHERE exercise_id = ?').run(id)
      this.writeLinks(id, clean.links)
    })()
    return this.get(id)
  }

  /**
   * The library exercise with this name (case and ё ignored), or a new one logged by weight (W23) — how
   * exercises are added to plan days and workouts by typing a name.
   */
  findOrCreate(name: string): string {
    const clean = requiredName(name, 'Exercise name', 120)
    const existing = this.ctx.db
      .prepare('SELECT id FROM exercises WHERE search_key = ? AND archived = 0')
      .pluck()
      .get(searchKey(clean)) as string | undefined
    return existing ?? this.create({ name: clean, kind: 'weight', cardioMachine: null, muscleGroup: null, description: null, links: [] }).id
  }

  /** Changes only how sets are logged, e.g. "Per side × 2" on the plan's exercise sheet (W23). Same rules as update. */
  setKind(id: string, kind: ExerciseKind): Exercise {
    const e = this.get(id)
    return this.update(id, {
      name: e.name,
      kind,
      cardioMachine: kind === 'cardio' ? e.cardioMachine : null,
      muscleGroup: e.muscleGroup,
      description: e.description,
      links: e.links
    })
  }

  /** Archived exercises leave the library and pickers; plans and history keep them. */
  setArchived(id: string, archived: boolean): Exercise {
    const existing = this.row(id)
    if (!archived) this.checkNameFree(existing.name, id)
    this.ctx.db.prepare('UPDATE exercises SET archived = ?, updated_at = ? WHERE id = ?').run(archived ? 1 : 0, this.ctx.now(), id)
    return this.get(id)
  }

  /** Only an exercise no plan uses; otherwise archive it. */
  delete(id: string): void {
    this.row(id)
    if (this.isUsed(id)) throw new DomainError('VALIDATION', 'This exercise is in a plan. Remove it from the plan first, or archive it.')
    if (this.ctx.db.prepare('SELECT 1 FROM workout_exercises WHERE exercise_id = ? LIMIT 1').get(id) !== undefined) {
      throw new DomainError('VALIDATION', 'This exercise has logged workouts. Archive it instead — its history stays.')
    }
    this.ctx.db.prepare('DELETE FROM exercises WHERE id = ?').run(id)
  }

  private row(id: string): ExerciseRow {
    const row = this.ctx.db
      .prepare('SELECT id, name, kind, cardio_machine, muscle_group, description, archived FROM exercises WHERE id = ?')
      .get(id) as ExerciseRow | undefined
    if (!row) throw new DomainError('NOT_FOUND', 'Exercise not found')
    return row
  }

  private isUsed(id: string): boolean {
    return this.ctx.db.prepare('SELECT 1 FROM plan_items WHERE exercise_id = ? LIMIT 1').get(id) !== undefined
  }

  private validate(input: ExerciseInput, id: string | null) {
    if (typeof input !== 'object' || input === null) throw new DomainError('VALIDATION', 'Nothing to save')
    const name = requiredName(input.name, 'Name', 120)
    if (!EXERCISE_KINDS.includes(input.kind)) throw new DomainError('VALIDATION', 'Choose how sets are logged')
    let machine: CardioMachine | null = null
    if (input.kind === 'cardio') {
      if (!input.cardioMachine || !CARDIO_MACHINES.includes(input.cardioMachine)) throw new DomainError('VALIDATION', 'Choose the cardio machine')
      machine = input.cardioMachine
    }
    const group = input.muscleGroup ?? null
    if (group !== null && !MUSCLE_GROUPS.includes(group)) throw new DomainError('VALIDATION', 'Unknown muscle group')
    const description = cleanText(input.description, 'Description', 5000)
    const links = Array.isArray(input.links) ? input.links : []
    if (links.length > MAX_LINKS) throw new DomainError('VALIDATION', `At most ${MAX_LINKS} links`)
    const cleanLinks = links.map((link) => ({ url: httpsUrl(link.url), title: cleanText(link.title, 'Link title', 200) }))
    this.checkNameFree(name, id)
    return {
      row: { name, key: searchKey(name), kind: input.kind, machine, group, description },
      links: cleanLinks
    }
  }

  /** Two library exercises with the same name would be impossible to tell apart in pickers. */
  private checkNameFree(name: string, id: string | null): void {
    const clash = this.ctx.db
      .prepare('SELECT 1 FROM exercises WHERE search_key = ? AND archived = 0 AND id IS NOT ?')
      .get(searchKey(name), id)
    if (clash !== undefined) throw new DomainError('VALIDATION', `"${name}" is already in the library`)
  }

  private writeLinks(id: string, links: ExerciseLink[]): void {
    const insert = this.ctx.db.prepare('INSERT INTO exercise_links (id, exercise_id, url, title, position) VALUES (?, ?, ?, ?, ?)')
    links.forEach((link, position) => insert.run(this.ctx.newId(), id, link.url, link.title, position))
  }
}
