import type { CardioDetails, CardioMachine, ExerciseKind, ExerciseSummary, LeadChange, MuscleGroup, ProgressPeriod, ProgressPoint, Targets, WorkoutSummary } from '../../shared/types'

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

/** Short names for the machine choice on the Cardio page (round 2 design). */
export const MACHINE_SHORT: Record<CardioMachine, string> = {
  treadmill: 'Treadmill',
  bike: 'Bike',
  elliptical: 'Elliptical',
  stairs: 'Stairs'
}

/** 3200 m → "3.2 km", 10000 → "10 km". */
export const km = (meters: number): string => `${kg(meters / 1000)} km`

/** A cardio session in one line: "25:00 · 3.2 km · 4%", "30:00 · 10 km · level 6", "15:00 · 60 floors · level 7". */
export function cardioLine(d: CardioDetails): string {
  const parts: string[] = []
  if (d.durationS !== null) parts.push(clock(d.durationS))
  if (d.distanceM !== null) parts.push(km(d.distanceM))
  if (d.floors !== null) parts.push(plural(d.floors, 'floor'))
  if (d.steps !== null) parts.push(plural(d.steps, 'step'))
  if (d.inclinePct !== null) parts.push(`${kg(d.inclinePct)}%`)
  if (d.level !== null) parts.push(`level ${d.level}`)
  return parts.join(' · ')
}

/** 7.68 km/h → "7:49 /km" — how a treadmill pace is usually read. */
export function pace(kmh: number): string {
  return `${clock(3600 / kmh)} /km`
}

export function kindLabel(exercise: Pick<ExerciseSummary, 'kind' | 'cardioMachine'>): string {
  return exercise.kind === 'cardio' && exercise.cardioMachine ? MACHINE_LABELS[exercise.cardioMachine] : KIND_LABELS[exercise.kind]
}

/** 12.5 → "12.5", 20 → "20" (a dot, as the phone's number pad types it). */
export const kg = (value: number): string => String(Math.round(value * 100) / 100)

/** Text from a number field → number or null; "12,5" is read as 12.5. Anything else goes to the core to refuse. */
export const num = (text: string): number | null => {
  const clean = text.trim().replace(',', '.')
  return clean === '' ? null : Number(clean)
}

/** A logged weight: "12.5 × 2" per side for plates (W9), "+10" added for bodyweight, "30" otherwise. */
export function setWeight(weightKg: number | null, kind: ExerciseKind): string {
  if (weightKg === null) return kind === 'bodyweight' ? 'BW' : '—'
  if (kind === 'plates') return `${kg(weightKg / 2)} × 2`
  if (kind === 'bodyweight') return `+${kg(weightKg)}`
  return kg(weightKg)
}

/** Last time's sets in one line: "30 kg · ?, 10, 7" when the weight stayed the same, else "30 × 10, 32.5 × 8". */
export function setsLine(sets: ReadonlyArray<{ weightKg: number | null; reps: number | null; counted: boolean; durationS: number | null }>, kind: ExerciseKind): string {
  const rep = (s: (typeof sets)[number]) => (s.durationS !== null ? duration(s.durationS) : !s.counted || s.reps === null ? '?' : String(s.reps))
  const weights = new Set(sets.map((s) => s.weightKg))
  if (weights.size === 1) {
    const w = sets[0]?.weightKg ?? null
    const head = w === null ? '' : `${setWeight(w, kind)} kg · `
    return head + sets.map(rep).join(', ')
  }
  return sets.map((s) => `${setWeight(s.weightKg, kind)} × ${rep(s)}`).join(', ')
}

/** "Mon 23 Nov" from YYYY-MM-DD. */
export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** 75 s → "1:15", 3725 s → "1:02:05". */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** How long ago an ISO time was: "just now", "12 min", "1 h 05 min". */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.floor((now - Date.parse(iso)) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min ago`
}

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

const epochDay = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/** YYYY-MM-DD plus some days. */
export const addDays = (date: string, days: number): string => new Date((epochDay(date) + days) * 86_400_000).toISOString().slice(0, 10)

/** The Monday of a date's week (the calendar's weeks start on Monday). 1 January 1970 was a Thursday. */
export const mondayOf = (date: string): string => addDays(date, -((epochDay(date) + 3) % 7))

/** "2026-11" → "November 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

/** "2026-11" moved by some months. */
export function addMonths(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const index = y * 12 + (m - 1) + months
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** A workout in one line for the calendar: "52 min · 5 of 6 planned · 14 sets · 1 skipped · 1 added". */
export function workoutLine(w: WorkoutSummary): string {
  const parts: string[] = []
  if (w.status === 'in_progress') parts.push('In progress')
  else if (w.startedAt && w.finishedAt) parts.push(`${Math.max(1, Math.round((Date.parse(w.finishedAt) - Date.parse(w.startedAt)) / 60000))} min`)
  if (w.kind === 'workout') {
    parts.push(w.planned !== null && w.planned > 0 ? `${w.plannedDone} of ${w.planned} planned` : plural(w.exerciseCount, 'exercise'))
    parts.push(plural(w.setCount, 'set'))
    if (w.skipped > 0) parts.push(`${w.skipped} skipped`)
    if (w.added > 0) parts.push(`${w.added} added`)
  }
  for (const c of w.cardio) parts.push(`${MACHINE_SHORT[c.machine]} ${cardioLine(c.details)}`)
  return parts.join(' · ')
}

/** Whole days from one YYYY-MM-DD to another. */
export const daysBetween = (from: string, to: string): number => epochDay(to) - epochDay(from)

/** "+5 kg", "−2.5 kg", "±0 kg" for a change shown by `show`. */
export const signed = (delta: number, show: (v: number) => string): string => (delta > 0 ? `+${show(delta)}` : delta < 0 ? `−${show(-delta)}` : `±${show(0)}`)

/** "4 wk", "3 mo", "All" (W39). */
export const PERIOD_SHORT: Record<ProgressPeriod, string> = { '4w': '4 wk', '3m': '3 mo', all: 'All' }
/** "the last 4 weeks", "the last 3 months", "all time". */
export const PERIOD_LONG: Record<ProgressPeriod, string> = { '4w': 'the last 4 weeks', '3m': 'the last 3 months', all: 'all time' }

/** The best set as it's said (W39): "52.5 kg × 9", "+10 kg × 8" (bodyweight), "8 reps", or the longest time. */
export function bestSet(p: ProgressPoint, kind: ExerciseKind): string {
  if (kind === 'timed') return p.longestS === null ? '—' : clock(p.longestS)
  if (p.topWeightKg === null) return p.bestReps === null ? '—' : plural(p.bestReps, 'rep')
  const weight = `${kind === 'bodyweight' ? '+' : ''}${kg(p.topWeightKg)} kg`
  return p.bestReps === null ? weight : `${weight} × ${p.bestReps}`
}

/**
 * The best set as two lines for lists (W42), each with its unit: ["52.5 kg", "10 reps"]; bodyweight
 * ["+10 kg", "8 reps"] or ["12 reps", null]; timed ["1:30", null].
 */
export function bestSetLines(p: ProgressPoint, kind: ExerciseKind): [string, string | null] {
  if (kind === 'timed') return [p.longestS === null ? '—' : clock(p.longestS), null]
  if (p.topWeightKg === null) return [p.bestReps === null ? '—' : plural(p.bestReps, 'rep'), null]
  return [`${kind === 'bodyweight' ? '+' : ''}${kg(p.topWeightKg)} kg`, p.bestReps === null ? null : plural(p.bestReps, 'rep')]
}

/** "↑ +2.5 kg", "↓ −1 rep", "→ same", "↑ +15 s". */
export function changeLabel(change: LeadChange): string {
  const arrow = change.direction === 'up' ? '↑' : change.direction === 'down' ? '↓' : '→'
  if (change.weightKg !== null) return `${arrow} ${signed(change.weightKg, (v) => `${kg(v)} kg`)}`
  if (change.reps !== null) return `${arrow} ${signed(change.reps, (v) => plural(v, 'rep'))}`
  if (change.seconds !== null) return `${arrow} ${signed(change.seconds, (v) => (v >= 60 ? clock(v) : `${v} s`))}`
  return `${arrow} same`
}
