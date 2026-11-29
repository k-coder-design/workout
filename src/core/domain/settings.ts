import type { BackupReminder, Settings } from '../../shared/types'
import type { Context } from './context'
import { DomainError } from './errors'
import { addDays, daysBetween } from './workouts'

/** Days of changes not in a backup before Today reminds to save one (W41). */
export const REMIND_AFTER_DAYS = 7
/** "Not now" hides the reminder for this many days. */
export const SNOOZE_DAYS = 3

const BACKUP_KEYS = ['last_backup_on', 'changed_since_backup', 'backup_snoozed_until'] as const

/** App settings. No theme: the app is dark only (W19); a `theme` row from phase 0 is ignored. */
export class SettingsService {
  constructor(private readonly ctx: Context) {}

  get(): Settings {
    return { firstOpenedOn: this.read('first_opened_on'), lastBackupOn: this.read('last_backup_on') }
  }

  /** Called once when a new, empty database is created. */
  markFirstOpened(today: string): void {
    if (this.read('first_opened_on') === null) this.write('first_opened_on', today)
  }

  /** A backup was made: everything is in it now, and the reminder starts over. */
  markBackup(today: string): void {
    checkDate(today)
    this.write('last_backup_on', today)
    this.remove('changed_since_backup')
    this.remove('backup_snoozed_until')
  }

  /** The backup keys as they are, to put back after a backup file is made (the file carries them marked). */
  backupState(): Record<string, string | null> {
    return Object.fromEntries(BACKUP_KEYS.map((key) => [key, this.read(key)]))
  }

  putBackupState(state: Record<string, string | null>): void {
    for (const key of BACKUP_KEYS) {
      const value = state[key] ?? null
      if (value === null) this.remove(key)
      else this.write(key, value)
    }
  }

  /** Something was added, changed or deleted after the last backup (every write but the backup ones, W41). */
  markChanged(): void {
    if (this.read('changed_since_backup') === null) this.write('changed_since_backup', '1')
  }

  /**
   * Remind when something changed since the last backup and it is a week or more old — or, with no backup yet,
   * the app was first opened a week or more ago — unless "Not now" was tapped in the last few days.
   */
  backupReminder(today: string): BackupReminder {
    checkDate(today)
    const lastBackupOn = this.read('last_backup_on')
    const since = lastBackupOn ?? this.read('first_opened_on')
    const days = since === null ? null : Math.max(0, daysBetween(since, today))
    const snoozedUntil = this.read('backup_snoozed_until')
    const due =
      this.read('changed_since_backup') !== null && (days === null || days >= REMIND_AFTER_DAYS) && (snoozedUntil === null || today >= snoozedUntil)
    return { due, lastBackupOn, days }
  }

  /** "Not now": the reminder comes back after SNOOZE_DAYS days. */
  snoozeBackupReminder(today: string): void {
    checkDate(today)
    this.write('backup_snoozed_until', addDays(today, SNOOZE_DAYS))
  }

  private read(key: string): string | null {
    return (this.ctx.db.prepare('SELECT value FROM settings WHERE key = ?').pluck().get(key) as string | undefined) ?? null
  }

  private write(key: string, value: string): void {
    this.ctx.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, value)
  }

  private remove(key: string): void {
    this.ctx.db.prepare('DELETE FROM settings WHERE key = ?').run(key)
  }
}

function checkDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new DomainError('VALIDATION', 'Date: YYYY-MM-DD')
}
