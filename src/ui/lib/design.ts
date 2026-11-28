/**
 * The look of the app (W27): "Frosted" — one solid gradient block per screen (W26) — or "Lines" — dark blocks with
 * a gradient stripe and gradient numbers. A preference of this phone's browser only: kept in localStorage, not in
 * the workouts database, so a backup does not carry it.
 */
export type Design = 'frosted' | 'lines'

export const DESIGNS: ReadonlyArray<{ id: Design; name: string; hint: string }> = [
  { id: 'frosted', name: 'Frosted', hint: 'One gradient block per screen' },
  { id: 'lines', name: 'Lines', hint: 'Dark blocks, gradient edges and numbers' }
]

const KEY = 'workout.design'

export function readDesign(): Design {
  try {
    return localStorage.getItem(KEY) === 'lines' ? 'lines' : 'frosted'
  } catch {
    return 'frosted'
  }
}

/** Sets `data-design` on <html>; the styles for Lines hang off it. */
export function applyDesign(design: Design): void {
  if (design === 'frosted') delete document.documentElement.dataset.design
  else document.documentElement.dataset.design = design
}

export function saveDesign(design: Design): void {
  applyDesign(design)
  try {
    localStorage.setItem(KEY, design)
  } catch {
    // Private mode: the choice lasts until the app is closed.
  }
}
