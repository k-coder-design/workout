import { Page } from '../components/controls'
import type { Navigate } from '../navigation'
import { LibraryList } from './LibraryList'

/** The exercise library as its own page (W23): the Plan tab shows only the plan. */
export function LibraryPage({ back, version, navigate, onBack }: { back: string; version: number; navigate: Navigate; onBack: () => void }) {
  return (
    <Page
      back={back}
      onBack={onBack}
      trailing={
        <button type="button" className="button small" onClick={() => navigate({ type: 'exerciseForm', id: null })}>
          + New exercise
        </button>
      }
    >
      <h1>Exercises</h1>
      <p className="muted small">Everything you’ve added to a day lands here. Open one for its description, technique links and how it’s logged.</p>
      <LibraryList version={version} navigate={navigate} />
    </Page>
  )
}
