import { useEffect, useState, type ReactNode } from 'react'
import { daysBetween, plural, shortDate, signed } from '../lib/format'
import { LineChart } from './LineChart'
import { Segmented } from './controls'

/** How many of the latest points the chart shows. */
const CHART_POINTS = 12

/** A number to follow over time: how to read it from a point, and how to write it. */
export interface Metric<P> {
  id: string
  label: string
  get: (point: P) => number | null
  show: (value: number) => string
}

/** "+5 kg in 7 weeks" from the first to the last value. */
export function changeText(first: { date: string; value: number }, last: { date: string; value: number }, show: (v: number) => string): string {
  const weeks = Math.round(daysBetween(first.date, last.date) / 7)
  return `${signed(last.value - first.value, show)} ${weeks >= 1 ? `in ${plural(weeks, 'week')}` : `since ${shortDate(first.date)}`}`
}

/**
 * The focus block of Progress and Body (W36, W38): chips for the numbers, the latest one (or the touched point) in
 * large type with its change, the chart of the last 12 points, its dates and range, and every point as a list for
 * reading without the chart.
 */
export function MetricChart<P extends { date: string }>({
  points,
  metrics,
  keyOf,
  detail,
  onOpen,
  unit = ['workout', 'workouts'],
  footer
}: {
  points: P[]
  metrics: Array<Metric<P>>
  keyOf: (point: P) => string
  detail: (point: P) => string
  onOpen: (point: P) => void
  /** What one point is called, and many: workouts, cardio sessions, entries. */
  unit?: [string, string]
  footer?: ReactNode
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
  const count = (n: number) => plural(n, unit[0], unit[1])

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
          {picked !== null
            ? detail(current.point)
            : shown.length > 1
              ? changeText({ date: first.point.date, value: first.value }, { date: last.point.date, value: last.value }, metric.show)
              : `The first ${unit[0]} — the chart grows with the next ones`}
        </span>
      </div>
      <LineChart
        values={values}
        picked={picked}
        onPick={setPicked}
        label={`${metric.label} over the last ${count(shown.length)}, from ${metric.show(first.value)} to ${metric.show(last.value)}`}
      />
      <div className="chart-axis">
        <span>{shortDate(first.point.date)}</span>
        <span>
          {metric.show(Math.min(...values))} – {metric.show(Math.max(...values))}
        </span>
        <span>{shortDate(last.point.date)}</span>
      </div>
      <details className="chart-table">
        <summary>All {count(series.length)}</summary>
        {[...series].reverse().map((s) => (
          <button key={keyOf(s.point)} type="button" className="list-row" onClick={() => onOpen(s.point)}>
            <span className="muted">{shortDate(s.point.date)}</span>
            <b>{metric.show(s.value)}</b>
          </button>
        ))}
      </details>
      {footer}
    </section>
  )
}
