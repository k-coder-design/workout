import { useState } from 'react'
import type { ExerciseKind, ExerciseProgress, LeadChange, ProgressHistoryPoint, ProgressPeriod, ProgressPoint, StrengthOverviewRow } from '../../shared/types'
import { LineChart } from '../components/LineChart'
import { ErrorNote, Page, Segmented, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { bestSet, bestSetLines, changeLabel, clock, kg, localToday, PERIOD_LONG, PERIOD_SHORT, plural, shortDate, signed } from '../lib/format'
import type { Navigate } from '../navigation'

const PERIODS: ProgressPeriod[] = ['4w', '3m', 'all']

function PeriodSwitch({ value, onChange }: { value: ProgressPeriod; onChange: (period: ProgressPeriod) => void }) {
  return <Segmented label="Period" options={PERIODS.map((p) => ({ value: p, label: PERIOD_SHORT[p] }))} value={value} onChange={(next) => next && onChange(next)} />
}

/** An arrow and the change in words, coloured by direction; "first time" without one. */
function Change({ change }: { change: LeadChange | null }) {
  if (!change) return <span className="change new">first time</span>
  return <span className={`change ${change.direction}`}>{changeLabel(change)}</span>
}

function Star() {
  return (
    <svg className="star-icon" role="img" aria-label="record" width="14" height="14" viewBox="-8 -8 16 16">
      <path d="M0 -7.2L2 -2.6L7 -2.2L3.2 1.1L4.3 6L0 3.4L-4.3 6L-3.2 1.1L-7 -2.2L-2 -2.6Z" />
    </svg>
  )
}

/** A mini line of the lead number over the period. */
function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="spark" aria-hidden="true" />
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const y = (v: number) => (hi === lo ? 12 : 3 + ((hi - v) / (hi - lo)) * 18)
  const points = values.map((v, i) => `${2 + (i * 52) / (values.length - 1)},${y(v)}`).join(' ')
  return (
    <svg className="spark" aria-hidden="true" width="56" height="24" viewBox="0 0 56 24">
      <polyline points={points} />
    </svg>
  )
}

/**
 * Progress → Strength (W39, the round 6 option A): every exercise at once over a period — how many are going up, each
 * with a mini line, its latest best set and the change, ★ for records; plan vs actual in one line. Tap one for its page.
 */
export function StrengthOverviewView({ version, navigate }: { version: number; navigate: Navigate }) {
  const today = localToday()
  const [period, setPeriod] = useState<ProgressPeriod>('4w')
  const { data, error } = useLoad(() => api('progress.overview', today, period).then((o) => ({ period, o })), [today, period, version], `progress.overview:${period}`)
  const { data: adherence } = useLoad(() => api('progress.adherence', today), [today, version], 'progress.adherence')
  const overview = data?.period === period ? data.o : undefined

  if (error) return <ErrorNote error={error} />
  if (!overview) return null
  if (overview.rows.length === 0 && overview.resting.length === 0) {
    return (
      <section className="card empty">
        <h2>Nothing to show yet</h2>
        <p className="muted">Finish a workout with counted sets, and every exercise shows here with its best set and whether it's going up.</p>
      </section>
    )
  }
  const open = (id: string) => navigate({ type: 'progressExercise', id })
  const compared = overview.rows.filter((r) => r.change !== null).length
  const fresh = overview.rows.length - compared
  const sub = [
    overview.records > 0 && plural(overview.records, 'record'),
    overview.down > 0 && `${overview.down} going down`,
    fresh > 0 && `${fresh} new`
  ].filter(Boolean)

  return (
    <>
      <div className="period-row">
        <span className="label">Change over</span>
        <PeriodSwitch value={period} onChange={setPeriod} />
      </div>
      <section className="card focus overview-summary">
        <span className="label">
          {overview.period === 'all' ? 'All time' : PERIOD_LONG[overview.period].replace('the l', 'L')} · {plural(overview.workouts, 'workout')}
        </span>
        <b className="hero-value small">
          {overview.rows.length === 0 ? 'No workouts' : compared === 0 ? plural(overview.rows.length, 'exercise') : `${overview.up} of ${compared} going up`}
        </b>
        {sub.length > 0 && <span className="small strong">{sub.join(' · ')}</span>}
      </section>

      {overview.rows.length > 0 && (
        <section className="card list overview-list" aria-label="Exercises">
          {overview.rows.map((r) => (
            <OverviewRow key={r.exercise.id} row={r} onOpen={() => open(r.exercise.id)} />
          ))}
        </section>
      )}

      {overview.resting.length > 0 && (
        <details className="card resting">
          <summary>
            Not done in {PERIOD_LONG[overview.period]} · {overview.resting.length}
          </summary>
          {overview.resting.map((r) => (
            <button key={r.exercise.id} type="button" className="list-row" onClick={() => open(r.exercise.id)}>
              <span className="list-name">{r.exercise.name}</span>
              <span className="muted small">last {shortDate(r.lastDate)}</span>
            </button>
          ))}
        </details>
      )}

      {adherence && adherence.plannedSets > 0 && (
        <p className="muted small adherence-line">
          Plan vs actual, last 4 weeks · <b>{adherence.doneSets} of {plural(adherence.plannedSets, 'planned set')}</b>
          {adherence.skipped > 0 && ` · ${adherence.skipped} skipped`}
          {adherence.added > 0 && ` · ${adherence.added} added`}
        </p>
      )}
    </>
  )
}

/** The best set in two lines, weight over reps, each with its unit (W42). */
function BestSet({ point, kind }: { point: ProgressPoint; kind: ExerciseKind }) {
  const [main, sub] = bestSetLines(point, kind)
  return (
    <span className="best-set">
      <b>{main}</b>
      {sub && <span className="muted small">{sub}</span>}
    </span>
  )
}

function OverviewRow({ row, onOpen }: { row: StrengthOverviewRow; onOpen: () => void }) {
  return (
    <button type="button" className="list-row overview-row" onClick={onOpen}>
      <span className="overview-name">
        <span className="list-name">{row.exercise.name}</span>
        {row.records > 0 && <Star />}
      </span>
      <Spark values={row.spark} />
      <BestSet point={row.latest} kind={row.exercise.kind} />
      <span className="overview-change">
        <Change change={row.change} />
      </span>
    </button>
  )
}

/** What the lead number is called. */
const leadName = (kind: ExerciseKind, p: ProgressPoint): string => (kind === 'timed' ? 'Longest' : p.topWeightKg === null ? 'Best reps' : 'Best set')

/** "+12.5 kg in 3 months" — the period's change in words. */
function periodChange(progress: ExerciseProgress): string | null {
  if (!progress.change || !progress.baseline) return null
  const text = changeLabel(progress.change).slice(2)
  if (progress.period === 'all') return `${text} since ${shortDate(progress.baseline.date)}`
  return `${text} in ${PERIOD_LONG[progress.period].replace('the last ', '')}`
}

/**
 * One exercise's page (W39, the round 6 options D and E): the best set in large type with its change since last time and
 * over the period; a Chart | Table switch — the line with ★ on records and the other numbers, or every workout as a
 * row with its change from the one before.
 */
export function StrengthExercisePage({ id, version, navigate, onBack }: { id: string; version: number; navigate: Navigate; onBack: () => void }) {
  const today = localToday()
  const [period, setPeriod] = useState<ProgressPeriod>('3m')
  const [mode, setMode] = useState<'chart' | 'table'>('chart')
  const [picked, setPicked] = useState<number | null>(null)
  const { data, error } = useLoad(() => api('progress.exercise', id, today, period), [id, today, period, version])
  const progress = data?.period === period && data.exercise.id === id ? data : undefined
  const choosePeriod = (next: ProgressPeriod) => {
    setPicked(null)
    setPeriod(next)
  }

  return (
    <Page back="Progress" onBack={onBack}>
      <h1>{progress?.exercise.name ?? data?.exercise.name ?? ' '}</h1>
      <div className="progress-controls">
        <Segmented
          label="Show as"
          options={[
            { value: 'chart', label: 'Chart' },
            { value: 'table', label: 'Table' }
          ]}
          value={mode}
          onChange={(next) => next && setMode(next)}
        />
        <PeriodSwitch value={period} onChange={choosePeriod} />
      </div>
      <ErrorNote error={error} />
      {progress && progress.points.length === 0 && (
        <section className="card empty">
          <p className="muted">
            Not done in {PERIOD_LONG[period]}
            {progress.baseline ? ` — last time ${shortDate(progress.baseline.date)}` : ''}.
          </p>
          <button type="button" className="button wide" onClick={() => choosePeriod('all')}>
            Show all time
          </button>
        </section>
      )}
      {progress && progress.points.length > 0 && (mode === 'chart' ? <ChartMode progress={progress} picked={picked} onPick={setPicked} /> : <TableMode progress={progress} navigate={navigate} />)}
    </Page>
  )
}

function Hero({ progress, point, picked }: { progress: ExerciseProgress; point: ProgressHistoryPoint; picked: boolean }) {
  const kind = progress.exercise.kind
  const parts = [point.change ? `${changeLabel(point.change)} ${picked ? 'on the workout before' : 'since last time'}` : picked ? 'The first workout here' : null, picked ? null : periodChange(progress)].filter(Boolean)
  return (
    <div className="hero">
      <span className="label">
        {leadName(kind, point)} · {shortDate(point.date)}
      </span>
      <b className="hero-value">
        {bestSet(point, kind)}
        {point.record && <Star />}
      </b>
      <span className="small strong">{parts.join(' · ') || 'The first workout — the chart grows with the next ones'}</span>
    </div>
  )
}

/** The other numbers for the kind, latest against the period's start. */
function moreNumbers(progress: ExerciseProgress, latest: ProgressPoint): Array<{ label: string; value: string; change: string | null }> {
  const base = progress.baseline
  const row = (label: string, get: (p: ProgressPoint) => number | null, show: (v: number) => string) => {
    const value = get(latest)
    if (value === null) return []
    const before = base ? get(base) : null
    return [{ label, value: show(value), change: before === null || before === value ? null : signed(value - before, show) }]
  }
  const kgText = (v: number) => `${kg(v)} kg`
  switch (progress.exercise.kind) {
    case 'timed':
      return row('Total time', (p) => p.totalS, clock)
    case 'bodyweight':
      return [...row('Total reps', (p) => p.totalReps, String), ...row('Added weight', (p) => p.topWeightKg, kgText)]
    default:
      return [...row('Est. 1-rep max', (p) => p.e1rmKg, kgText), ...row('Volume', (p) => p.volumeKg, (v) => `${Math.round(v)} kg`), ...row('Total reps', (p) => p.totalReps, String)]
  }
}

function ChartMode({ progress, picked, onPick }: { progress: ExerciseProgress; picked: number | null; onPick: (index: number | null) => void }) {
  const lead = progress.lead
  const series = progress.points.flatMap((p) => {
    const value = lead === 'time' ? p.longestS : (p.topWeightKg ?? p.bestReps)
    return value === null ? [] : [{ p, value }]
  })
  const latest = progress.points[progress.points.length - 1]!
  const current = picked !== null ? (series[picked]?.p ?? latest) : latest
  const show = (v: number) => (lead === 'time' ? clock(v) : latest.topWeightKg === null ? plural(v, 'rep') : `${kg(v)} kg`)
  const values = series.map((s) => s.value)
  const more = moreNumbers(progress, latest)
  return (
    <>
      <section className="card focus metric-card">
        <Hero progress={progress} point={current} picked={picked !== null} />
        {series.length > 1 && (
          <>
            <LineChart
              values={values}
              marked={series.map((s) => s.p.record)}
              picked={picked}
              onPick={onPick}
              label={`${leadName(progress.exercise.kind, latest)} over ${plural(series.length, 'workout')}, from ${show(values[0]!)} to ${show(values[values.length - 1]!)}; stars mark records`}
            />
            <div className="chart-axis">
              <span>{shortDate(series[0]!.p.date)}</span>
              <span>
                {show(Math.min(...values))} – {show(Math.max(...values))}
              </span>
              <span>{shortDate(series[series.length - 1]!.p.date)}</span>
            </div>
          </>
        )}
      </section>
      {more.length > 0 && (
        <section className="card list more-numbers">
          <span className="label">More numbers · {PERIOD_SHORT[progress.period] === 'All' ? 'all time' : PERIOD_LONG[progress.period].replace('the ', '')}</span>
          {more.map((m) => (
            <div key={m.label} className="list-row static">
              <span>{m.label}</span>
              <span className="more-value">
                <b>{m.value}</b>
                {m.change && <span className="muted small">{m.change}</span>}
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  )
}

function TableMode({ progress, navigate }: { progress: ExerciseProgress; navigate: Navigate }) {
  const latest = progress.points[progress.points.length - 1]!
  const records = progress.points.filter((p) => p.record).length
  return (
    <>
      <section className="card focus">
        <Hero progress={progress} point={latest} picked={false} />
        {records > 0 && <span className="small strong">{plural(records, 'record')} {progress.period === 'all' ? 'so far' : `in ${PERIOD_LONG[progress.period]}`}</span>}
      </section>
      <section className="card history-table" aria-label="Every workout">
        <div className="history-row head" aria-hidden="true">
          <span>Date</span>
          <span>{leadName(progress.exercise.kind, latest)}</span>
          <span>Sets</span>
          <span>vs last</span>
        </div>
        {[...progress.points].reverse().map((p) => (
          <button key={p.workoutId} type="button" className="history-row" onClick={() => navigate({ type: 'workout', id: p.workoutId })}>
            <span className="muted">{shortDate(p.date)}</span>
            <span className="history-best">
              <BestSet point={p} kind={progress.exercise.kind} />
              {p.record && <Star />}
            </span>
            <span>{p.sets}</span>
            <Change change={p.change} />
          </button>
        ))}
      </section>
      <p className="muted small">Tap a row to open that workout. ★ — a personal record that day.</p>
    </>
  )
}

