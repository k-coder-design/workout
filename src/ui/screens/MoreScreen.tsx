import { useRef, useState } from 'react'
import { version as appVersion } from '../../../package.json'
import { Icon } from '../components/Icon'
import { clearCache, Confirm, ErrorNote, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { DESIGNS, readDesign, saveDesign, type Design } from '../lib/design'
import { localToday, plural, shortDate } from '../lib/format'
import type { Navigate } from '../navigation'

/** Saves a file through the Share sheet (Save to Files, AirDrop…) where the phone offers it, else downloads it. */
async function saveFile(file: File): Promise<'shared' | 'downloaded' | 'cancelled' | 'needs-tap'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      // iOS opens the Share sheet only right after a tap; preparing the file can use that moment up.
      if (error instanceof DOMException && error.name === 'NotAllowedError') return 'needs-tap'
      throw error
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}

/** More: the library, backups (W3), units and the version. */
export function MoreScreen({ version, navigate, onChanged }: { version: number; navigate: Navigate; onChanged: () => void }) {
  const { data: exercises } = useLoad(() => api('exercises.list'), [version], 'exercises.list')
  const { data: status } = useLoad(() => api('app.status'), [version], 'app.status')
  const { data: settings } = useLoad(() => api('settings.get'), [version], 'settings.get')
  const backup = useAction()
  const [message, setMessage] = useState<string | null>(null)
  const [restoreFile, setRestoreFile] = useState<{ name: string; bytes: Uint8Array } | null>(null)
  const [pending, setPending] = useState<File | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [design, setDesign] = useState<Design>(readDesign)
  const choose = (next: Design) => {
    saveDesign(next)
    setDesign(next)
  }

  const deliver = async (file: File) => {
    const result = await saveFile(file)
    setPending(result === 'needs-tap' ? file : null)
    setMessage(
      result === 'needs-tap'
        ? 'The backup is ready — tap “Share the backup file” to save it.'
        : result === 'cancelled'
          ? 'Not saved. Tap “Save a backup” again when you are ready.'
          : 'Backup saved. Keep it in Files or iCloud Drive, off this phone.'
    )
  }
  const share = (file: File) => void backup.run(() => deliver(file))
  const save = () =>
    void backup.run(async () => {
      setMessage(null)
      const today = localToday()
      const bytes = await api('backup.create', today)
      onChanged()
      await deliver(new File([bytes as Uint8Array<ArrayBuffer>], `workout-${today}.workouts`, { type: 'application/octet-stream' }))
    })
  const restore = () =>
    void backup
      .run(async () => {
        if (!restoreFile) return
        await api('backup.restore', restoreFile.bytes)
        clearCache()
      })
      .then((ok) => {
        setRestoreFile(null)
        if (!ok) return
        setMessage('Restored. Everything now comes from the backup.')
        onChanged()
      })

  return (
    <div className="screen">
      <h1>More</h1>
      <section className="card list">
        <button type="button" className="list-row" onClick={() => navigate({ type: 'library', back: 'More' })}>
          <span className="row-text">
            <span className="list-name">Exercise library</span>
            <span className="muted small">{exercises ? plural(exercises.length, 'exercise') : ' '}</span>
          </span>
          <Icon name="forward" size={18} />
        </button>
        <button type="button" className="list-row" onClick={() => navigate({ type: 'body' })}>
          <span className="row-text">
            <span className="list-name">Body</span>
            <span className="muted small">Weight and measurements</span>
          </span>
          <Icon name="forward" size={18} />
        </button>
      </section>

      <section className="card focus">
        <h2 className="label">Backup</h2>
        <p>
          {settings?.lastBackupOn ? (
            <>
              Last backup: <b>{shortDate(settings.lastBackupOn)}</b>.
            </>
          ) : (
            <b>No backup yet.</b>
          )}{' '}
          Removing the Home Screen icon deletes everything in the app — a backup file is the only copy elsewhere.
        </p>
        {pending ? (
          <button type="button" className="button primary" disabled={backup.busy} onClick={() => share(pending)}>
            Share the backup file
          </button>
        ) : (
          <button type="button" className="button primary" disabled={backup.busy} onClick={save}>
            Save a backup
          </button>
        )}
        <button type="button" className="button" disabled={backup.busy} onClick={() => picker.current?.click()}>
          Restore from a backup…
        </button>
        <input
          ref={picker}
          type="file"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            void file.arrayBuffer().then((buffer) => setRestoreFile({ name: file.name, bytes: new Uint8Array(buffer) }))
          }}
        />
        {restoreFile && (
          <Confirm
            text={`Replace everything on this phone with “${restoreFile.name}”? Workouts, plans and exercises added since that backup will be gone.`}
            confirm="Replace"
            busy={backup.busy}
            onCancel={() => setRestoreFile(null)}
            onConfirm={restore}
          />
        )}
        {message && <p className="muted small">{message}</p>}
        <ErrorNote error={backup.error} />
      </section>

      <section className="card">
        <h2 className="label">Design</h2>
        <div className="design-choice" role="radiogroup" aria-label="Design">
          {DESIGNS.map((d) => (
            <button key={d.id} type="button" role="radio" aria-checked={design === d.id} className={design === d.id ? 'on' : ''} onClick={() => choose(d.id)}>
              <span className={`design-swatch ${d.id}`} aria-hidden="true" />
              <span className="list-name">{d.name}</span>
              <span className="muted small">{d.hint}</span>
            </button>
          ))}
        </div>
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
