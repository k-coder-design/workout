import { useCallback, useEffect, useState } from 'react'
import { rememberTab, tabAfterUpdate } from '../offline'
import { Icon, type IconName } from './components/Icon'
import { errorText } from './components/controls'
import { api, ApiError } from './lib/client'
import type { Overlay, PlanSection, Tab } from './navigation'
import { DaySheet } from './screens/DaySheet'
import { ExerciseForm } from './screens/ExerciseForm'
import { ExercisePage } from './screens/ExercisePage'
import { ItemSheet } from './screens/ItemSheet'
import { MoreScreen } from './screens/MoreScreen'
import { PickExercise } from './screens/PickExercise'
import { PlanScreen } from './screens/PlanScreen'
import { PlanSheet } from './screens/PlanSheet'
import { SoonScreen } from './screens/SoonScreen'
import { TodayScreen } from './screens/TodayScreen'

const TABS: ReadonlyArray<{ tab: Tab; label: string; icon: IconName }> = [
  { tab: 'today', label: 'Today', icon: 'today' },
  { tab: 'plan', label: 'Plan', icon: 'plan' },
  { tab: 'calendar', label: 'Calendar', icon: 'calendar' },
  { tab: 'progress', label: 'Progress', icon: 'progress' },
  { tab: 'more', label: 'More', icon: 'more' }
]

/** The app shell: the tab bar, the screen of the chosen tab, and pages and sheets opened over it. */
export function App() {
  const [startError, setStartError] = useState<{ missing: boolean; message: string } | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    api('app.status').then(
      () => setReady(true),
      (reason: unknown) => setStartError({ missing: reason instanceof ApiError && reason.error.code === 'MISSING', message: errorText(reason) })
    )
  }, [])

  const [tab, setTab] = useState<Tab>(() => {
    const resumed = tabAfterUpdate()
    return TABS.some((t) => t.tab === resumed) ? (resumed as Tab) : 'today'
  })
  useEffect(() => rememberTab(tab), [tab])
  const [planSection, setPlanSection] = useState<PlanSection>('plan')
  const [stack, setStack] = useState<Overlay[]>([])
  // Bumped after every change, so open screens reload their data.
  const [version, setVersion] = useState(0)

  const changed = useCallback(() => setVersion((v) => v + 1), [])
  const push = useCallback((overlay: Overlay) => setStack((s) => [...s, overlay]), [])
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const openTab = useCallback((next: Tab, section?: PlanSection) => {
    setTab(next)
    if (section) setPlanSection(section)
    setStack([])
  }, [])

  if (startError) {
    return (
      <main className="fatal">
        <h1>{startError.missing ? 'Your workouts are missing' : 'Workout could not open'}</h1>
        <p>{startError.message}</p>
      </main>
    )
  }
  if (!ready) return <main className="app loading" aria-busy="true" />

  return (
    <main className="app">
      <div className="tab-content">
        {tab === 'today' && <TodayScreen version={version} openTab={openTab} />}
        {tab === 'plan' && <PlanScreen version={version} section={planSection} onSection={setPlanSection} navigate={push} onChanged={changed} />}
        {tab === 'calendar' && <SoonScreen title="Calendar" text="A month of workouts and cardio, with a streak and workouts per week, arrives once workouts can be logged." />}
        {tab === 'progress' && <SoonScreen title="Progress" text="Top weight, estimated one-rep max, volume and records for each exercise appear after your first logged workouts." />}
        {tab === 'more' && <MoreScreen version={version} openTab={openTab} />}
      </div>
      <nav className="tab-bar" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.tab} type="button" className={tab === t.tab ? 'on' : ''} aria-current={tab === t.tab ? 'page' : undefined} onClick={() => openTab(t.tab)}>
            <Icon name={t.icon} size={24} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {stack.map((overlay, i) => (
        <OverlayView key={i} overlay={overlay} version={version} push={push} pop={pop} changed={changed} />
      ))}
    </main>
  )
}

function OverlayView({ overlay, version, push, pop, changed }: { overlay: Overlay; version: number; push: (o: Overlay) => void; pop: () => void; changed: () => void }) {
  switch (overlay.type) {
    case 'exercise':
      return <ExercisePage id={overlay.id} back={overlay.back} version={version} navigate={push} onBack={pop} onChanged={changed} />
    case 'exerciseForm':
      return (
        <ExerciseForm
          id={overlay.id}
          initialName={overlay.name}
          onClose={pop}
          onSaved={(exercise) => {
            changed()
            pop()
            overlay.onSaved?.(exercise)
          }}
        />
      )
    case 'pickExercise':
      return <PickExercise dayId={overlay.dayId} dayName={overlay.dayName} navigate={push} onClose={pop} onChanged={changed} />
    case 'item':
      return <ItemSheet planId={overlay.planId} itemId={overlay.itemId} navigate={push} onClose={pop} onChanged={changed} />
    case 'day':
      return <DaySheet planId={overlay.planId} dayId={overlay.dayId} onClose={pop} onChanged={changed} />
    case 'plan':
      return <PlanSheet planId={overlay.planId} onClose={pop} onChanged={changed} />
  }
}
