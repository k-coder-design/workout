import type { Settings } from '../../shared/types'
import type { Context } from './context'
import { DomainError } from './errors'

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

  markBackup(today: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new DomainError('VALIDATION', 'Date: YYYY-MM-DD')
    this.write('last_backup_on', today)
  }

  private read(key: string): string | null {
    return (this.ctx.db.prepare('SELECT value FROM settings WHERE key = ?').pluck().get(key) as string | undefined) ?? null
  }

  private write(key: string, value: string): void {
    this.ctx.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, value)
  }
}
