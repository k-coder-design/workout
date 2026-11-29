import { useRef, type PointerEvent } from 'react'

const W = 320
const H = 140
const PAD_X = 8
const PAD_TOP = 12
const PAD_BOTTOM = 12

/**
 * One series over the latest workouts (phase 6): a 2 px line with 8 px markers (stars for records, W39), evenly spaced by workout, faint
 * lines at the lowest and highest value. Touching or hovering picks the nearest workout (`onPick`), so the screen
 * can show its number; the picked one gets a guide line and a bigger marker. Colours come from the text tokens,
 * so it reads on the gradient block and in Lines alike.
 */
/** A five-pointed star centred on 0,0, about 14 px across: a record (W39). */
const STAR = 'M0 -7.2L2 -2.6L7 -2.2L3.2 1.1L4.3 6L0 3.4L-4.3 6L-3.2 1.1L-7 -2.2L-2 -2.6Z'
/** Above this many points only the touched, the latest and the starred ones get a marker. */
const ALL_MARKERS = 24

export function LineChart({
  values,
  picked,
  onPick,
  label,
  marked
}: {
  values: number[]
  picked: number | null
  onPick: (index: number | null) => void
  label: string
  /** Points drawn as stars (records). */
  marked?: boolean[]
}) {
  const svg = useRef<SVGSVGElement>(null)
  if (values.length === 0) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const x = (i: number) => (values.length === 1 ? W / 2 : PAD_X + (i * (W - 2 * PAD_X)) / (values.length - 1))
  const y = (v: number) => (span === 0 ? H / 2 : PAD_TOP + ((max - v) / span) * (H - PAD_TOP - PAD_BOTTOM))
  const shown = picked ?? values.length - 1

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const box = svg.current?.getBoundingClientRect()
    if (!box || box.width === 0) return
    const ratio = ((event.clientX - box.left) / box.width) * W
    const index = values.length === 1 ? 0 : Math.round(((ratio - PAD_X) / (W - 2 * PAD_X)) * (values.length - 1))
    onPick(Math.max(0, Math.min(values.length - 1, index)))
  }

  return (
    <svg
      ref={svg}
      className="line-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      onPointerDown={pick}
      onPointerMove={(event) => (event.pointerType === 'mouse' || event.buttons > 0 ? pick(event) : undefined)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onPick(null)}
    >
      {span > 0 && (
        <>
          <line className="grid" x1={0} x2={W} y1={y(max)} y2={y(max)} />
          <line className="grid" x1={0} x2={W} y1={y(min)} y2={y(min)} />
        </>
      )}
      {picked !== null && <line className="guide" x1={x(shown)} x2={x(shown)} y1={0} y2={H} />}
      {values.length > 1 && <polyline className="series" points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />}
      {values.map((v, i) =>
        marked?.[i] ? (
          <path key={i} className={`marker star ${i === shown ? 'on' : ''}`} d={STAR} transform={`translate(${x(i)} ${y(v)}) scale(${i === shown ? 1.25 : 1})`} />
        ) : values.length <= ALL_MARKERS || i === shown ? (
          <circle key={i} className={`marker ${i === shown ? 'on' : ''}`} cx={x(i)} cy={y(v)} r={i === shown ? 6 : 4} />
        ) : null
      )}
    </svg>
  )
}
