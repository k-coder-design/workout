/** Line icons drawn for the app (24 × 24, stroke in the current text colour). */
const PATHS = {
  today: 'M4 10.5 12 4l8 6.5V20H4z M10 20v-5h4v5',
  plan: 'M9 6h11M9 12h11M9 18h11 M4 6h.01M4 12h.01M4 18h.01',
  calendar: 'M5.5 5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M3.5 10h17M8 3v4M16 3v4',
  progress: 'M4 19l5-6 4 3 7-9 M15 7h5v5',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.5 1.5 M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.5-1.5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4',
  close: 'M6 6l12 12M18 6L6 18',
  comment: 'M5 5h14v10H10l-5 4z',
  next: 'M5 12h12M13 7l5 5-5 5',
  swap: 'M4 8h13l-3-3M20 16H7l3 3',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24, strokeWidth = 1.9 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  )
}
