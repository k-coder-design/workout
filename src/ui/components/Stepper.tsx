import { kg, num } from '../lib/format'

/** − [value] +: the value can also be typed. + on an empty value starts from `start`; − below the step empties it. */
export function Stepper({
  label,
  value,
  onChange,
  step,
  start,
  max,
  decimal = false,
  hint,
  placeholder = '—'
}: {
  label: string
  value: string
  onChange: (value: string) => void
  step: number
  start: number
  max: number
  decimal?: boolean
  hint?: string
  placeholder?: string
}) {
  const bump = (direction: 1 | -1) => {
    const current = num(value)
    if (current === null || Number.isNaN(current)) {
      if (direction === 1) onChange(kg(start))
      return
    }
    const next = Math.round((current + direction * step) * 100) / 100
    onChange(next < step / 2 || next <= 0 ? '' : kg(Math.min(max, next)))
  }
  return (
    <div className="stepper">
      <span className="label">{label}</span>
      <div className="stepper-row">
        <button type="button" aria-label={`Less: ${label}`} onClick={() => bump(-1)}>
          −
        </button>
        <input aria-label={label} inputMode={decimal ? 'decimal' : 'numeric'} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
        <button type="button" aria-label={`More: ${label}`} onClick={() => bump(1)}>
          +
        </button>
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}
