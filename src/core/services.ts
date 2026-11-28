import type { ApiHandlers } from '../shared/api'
import type { AppStatus } from '../shared/types'
import type { Context } from './domain/context'
import { SettingsService } from './domain/settings'

/** The core's API: each method is a call into the domain layer. */
export function createHandlers(ctx: Context, app: { status(): AppStatus }): ApiHandlers {
  const settings = new SettingsService(ctx)
  return {
    'app.status': () => app.status(),
    'settings.get': () => settings.get(),
    'settings.setTheme': (theme) => settings.setTheme(theme)
  }
}
