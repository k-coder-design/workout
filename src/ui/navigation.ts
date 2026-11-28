import type { Exercise } from '../shared/types'

/** The tab bar of the approved design (phase 1). */
export type Tab = 'today' | 'plan' | 'calendar' | 'progress' | 'more'

/** The Plan tab shows the plan or the exercise library. */
export type PlanSection = 'plan' | 'library'

/** Pages and sheets opened over the tabs. */
export type Overlay =
  | { type: 'exercise'; id: string; back: string }
  /** id null — a new exercise; `onSaved` lets a picker add it to a day right away. */
  | { type: 'exerciseForm'; id: string | null; name?: string; onSaved?: (exercise: Exercise) => void }
  | { type: 'pickExercise'; dayId: string; dayName: string }
  | { type: 'item'; planId: string; itemId: string }
  /** dayId null — a new day. */
  | { type: 'day'; planId: string; dayId: string | null }
  /** planId null — a new plan. */
  | { type: 'plan'; planId: string | null }

export type Navigate = (overlay: Overlay) => void
