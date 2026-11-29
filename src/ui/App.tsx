import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { rememberTab, tabAfterUpdate } from '../offline'
import { Icon, type IconName } from './components/Icon'
import { errorText, Page } from './components/controls'
import { api, ApiError } from './lib/client'
import type { Overlay, Tab } from './navigation'
import { BodyDaySheet, BodyTypeSheet } from './screens/BodySheets'
import { BodyView } from './screens/BodyView'
import { CalendarScreen } from './screens/CalendarScreen'
import { CardioPage } from './screens/CardioPage'
import { DaySheet } from './screens/DaySheet'
import { ExerciseForm } from './screens/ExerciseForm'
import { ExercisePage } from './screens/ExercisePage'
import { ItemSheet } from './screens/ItemSheet'
import { LogDaySheet } from './screens/LogDaySheet'
import { LibraryPage } from './screens/LibraryPage'
import { MoreScreen } from './screens/MoreScreen'
import { PlanScreen } from './screens/PlanScreen'
import { PlanSheet } from './screens/PlanSheet'
import { ProgressScreen } from './screens/ProgressScreen'
import { StrengthExercisePage } from './screens/StrengthViews'
import { TodayScreen } from './screens/TodayScreen'
import { WorkoutPage } from './screens/WorkoutPage'
import { PickNameSheet, SetSheet, WorkoutDetailsSheet, WorkoutExercisesSheet, WorkoutTextSheet } from './screens/WorkoutSheets'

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
  const [stack, setStack] = useState<Overlay[]>([])
  // Bumped after every change, so open screens reload their data.
  const [version, setVersion] = useState(0)

  // The tab behind a page or sheet must not scroll: a swipe on a short page would move the hidden tab instead.
  const covered = stack.length > 0
  useEffect(() => {
    document.documentElement.classList.toggle('covered', covered)
  }, [covered])

  // Each tab keeps its own scroll position; a tab opened for the first time starts at the top.
  const scrolls = useRef<Partial<Record<Tab, number>>>({})
  const shownTab = useRef(tab)
  useLayoutEffect(() => {
    if (shownTab.current === tab) return
    shownTab.current = tab
    window.scrollTo(0, scrolls.current[tab] ?? 0)
  }, [tab])

  const changed = useCallback(() => setVersion((v) => v + 1), [])
  const push = useCallback((overlay: Overlay) => setStack((s) => [...s, overlay]), [])
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const openTab = useCallback((next: Tab) => {
    scrolls.current[shownTab.current] = window.scrollY
    setTab(next)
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
        {tab === 'today' && <TodayScreen version={version} openTab={openTab} navigate={push} onChanged={changed} />}
        {tab === 'plan' && <PlanScreen version={version} navigate={push} onChanged={changed} />}
        {tab === 'calendar' && <CalendarScreen version={version} navigate={push} />}
        {tab === 'progress' && <ProgressScreen version={version} navigate={push} />}
        {tab === 'more' && <MoreScreen version={version} navigate={push} onChanged={changed} />}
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
    case 'library':
      return <LibraryPage back={overlay.back} version={version} navigate={push} onBack={pop} />
    case 'item':
      return <ItemSheet planId={overlay.planId} itemId={overlay.itemId} navigate={push} onClose={pop} onChanged={changed} />
    case 'day':
      return <DaySheet planId={overlay.planId} dayId={overlay.dayId} onClose={pop} onChanged={changed} />
    case 'plan':
      return <PlanSheet planId={overlay.planId} onClose={pop} onChanged={changed} />
    case 'workout':
      return <WorkoutPage id={overlay.id} version={version} navigate={push} onBack={pop} onChanged={changed} />
    case 'set':
      return <SetSheet workoutId={overlay.workoutId} setId={overlay.setId} onClose={pop} onChanged={changed} />
    case 'workoutText':
      return <WorkoutTextSheet mode={overlay.mode} workoutId={overlay.workoutId} workoutExerciseId={overlay.workoutExerciseId} onClose={pop} onChanged={changed} />
    case 'pickName':
      return <PickNameSheet mode={overlay.mode} workoutId={overlay.workoutId} workoutExerciseId={overlay.workoutExerciseId} onDone={overlay.onDone} onClose={pop} />
    case 'workoutDetails':
      return <WorkoutDetailsSheet id={overlay.id} onClose={pop} onClosed={overlay.onClosed} onChanged={changed} />
    case 'workoutExercises':
      return <WorkoutExercisesSheet id={overlay.id} current={overlay.current} onPick={overlay.onPick} onClose={pop} />
    case 'logDay':
      return <LogDaySheet date={overlay.date} navigate={push} onClose={pop} onChanged={changed} />
    case 'progressExercise':
      return <StrengthExercisePage id={overlay.id} version={version} navigate={push} onBack={pop} />
    case 'body':
      return (
        <Page back="More" onBack={pop}>
          <h1>Body</h1>
          <BodyView version={version} navigate={push} />
        </Page>
      )
    case 'bodyDay':
      return <BodyDaySheet date={overlay.date} onClose={pop} onChanged={changed} />
    case 'bodyType':
      return <BodyTypeSheet id={overlay.id} onClose={pop} onChanged={changed} />
    case 'cardio':
      return (
        <CardioPage
          date={overlay.date}
          onBack={pop}
          onSaved={() => {
            changed()
            pop()
          }}
        />
      )
  }
}
