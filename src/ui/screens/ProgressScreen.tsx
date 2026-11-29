import { useState } from 'react'
import { CARDIO_MACHINES, type CardioDetails, type CardioMachine } from '../../shared/types'
import { MetricChart, type Metric } from '../components/MetricChart'
import { ErrorNote, Segmented, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { BodyView } from './BodyView'
import { StrengthOverviewView } from './StrengthViews'
import { clock, kg, km, MACHINE_SHORT, plural } from '../lib/format'
import type { Navigate } from '../navigation'

type View = 'strength' | 'cardio' | 'body'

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

/**
 * The Progress tab (phase 6, the round 2 design, W36): Strength — every exercise at once, each opening its own page
 * (W39); Cardio — the same for a machine; Body — weight and measurements (W38).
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
      {view === 'strength' && <StrengthOverviewView version={version} navigate={navigate} />}
      {view === 'cardio' && <CardioView version={version} navigate={navigate} />}
      {view === 'body' && <BodyView version={version} navigate={navigate} />}
    </div>
  )
}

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
          keyOf={(p) => p.workoutId}
          detail={() => MACHINE_SHORT[machine]}
          unit={['session', 'sessions']}
          onOpen={(p) => navigate({ type: 'workout', id: p.workoutId })}
        />
      )}
    </>
  )
}
