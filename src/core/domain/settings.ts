import type { Settings, Theme } from '../../shared/types'
import type { Context } from './context'
import { DomainError } from './errors'

const THEMES: readonly Theme[] = ['system', 'light', 'dark']

export class SettingsService {
  constructor(private readonly ctx: Context) {}

  get(): Settings {
    const theme = this.read('theme')
    return {
      theme: THEMES.includes(theme as Theme) ? (theme as Theme) : 'system',
      firstOpenedOn: this.read('first_opened_on')
    }
  }

  setTheme(theme: Theme): Settings {
    if (!THEMES.includes(theme)) throw new DomainError('VALIDATION', 'Unknown appearance')
    this.write('theme', theme)
    return this.get()
  }

  /** Called once when a new, empty database is created. */
  markFirstOpened(today: string): void {
    if (this.read('first_opened_on') === null) this.write('first_opened_on', today)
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
