import type { CardioMachine, ExerciseKind, ExerciseSummary, MuscleGroup, Targets } from '../../shared/types'

export const KIND_LABELS: Record<ExerciseKind, string> = {
  weight: 'Weight',
  plates: 'Plates × 2',
  bodyweight: 'Bodyweight',
  timed: 'Timed',
  cardio: 'Cardio'
}

/** What each kind means, shown under the choice in the exercise form. */
export const KIND_HINTS: Record<ExerciseKind, string> = {
  weight: 'Total weight × reps',
  plates: 'Weight per side × 2 (the bar is not counted)',
  bodyweight: 'Reps, with optional added weight',
  timed: 'Duration, with optional weight',
  cardio: 'Time, distance and level on a machine'
}

export const GROUP_LABELS: Record<MuscleGroup, string> = {
  back: 'Back',
  chest: 'Chest',
  shoulders: 'Shoulders',
  arms: 'Arms',
  legs: 'Legs',
  glutes: 'Glutes',
  core: 'Core',
  full_body: 'Full body',
  cardio: 'Cardio'
}

export const MACHINE_LABELS: Record<CardioMachine, string> = {
  treadmill: 'Treadmill',
  bike: 'Bike',
  elliptical: 'Elliptical',
  stairs: 'Stair climber'
}

export function kindLabel(exercise: Pick<ExerciseSummary, 'kind' | 'cardioMachine'>): string {
  return exercise.kind === 'cardio' && exercise.cardioMachine ? MACHINE_LABELS[exercise.cardioMachine] : KIND_LABELS[exercise.kind]
}

/** 12.5 → "12.5", 20 → "20" (a dot, as the phone's number pad types it). */
export const kg = (value: number): string => String(Math.round(value * 100) / 100)

/** 45 → "45 s", 90 → "1:30", 3600 → "60:00". */
export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export const hasTargets = (t: Targets): boolean => t.sets !== null || t.repsMin !== null || t.weightKg !== null || t.durationS !== null

/** "3 × 8–10 · 12.5 kg", "7.5 × 2 kg" for plates (W9), "No target" when nothing is set. */
export function targetText(targets: Targets, kind: ExerciseKind): string {
  const parts: string[] = []
  const reps = targets.repsMin === null ? null : targets.repsMin === targets.repsMax ? String(targets.repsMin) : `${targets.repsMin}–${targets.repsMax}`
  if (targets.sets !== null && reps !== null) parts.push(`${targets.sets} × ${reps}`)
  else if (targets.sets !== null) parts.push(targets.sets === 1 ? '1 set' : `${targets.sets} sets`)
  else if (reps !== null) parts.push(`${reps} reps`)
  if (targets.weightKg !== null) {
    if (kind === 'plates') parts.push(`${kg(targets.weightKg / 2)} × 2 kg`)
    else if (kind === 'bodyweight') parts.push(`+${kg(targets.weightKg)} kg`)
    else parts.push(`${kg(targets.weightKg)} kg`)
  }
  if (targets.durationS !== null) parts.push(duration(targets.durationS))
  return parts.length === 0 ? 'No target' : parts.join(' · ')
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** Today's local date, YYYY-MM-DD. */
export function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** "Saturday, 28 November". */
export function longDate(date: Date): string {
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}

/** Splits text into plain parts and https:// addresses, so the description can make links tappable. */
export function linkify(text: string): Array<{ text: string; href?: string }> {
  const parts: Array<{ text: string; href?: string }> = []
  const pattern = /https:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) })
    parts.push({ text: match[0], href: match[0] })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

/** "youtube.com" for a link without a title. */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
