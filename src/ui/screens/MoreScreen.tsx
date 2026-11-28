import { version as appVersion } from '../../../package.json'
import { Icon } from '../components/Icon'
import { useLoad } from '../components/controls'
import { api } from '../lib/client'
import { plural } from '../lib/format'
import type { PlanSection, Tab } from '../navigation'

/** More: the library, backups (phase 3), units and the version. */
export function MoreScreen({ version, openTab }: { version: number; openTab: (tab: Tab, section?: PlanSection) => void }) {
  const { data: exercises } = useLoad(() => api('exercises.list'), [version])
  const { data: status } = useLoad(() => api('app.status'), [version])

  return (
    <div className="screen">
      <h1>More</h1>
      <section className="card list">
        <button type="button" className="list-row" onClick={() => openTab('plan', 'library')}>
          <span className="row-text">
            <span className="list-name">Exercise library</span>
            <span className="muted small">{exercises ? plural(exercises.length, 'exercise') : ' '}</span>
          </span>
          <Icon name="forward" size={18} />
        </button>
        <div className="list-row static">
          <span className="row-text">
            <span className="list-name">Body</span>
            <span className="muted small">Weight and measurements — coming later</span>
          </span>
        </div>
      </section>

      <section className="card">
        <h2 className="label">Backup</h2>
        <p>
          <b>Backups arrive with workout logging.</b> Until then, removing the Home Screen icon deletes everything in the app.
        </p>
      </section>

      <section className="card list">
        <div className="list-row static">
          <span className="list-name">Units</span>
          <span className="muted">kg · km · cm</span>
        </div>
        <div className="list-row static">
          <span className="list-name">Version</span>
          <span className="muted">
            Workout {appVersion}
            {status ? ` · saved ${plural(status.saveNumber, 'time')}` : ''}
          </span>
        </div>
      </section>
      <p className="muted small center">Your workouts stay on this phone. Nothing is sent anywhere.</p>
    </div>
  )
}
