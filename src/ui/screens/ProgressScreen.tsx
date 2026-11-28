import { useEffect, useState } from 'react'
import { CARDIO_MACHINES, type CardioDetails, type CardioMachine, type ExerciseKind, type PersonalRecord, type ProgressPoint } from '../../shared/types'
import { LineChart } from '../components/LineChart'
import { ErrorNote, Segmented, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { clock, daysBetween, kg, km, localToday, MACHINE_SHORT, plural, shortDate, signed } from '../lib/format'
import type { Navigate } from '../navigation'

/** How many of the latest workouts the chart shows. */
const CHART_POINTS = 12

type View = 'strength' | 'cardio' | 'body'

/** A number to follow over time: how to read it from a workout, and how to write it. */
interface Metric<P> {
  id: string
  label: string
  get: (point: P) => number | null
  show: (value: number) => string
}

const kgText = (v: number) => `${kg(v)} kg`
const STRENGTH: Record<string, Metric<ProgressPoint>> = {
  top: { id: 'top', label: 'Top weight', get: (p) => p.topWeightKg, show: kgText },
  e1rm: { id: 'e1rm', label: 'Est. 1-rep max', get: (p) => p.e1rmKg, show: kgText },
  volume: { id: 'volume', label: 'Volume', get: (p) => p.volumeKg, show: (v) => `${Math.round(v)} kg` },
  reps: { id: 'reps', label: 'Best reps', get: (p) => p.bestReps, show: (v) => plural(v, 'rep') },
  totalReps: { id: 'totalReps', label: 'Total reps', get: (p) => p.totalReps, show: (v) => plural(v, 'rep') },
  longest: { id: 'longest', label: 'Longest', get: (p) => p.longestS, show: clock },
  totalTime: { id: 'totalTime', label: 'Total time', get: (p) => p.totalS, show: clock }
}

/** The numbers each kind is followed by (W36), most telling first. */
const KIND_METRICS: Record<ExerciseKind, string[]> = {
  weight: ['top', 'e1rm', 'volume', 'reps'],
  plates: ['top', 'e1rm', 'volume', 'reps'],
  bodyweight: ['reps', 'totalReps', 'top'],
  timed: ['longest', 'totalTime', 'top'],
  cardio: []
}

const CARDIO: Record<string, Metric<CardioDetails>> = {
  distance: { id: 'distance', label: 'Distance', get: (d) => d.distanceM, show: km },
  time: { id: 'time', label: 'Time', get: (d) => d.durationS, show: clock },
  speed: { id: 'speed', label: 'Avg speed', get: (d) => d.avgSpeedKmh, show: (v) => `${kg(v)} km/h` },
  incline: { id: 'incline', label: 'Incline', get: (d) => d.inclinePct, show: (v) => `${kg(v)}%` },
  level: { id: 'level', label: 'Level', get: (d) => d.level, show: (v) => `level ${v}` },
  floors: { id: 'floors', label: 'Floors', get: (d) => d.floors, show: (v) => plural(v, 'floor') },
  steps: { id: 'steps', label: 'Steps', get: (d) => d.steps, show: (v) => plural(v, 'step') }
}

const MACHINE_METRICS: Record<CardioMachine, string[]> = {
  treadmill: ['distance', 'time', 'speed', 'incline'],
  bike: ['distance', 'time', 'speed', 'level'],
  elliptical: ['distance', 'time', 'speed', 'level'],
  stairs: ['floors', 'time', 'level', 'steps']
}

/** "+5 kg in 7 weeks" from the first to the last value on the chart. */
function changeText(first: { date: string; value: number }, last: { date: string; value: number }, show: (v: number) => string): string {
  const weeks = Math.round(daysBetween(first.date, last.date) / 7)
  return `${signed(last.value - first.value, show)} ${weeks >= 1 ? `in ${plural(weeks, 'week')}` : `since ${shortDate(first.date)}`}`
}

/**
 * The Progress tab (phase 6, the round 2 design, W36): Strength — an exercise, a number to follow and its chart over
 * the latest workouts, recent records, plan vs actual; Cardio — the same for a machine; Body comes with phase 7.
 */
export function ProgressScreen({ version, navigate }: { version: number; navigate: Navigate }) {
  const [view, setView] = useState<View>('strength')
  return (
    <div className="screen">
      <h1>Progress</h1>
      <Segmented
        label="Progress of"
        options={[
          { value: 'strength', label: 'Strength' },
          { value: 'cardio', label: 'Cardio' },
          { value: 'body', label: 'Body' }
        ]}
        value={view}
        onChange={(next) => next && setView(next)}
      />
      {view === 'strength' && <StrengthView version={version} navigate={navigate} />}
      {view === 'cardio' && <CardioView version={version} navigate={navigate} />}
      {view === 'body' && (
        <section className="card empty">
          <h2>Body comes next</h2>
          <p className="muted">Body weight and measurements, with their charts, arrive in phase 7.</p>
        </section>
      )}
    </div>
  )
}

function StrengthView({ version, navigate }: { version: number; navigate: Navigate }) {
  const today = localToday()
  const { data: exercises, error } = useLoad(() => api('progress.exercises'), [version], 'progress.exercises')
  const { data: records } = useLoad(() => api('progress.records', 5), [version], 'progress.records')
  const { data: adherence } = useLoad(() => api('progress.adherence', today), [today, version], 'progress.adherence')
  const [exerciseId, setExerciseId] = useState<string | null>(null)
  const chosen = exerciseId ?? exercises?.[0]?.exercise.id ?? null
  const { data: progress } = useLoad(() => (chosen ? api('progress.exercise', chosen) : Promise.resolve(null)), [chosen, version])

  if (error) return <ErrorNote error={error} />
  if (exercises === undefined) return null
  if (exercises.length === 0) {
    return (
      <section className="card empty">
        <h2>Nothing to show yet</h2>
        <p className="muted">Finish a workout with counted sets and each exercise's top weight, estimated 1-rep max, volume and best reps appear here.</p>
      </section>
    )
  }

  const kind = progress?.exercise.kind ?? 'weight'
  const metrics = KIND_METRICS[kind].map((id) => STRENGTH[id]!).filter((m) => progress?.points.some((p) => m.get(p) !== null))
  return (
    <>
      <label className="field">
        <span className="label">Exercise</span>
        <select value={chosen ?? ''} onChange={(event) => setExerciseId(event.target.value)}>
          {exercises.map((e) => (
            <option key={e.exercise.id} value={e.exercise.id}>
              {e.exercise.name}
            </option>
          ))}
        </select>
      </label>
      {progress && progress.exercise.id === chosen && (
        <MetricChart
          key={chosen}
          points={progress.points}
          metrics={metrics.map((m) => (kind === 'bodyweight' && m.id === 'top' ? { ...m, label: 'Added weight' } : m))}
          detail={(p) => plural(p.sets, 'counted set')}
          onOpen={(p) => navigate({ type: 'workout', id: p.workoutId })}
        />
      )}

      {records && records.length > 0 && (
        <section className="list-group">
          <h2 className="label">Recent records</h2>
          <div className="card list">
            {records.map((r) => (
              <button key={`${r.exercise.id}:${r.workoutId}:${r.type}`} type="button" className="list-row record" onClick={() => setExerciseId(r.exercise.id)}>
                <span className="list-name">{r.exercise.name}</span>
                <span className="record-value">
                  <b>{recordValue(r)}</b>
                  <span className="muted small">{recordContext(r)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {adherence && (
        <section className="card adherence">
          <span className="label">Plan vs actual · last 4 weeks</span>
          {adherence.workouts === 0 ? (
            <p className="muted">No workouts from the plan in the last 4 weeks.</p>
          ) : (
            <>
              <p>
                <b>
                  {adherence.doneSets} of {plural(adherence.plannedSets, 'planned set')}
                </b>{' '}
                <span className="muted">in {plural(adherence.workouts, 'workout')}</span>
              </p>
              {adherence.plannedSets > 0 && (
                <div className="meter" role="img" aria-label={`${Math.round((adherence.doneSets / adherence.plannedSets) * 100)}% of planned sets done`}>
                  <span style={{ width: `${Math.min(100, (adherence.doneSets / adherence.plannedSets) * 100)}%` }} />
                </div>
              )}
              <p className="muted small">
                {[adherence.skipped > 0 && `${plural(adherence.skipped, 'exercise')} skipped`, adherence.added > 0 && `${adherence.added} added`].filter(Boolean).join(' · ') ||
                  'Nothing skipped or added'}
                . Sets beyond the plan don't count; warm-ups do.
              </p>
            </>
          )}
        </section>
      )}
    </>
  )
}

const recordValue = (r: PersonalRecord): string => (r.type === 'weight' && r.weightKg !== null ? `${kg(r.weightKg)} kg` : plural(r.reps ?? 0, 'rep'))
const recordContext = (r: PersonalRecord): string =>
  `${r.type === 'weight' ? 'top weight' : r.weightKg !== null ? `at ${kg(r.weightKg)} kg` : 'best reps'} · ${shortDate(r.date)}`

function CardioView({ version, navigate }: { version: number; navigate: Navigate }) {
  const [machine, setMachine] = useState<CardioMachine>('treadmill')
  const { data: points, error } = useLoad(() => api('progress.cardio', machine).then((list) => ({ machine, list })), [machine, version])
  const list = points?.machine === machine ? points.list : undefined
  const metrics = MACHINE_METRICS[machine].map((id) => CARDIO[id]!).filter((m) => list?.some((p) => m.get(p.details) !== null))
  return (
    <>
      <Segmented label="Machine" options={CARDIO_MACHINES.map((m) => ({ value: m, label: MACHINE_SHORT[m] }))} value={machine} onChange={(next) => next && setMachine(next)} />
      <ErrorNote error={error} />
      {list && list.length === 0 && (
        <section className="card empty">
          <p className="muted">No {MACHINE_SHORT[machine].toLowerCase()} sessions yet. Log one from Today → Cardio, or in a workout.</p>
        </section>
      )}
      {list && list.length > 0 && (
        <MetricChart
          key={machine}
          points={list.map((p) => ({ ...p.details, workoutId: p.workoutId, date: p.date }))}
          metrics={metrics.map((m) => ({ ...m, get: (p: CardioDetails) => m.get(p) }))}
          detail={() => MACHINE_SHORT[machine]}
          unit="session"
          onOpen={(p) => navigate({ type: 'workout', id: p.workoutId })}
        />
      )}
    </>
  )
}

/**
 * The focus block: chips for the numbers, the latest one (or the touched workout) in large type with its change,
 * the chart, its dates and range, and every workout as a list for reading without the chart.
 */
function MetricChart<P extends { workoutId: string; date: string }>({
  points,
  metrics,
  detail,
  onOpen,
  unit = 'workout'
}: {
  points: P[]
  metrics: Array<Metric<P>>
  detail: (point: P) => string
  onOpen: (point: P) => void
  /** What one point is called: a workout, or a cardio session. */
  unit?: string
}) {
  const [metricId, setMetricId] = useState(metrics[0]?.id ?? '')
  const [picked, setPicked] = useState<number | null>(null)
  const metric = metrics.find((m) => m.id === metricId) ?? metrics[0]
  useEffect(() => setPicked(null), [metricId])
  if (!metric) return null

  const series = points.flatMap((p) => {
    const value = metric.get(p)
    return value === null ? [] : [{ point: p, value }]
  })
  const shown = series.slice(-CHART_POINTS)
  const first = shown[0]
  const last = shown[shown.length - 1]
  if (!first || !last) return null
  const current = picked === null ? last : (shown[picked] ?? last)
  const values = shown.map((s) => s.value)

  return (
    <section className="card focus metric-card">
      {metrics.length > 1 && (
        <Segmented label="Number to follow" options={metrics.map((m) => ({ value: m.id, label: m.label }))} value={metric.id} onChange={(next) => next && setMetricId(next)} wrap />
      )}
      <div className="hero">
        <span className="label">
          {metric.label} · {shortDate(current.point.date)}
        </span>
        <b className="hero-value">{metric.show(current.value)}</b>
        <span className="muted small">
          {picked !== null ? detail(current.point) : shown.length > 1 ? changeText({ date: first.point.date, value: first.value }, { date: last.point.date, value: last.value }, metric.show) : 'The first workout — the chart grows with the next ones'}
        </span>
      </div>
      <LineChart
        values={values}
        picked={picked}
        onPick={setPicked}
        label={`${metric.label} over the last ${plural(shown.length, unit)}, from ${metric.show(first.value)} to ${metric.show(last.value)}`}
      />
      <div className="chart-axis">
        <span>{shortDate(first.point.date)}</span>
        <span>
          {metric.show(Math.min(...values))} – {metric.show(Math.max(...values))}
        </span>
        <span>{shortDate(last.point.date)}</span>
      </div>
      <details className="chart-table">
        <summary>All {plural(series.length, unit)}</summary>
        {[...series].reverse().map((s) => (
          <button key={s.point.workoutId} type="button" className="list-row" onClick={() => onOpen(s.point)}>
            <span className="muted">{shortDate(s.point.date)}</span>
            <b>{metric.show(s.value)}</b>
          </button>
        ))}
      </details>
    </section>
  )
}
