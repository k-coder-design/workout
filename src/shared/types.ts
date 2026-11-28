/** Types shared by the core (in the Worker) and the interface. Field names follow docs/DATA_MODEL.md. */

export type Theme = 'system' | 'light' | 'dark'

export interface Settings {
  theme: Theme
  /** Local date YYYY-MM-DD when the app was first opened on this phone. */
  firstOpenedOn: string | null
}

export interface AppStatus {
  schemaVersion: number
  /** How many times the database has been saved on this phone. */
  saveNumber: number
}

export type ErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'INTERNAL' | 'STORAGE' | 'MISSING'

export interface AppError {
  code: ErrorCode
  message: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }
