import { useEffect, useState } from 'react'
import type { AppStatus, Settings, Theme } from '../shared/types'
import { api, ApiError } from './lib/client'

/**
 * Phase 0 placeholder: proves the stack works on the phone — the database opens in the Worker,
 * a change is saved and survives a reload. The real screens arrive after the design (phase 1).
 */
export function App() {
  const [status, setStatus] = useState<AppStatus | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api('app.status'), api('settings.get')])
      .then(([s, st]) => {
        setStatus(s)
        setSettings(st)
      })
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : String(e)))
  }, [])

  useEffect(() => {
    if (settings) document.documentElement.dataset.theme = settings.theme
  }, [settings])

  const chooseTheme = async (theme: Theme) => {
    try {
      setSettings(await api('settings.setTheme', theme))
      setStatus(await api('app.status'))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e))
    }
  }

  return (
    <main className="screen">
      <header>
        <h1>Workout tracker</h1>
        <p className="muted">Phase 0 — setup. The real screens come after the design.</p>
      </header>

      {error && (
        <section className="card error" role="alert">
          {error}
        </section>
      )}

      {status && settings && (
        <>
          <section className="card">
            <h2>Storage</h2>
            <dl>
              <dt>Database</dt>
              <dd>Open · schema {status.schemaVersion}</dd>
              <dt>Saved</dt>
              <dd data-testid="save-number">{status.saveNumber === 1 ? '1 time' : `${status.saveNumber} times`}</dd>
              <dt>First opened</dt>
              <dd>{settings.firstOpenedOn ?? '—'}</dd>
            </dl>
          </section>

          <section className="card">
            <h2>Appearance</h2>
            <div className="segments" role="radiogroup" aria-label="Appearance">
              {(['system', 'light', 'dark'] as const).map((theme) => (
                <button key={theme} role="radio" aria-checked={settings.theme === theme} className={settings.theme === theme ? 'on' : ''} onClick={() => void chooseTheme(theme)}>
                  {theme[0]!.toUpperCase() + theme.slice(1)}
                </button>
              ))}
            </div>
            <p className="muted small">The choice is saved on the phone — reload to check it stays.</p>
          </section>
        </>
      )}
    </main>
  )
}
