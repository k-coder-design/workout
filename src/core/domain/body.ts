import { MEASUREMENT_UNITS, type BodyDayInput, type BodyTypeSummary, type MeasurementEntry, type MeasurementType, type MeasurementTypeInput, type MeasurementUnit } from '../../shared/types'
import type { Context } from './context'
import { DomainError } from './errors'
import { requiredName, searchKey } from './text'
import { validDate } from './workouts'

/** The highest value each unit accepts (W38). */
const MAX_VALUE: Record<MeasurementUnit, number> = { kg: 400, cm: 300, '%': 100 }
const NAME_MAX = 40
const TYPES_MAX = 30

interface TypeRow {
  id: string
  name: string
  unit: MeasurementUnit
  archived: number
}

interface EntryRow {
  id: string
  type_id: string
  date: string
  value: number
}

const toType = (r: TypeRow): MeasurementType => ({ id: r.id, name: r.name, unit: r.unit, archived: r.archived === 1 })
const toEntry = (r: EntryRow): MeasurementEntry => ({ id: r.id, typeId: r.type_id, date: r.date, value: r.value })

/**
 * Body weight and measurements (phase 7, W16, W38): types seeded by migration 5 (you can add, rename and hide them),
 * one value per type per day — a second value that day replaces the first.
 */
export class BodyService {
  constructor(private readonly ctx: Context) {}

  /** Every type in order (hidden ones too, marked), with its first and latest values. */
  types(): BodyTypeSummary[] {
    const types = this.ctx.db.prepare('SELECT id, name, unit, archived FROM measurement_types ORDER BY position, name').all() as TypeRow[]
    const edge = (order: 'ASC' | 'DESC') => this.ctx.db.prepare(`SELECT id, type_id, date, value FROM measurements WHERE type_id = ? ORDER BY date ${order} LIMIT 1`)
    const first = edge('ASC')
    const latest = edge('DESC')
    const count = this.ctx.db.prepare('SELECT COUNT(*) FROM measurements WHERE type_id = ?').pluck()
    return types.map((t) => {
      const f = first.get(t.id) as EntryRow | undefined
      const l = latest.get(t.id) as EntryRow | undefined
      return { type: toType(t), entries: count.get(t.id) as number, first: f ? toEntry(f) : null, latest: l ? toEntry(l) : null }
    })
  }

  /** One type's values, oldest first. */
  entries(typeId: string): MeasurementEntry[] {
    this.type(typeId)
    return (this.ctx.db.prepare('SELECT id, type_id, date, value FROM measurements WHERE type_id = ? ORDER BY date').all(typeId) as EntryRow[]).map(toEntry)
  }

  /** The values of one day. */
  day(date: string): MeasurementEntry[] {
    return (this.ctx.db.prepare('SELECT id, type_id, date, value FROM measurements WHERE date = ?').all(validDate(date)) as EntryRow[]).map(toEntry)
  }

  /** Saves the values typed for a day, all or none: a number sets that type's value, null clears it. */
  saveDay(input: BodyDayInput): MeasurementEntry[] {
    if (typeof input !== 'object' || input === null || !Array.isArray(input.values)) throw new DomainError('VALIDATION', 'Nothing to save')
    const date = validDate(input.date)
    const values = input.values.map((v) => {
      const type = this.type(v?.typeId)
      if (v.value === null) return { type, value: null }
      if (typeof v.value !== 'number' || !Number.isFinite(v.value) || v.value <= 0 || v.value > MAX_VALUE[type.unit]) {
        throw new DomainError('VALIDATION', `${type.name}: a number above 0, at most ${MAX_VALUE[type.unit]} ${type.unit}`)
      }
      return { type, value: Math.round(v.value * 100) / 100 }
    })
    if (new Set(values.map((v) => v.type.id)).size !== values.length) throw new DomainError('VALIDATION', 'Each measurement once per day')
    const upsert = this.ctx.db.prepare(
      'INSERT INTO measurements (id, type_id, date, value) VALUES (?, ?, ?, ?) ON CONFLICT (type_id, date) DO UPDATE SET value = excluded.value'
    )
    const remove = this.ctx.db.prepare('DELETE FROM measurements WHERE type_id = ? AND date = ?')
    this.ctx.db.transaction(() => {
      for (const v of values) {
        if (v.value === null) remove.run(v.type.id, date)
        else upsert.run(this.ctx.newId(), v.type.id, date, v.value)
      }
    })()
    return this.day(date)
  }

  deleteEntry(id: string): void {
    const result = this.ctx.db.prepare('DELETE FROM measurements WHERE id = ?').run(id)
    if (result.changes === 0) throw new DomainError('NOT_FOUND', 'Measurement not found')
  }

  createType(input: MeasurementTypeInput): MeasurementType {
    const name = this.freeName(input?.name)
    const unit = validUnit(input?.unit)
    const count = this.ctx.db.prepare('SELECT COUNT(*) FROM measurement_types').pluck().get() as number
    if (count >= TYPES_MAX) throw new DomainError('VALIDATION', `At most ${TYPES_MAX} measurement types`)
    const position = ((this.ctx.db.prepare('SELECT MAX(position) FROM measurement_types').pluck().get() as number | null) ?? 0) + 1
    const id = this.ctx.newId()
    this.ctx.db.prepare('INSERT INTO measurement_types (id, name, unit, position) VALUES (?, ?, ?, ?)').run(id, name, unit, position)
    return this.type(id)
  }

  /** Renames a type; its unit changes only while it has no values. */
  updateType(id: string, input: MeasurementTypeInput): MeasurementType {
    const type = this.type(id)
    const name = this.freeName(input?.name, id)
    const unit = validUnit(input?.unit)
    if (unit !== type.unit && (this.ctx.db.prepare('SELECT COUNT(*) FROM measurements WHERE type_id = ?').pluck().get(id) as number) > 0) {
      throw new DomainError('VALIDATION', `${type.name} already has values in ${type.unit}`)
    }
    this.ctx.db.prepare('UPDATE measurement_types SET name = ?, unit = ? WHERE id = ?').run(name, unit, id)
    return this.type(id)
  }

  /** Hides a type from the list and the day form, keeping its values; or shows it again. */
  setTypeArchived(id: string, archived: boolean): MeasurementType {
    this.type(id)
    this.ctx.db.prepare('UPDATE measurement_types SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id)
    return this.type(id)
  }

  private type(id: unknown): MeasurementType {
    const row = typeof id === 'string' ? (this.ctx.db.prepare('SELECT id, name, unit, archived FROM measurement_types WHERE id = ?').get(id) as TypeRow | undefined) : undefined
    if (!row) throw new DomainError('NOT_FOUND', 'Measurement type not found')
    return toType(row)
  }

  /** A name no other type has (case and ё ignored, W11). */
  private freeName(value: string, exceptId?: string): string {
    const name = requiredName(value, 'Name', NAME_MAX)
    const key = searchKey(name)
    const taken = (this.ctx.db.prepare('SELECT id, name FROM measurement_types').all() as Array<{ id: string; name: string }>).some(
      (t) => t.id !== exceptId && searchKey(t.name) === key
    )
    if (taken) throw new DomainError('VALIDATION', `"${name}" is already there`)
    return name
  }
}

function validUnit(unit: unknown): MeasurementUnit {
  if (!MEASUREMENT_UNITS.includes(unit as MeasurementUnit)) throw new DomainError('VALIDATION', 'Unit: kg, cm or %')
  return unit as MeasurementUnit
}
