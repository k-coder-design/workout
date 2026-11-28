import type { AppStatus, Settings, Theme } from './types'

/**
 * Everything the interface can ask the core (in the Worker). The interface never touches the database:
 * it calls these methods through the client (src/ui/lib/client.ts).
 */
export interface ApiContract {
  'app.status'(): AppStatus
  'settings.get'(): Settings
  'settings.setTheme'(theme: Theme): Settings
}

export type ApiMethod = keyof ApiContract

export type ApiHandlers = { [M in ApiMethod]: (...args: Parameters<ApiContract[M]>) => ReturnType<ApiContract[M]> }

/** Methods that change data: the Worker saves the database after each of them. */
export const WRITE_METHODS: ReadonlySet<ApiMethod> = new Set<ApiMethod>(['settings.setTheme'])

const METHODS: ReadonlySet<string> = new Set<ApiMethod>(['app.status', 'settings.get', 'settings.setTheme'])

export const isApiMethod = (method: unknown): method is ApiMethod => typeof method === 'string' && METHODS.has(method)
