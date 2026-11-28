import type { CardioDetails, CardioInput, CardioMachine, LastCardio } from '../../shared/types'
import { Stepper } from '../components/Stepper'
import { clock, kg, num, pace } from '../lib/format'

/** The cardio numbers as typed. Time is in minutes ("25.5" = 25:30), distance in km. */
export interface CardioDraft {
  minutes: string
  km: string
  incline: string
  level: string
  floors: string
  steps: string
  hr: string
  kcal: string
}

const text = (value: number | null, scale = 1): string => (value === null ? '' : kg(value / scale))

/**
 * Saved numbers, or a new entry: like sets (W8), time, incline and level start from last time; distance, floors,
 * steps, heart rate and calories are typed each time (last time shows as the hint).
 */
export function cardioDraft(saved: CardioDetails | null, last: LastCardio | null): CardioDraft {
  if (saved) {
    return {
      minutes: text(saved.durationS, 60),
      km: text(saved.distanceM, 1000),
      incline: text(saved.inclinePct),
      level: text(saved.level),
      floors: text(saved.floors),
      steps: text(saved.steps),
      hr: text(saved.avgHeartRate),
      kcal: text(saved.calories)
    }
  }
  const l = last?.details
  return { minutes: text(l?.durationS ?? null, 60), km: '', incline: text(l?.inclinePct ?? null), level: text(l?.level ?? null), floors: '', steps: '', hr: '', kcal: '' }
}

/** Text → numbers for the core, which checks them (anything unreadable is sent as is, to be refused). */
export function cardioInput(d: CardioDraft): CardioInput {
  const scaled = (value: string, scale: number): number | null => {
    const n = num(value)
    return n === null || Number.isNaN(n) ? n : Math.round(n * scale)
  }
  return {
    durationS: scaled(d.minutes, 60),
    distanceM: scaled(d.km, 1000),
    inclinePct: num(d.incline),
    level: num(d.level),
    floors: num(d.floors),
    steps: num(d.steps),
    avgHeartRate: num(d.hr),
    calories: num(d.kcal)
  }
}

/** What the form works out as you type: speed (and pace on a treadmill), or floors per minute. */
function computed(machine: CardioMachine, d: CardioDraft): { label: string; value: string } | null {
  const minutes = num(d.minutes)
  if (minutes === null || Number.isNaN(minutes) || minutes <= 0) return null
  if (machine === 'stairs') {
    const floors = num(d.floors)
    return floors === null || Number.isNaN(floors) ? null : { label: 'Floors per minute', value: kg(Math.round((floors / minutes) * 10) / 10) }
  }
  const distance = num(d.km)
  if (distance === null || Number.isNaN(distance) || distance <= 0) return null
  const kmh = distance / (minutes / 60)
  const speed = `${kg(Math.round(kmh * 10) / 10)} km/h`
  return { label: 'Average speed', value: machine === 'treadmill' ? `${speed} · pace ${pace(kmh)}` : speed }
}

/** The steppers of one machine (W13), then heart rate and calories, which every machine can show. */
export function CardioFields({ machine, draft, last, onChange }: { machine: CardioMachine; draft: CardioDraft; last: LastCardio | null; onChange: (draft: CardioDraft) => void }) {
  const set = (patch: Partial<CardioDraft>) => onChange({ ...draft, ...patch })
  const l = last?.details
  const hint = (value: number | null, show: (v: number) => string): string => (value === null ? '—' : show(value))
  const minutes = num(draft.minutes)
  const result = computed(machine, draft)
  return (
    <>
      <div className="steppers">
        <Stepper
          label="Time, min"
          value={draft.minutes}
          onChange={(minutes) => set({ minutes })}
          step={1}
          start={20}
          max={600}
          decimal
          placeholder={hint(l?.durationS ?? null, (s) => kg(s / 60))}
          hint={minutes !== null && !Number.isNaN(minutes) && minutes > 0 && !Number.isInteger(minutes) ? `= ${clock(minutes * 60)}` : undefined}
        />
        {machine !== 'stairs' && (
          <Stepper label="Distance, km" value={draft.km} onChange={(km) => set({ km })} step={0.1} start={2} max={300} decimal placeholder={hint(l?.distanceM ?? null, (m) => kg(m / 1000))} />
        )}
        {machine === 'treadmill' && <Stepper label="Incline, %" value={draft.incline} onChange={(incline) => set({ incline })} step={0.5} start={1} max={40} decimal />}
        {machine === 'stairs' && (
          <>
            <Stepper label="Floors" value={draft.floors} onChange={(floors) => set({ floors })} step={5} start={20} max={5000} placeholder={hint(l?.floors ?? null, String)} />
            <Stepper label="Steps" value={draft.steps} onChange={(steps) => set({ steps })} step={50} start={500} max={100000} placeholder={hint(l?.steps ?? null, String)} />
          </>
        )}
        {machine !== 'treadmill' && <Stepper label="Level" value={draft.level} onChange={(level) => set({ level })} step={1} start={5} max={50} />}
      </div>
      {result && (
        <div className="computed">
          <span className="label">{result.label}</span>
          <b>{result.value}</b>
        </div>
      )}
      <span className="label">Optional</span>
      <div className="steppers">
        <Stepper label="Heart rate" value={draft.hr} onChange={(hr) => set({ hr })} step={5} start={130} max={250} placeholder="bpm" />
        <Stepper label="Calories" value={draft.kcal} onChange={(kcal) => set({ kcal })} step={10} start={200} max={5000} placeholder="kcal" />
      </div>
    </>
  )
}
