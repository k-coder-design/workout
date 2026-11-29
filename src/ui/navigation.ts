import type { Exercise, Workout } from '../shared/types'

/** The tab bar of the approved design (phase 1). */
export type Tab = 'today' | 'plan' | 'calendar' | 'progress' | 'more'

/** Pages and sheets opened over the tabs. */
export type Overlay =
  | { type: 'exercise'; id: string; back: string }
  /** id null — a new exercise; `onSaved` lets a picker add it to a day right away. */
  | { type: 'exerciseForm'; id: string | null; name?: string; onSaved?: (exercise: Exercise) => void }
  /** The exercise library, opened from the Plan menu or More. */
  | { type: 'library'; back: string }
  | { type: 'item'; planId: string; itemId: string }
  /** dayId null — a new day. */
  | { type: 'day'; planId: string; dayId: string | null }
  /** planId null — a new plan. */
  | { type: 'plan'; planId: string | null }
  /** A workout in progress, or a finished one to look at and edit. */
  | { type: 'workout'; id: string }
  | { type: 'set'; workoutId: string; setId: string }
  /** A comment on an exercise of the workout, or a note for next time. */
  | { type: 'workoutText'; mode: 'comment' | 'note'; workoutId: string; workoutExerciseId: string }
  /** Typing an exercise name: added to the workout (W20), or replacing one (swap). */
  | { type: 'pickName'; mode: 'add' | 'swap'; workoutId: string; workoutExerciseId?: string; onDone: (workout: Workout) => void }
  /** Finish, or the title, date and comment of a finished workout; `onClosed` leaves the workout page too. */
  | { type: 'workoutDetails'; id: string; onClosed: () => void }
  | { type: 'workoutExercises'; id: string; current: number; onPick: (index: number) => void }
  /** Cardio on its own, from Today (phase 4) or for another day from the Calendar (phase 5). */
  | { type: 'cardio'; date?: string }
  /** Logging a workout or cardio on a chosen day, from the Calendar. */
  | { type: 'logDay'; date: string }
  /** One exercise's progress (W39), from Progress → Strength. */
  | { type: 'progressExercise'; id: string }
  /** Body (phase 7): the page from More, a day's measurements, a measurement type (id null — a new one). */
  | { type: 'body' }
  | { type: 'bodyDay'; date: string }
  | { type: 'bodyType'; id: string | null }

export type Navigate = (overlay: Overlay) => void
