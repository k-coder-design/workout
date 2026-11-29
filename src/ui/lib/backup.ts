import { useState } from 'react'
import { useAction } from '../components/controls'
import { api } from './client'
import { localToday } from './format'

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

/**
 * "Save a backup" (W3), on More and in Today's reminder (W41): makes the file, then hands it to the Share sheet.
 * When iOS refuses the sheet after the file took a moment, `pending` holds it for a "Share the backup file" tap.
 */
export function useSaveBackup(onChanged: () => void) {
  const action = useAction()
  const [message, setMessage] = useState<string | null>(null)
  const [pending, setPending] = useState<{ file: File; today: string } | null>(null)
  const [saved, setSaved] = useState(false)

  const deliver = async (file: File, today: string) => {
    const result = await saveFile(file)
    if (result === 'shared' || result === 'downloaded') {
      await api('backup.saved', today)
      onChanged()
    }
    setPending(result === 'needs-tap' ? { file, today } : null)
    setSaved(result === 'shared' || result === 'downloaded')
    setMessage(
      result === 'needs-tap'
        ? 'The backup is ready — tap “Share the backup file” to save it.'
        : result === 'cancelled'
          ? 'Not saved. Tap “Save a backup” again when you are ready.'
          : 'Backup saved. Keep it in Files or iCloud Drive, off this phone.'
    )
  }
  const save = () =>
    void action.run(async () => {
      setMessage(null)
      setSaved(false)
      const today = localToday()
      const bytes = await api('backup.create', today)
      await deliver(new File([bytes as Uint8Array<ArrayBuffer>], `workout-${today}.workouts`, { type: 'application/octet-stream' }), today)
    })
  const share = () => {
    if (pending) void action.run(() => deliver(pending.file, pending.today))
  }
  return { save, share, pending, message, setMessage, saved, busy: action.busy, error: action.error, run: action.run }
}
