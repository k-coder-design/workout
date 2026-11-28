import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../lib/client'
import { Icon } from './Icon'

export const errorText = (error: unknown): string => (error instanceof ApiError || error instanceof Error ? error.message : 'Something went wrong')

/** The last data each screen loaded, so a tab or sheet opened again shows it at once while fresh data loads. */
const lastLoaded = new Map<string, unknown>()

/** After a restore nothing cached describes the data any more. */
export const clearCache = (): void => lastLoaded.clear()

/** Puts data where a screen opened next will find it (e.g. the plan, before its exercise sheet opens). */
export const primeCache = (key: string, data: unknown): void => void lastLoaded.set(key, data)

/**
 * Loads data for a screen; reloads when `deps` change (the app bumps a version after every change).
 * With `cacheKey`, the screen starts from the last data loaded under that key instead of an empty frame.
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[], cacheKey?: string): { data: T | undefined; error: string | null; reload: () => void } {
  const [data, setData] = useState<T | undefined>(() => (cacheKey === undefined ? undefined : (lastLoaded.get(cacheKey) as T | undefined)))
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    load().then(
      (value) => {
        if (cacheKey !== undefined) lastLoaded.set(cacheKey, value)
        if (!live) return
        setData(value)
        setError(null)
      },
      (reason: unknown) => live && setError(errorText(reason))
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { data, error, reload: useCallback(() => setTick((t) => t + 1), []) }
}

/** Runs a save; keeps the button busy and shows the core's message if it refuses. */
export function useAction(): { busy: boolean; error: string | null; run: (action: () => Promise<unknown>) => Promise<boolean>; clear: () => void } {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (reason) {
      setError(errorText(reason))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run, clear: useCallback(() => setError(null), []) }
}

/** A row of choices; tapping the chosen one again clears it when `clearable`. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  clearable = false,
  wrap = false
}: {
  options: ReadonlyArray<{ value: T; label: string }>
  value: T | null
  onChange: (value: T | null) => void
  label: string
  clearable?: boolean
  wrap?: boolean
}) {
  return (
    <div className={wrap ? 'chips' : 'segmented'} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={value === option.value ? 'on' : ''}
          onClick={() => onChange(clearable && value === option.value ? null : option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/**
 * A full-height sheet over the current screen, rendered at the end of <body> so the tab bar never covers it.
 * The header has Cancel on the left and the main action on the right.
 */
export function Sheet({
  title,
  onClose,
  action,
  children
}: {
  title: string
  onClose: () => void
  action?: { label: string; onClick: () => void; busy?: boolean; disabled?: boolean }
  children: ReactNode
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="sheet-backdrop" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-header">
          <button type="button" className="link" onClick={onClose}>
            Cancel
          </button>
          <h1>{title}</h1>
          {action ? (
            <button type="button" className="link strong" onClick={action.onClick} disabled={action.busy || action.disabled}>
              {action.busy ? 'Saving…' : action.label}
            </button>
          ) : (
            <span className="sheet-header-spacer" />
          )}
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>,
    document.body
  )
}

/** A full screen pushed over a tab (an exercise page), with a back link. */
export function Page({ back, onBack, trailing, children }: { back: string; onBack: () => void; trailing?: ReactNode; children: ReactNode }) {
  return (
    <div className="page-layer">
      <div className="screen">
        <div className="page-nav">
          <button type="button" className="link back" onClick={onBack}>
            <Icon name="back" size={20} strokeWidth={2.2} />
            {back}
          </button>
          {trailing}
        </div>
        {children}
      </div>
    </div>
  )
}

/** "Delete this day?" with the actions, in place of the button that asked. */
export function Confirm({ text, confirm, onConfirm, onCancel, busy }: { text: string; confirm: string; onConfirm: () => void; onCancel: () => void; busy?: boolean }) {
  return (
    <div className="confirm" role="alertdialog" aria-label={text}>
      <p>{text}</p>
      <div className="confirm-actions">
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button danger" onClick={onConfirm} disabled={busy}>
          {confirm}
        </button>
      </div>
    </div>
  )
}

export function ErrorNote({ error }: { error: string | null }) {
  return error ? (
    <p className="error-note" role="alert">
      {error}
    </p>
  ) : null
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

export type MenuItem = { label: string; onClick: () => void; danger?: boolean; disabled?: boolean }

/**
 * A small menu that opens next to the button that was tapped (a day's ⋯ on the Plan tab). Drawn over the whole
 * page, so a gradient block's dark text colours don't reach it; it opens upwards when there's no room below.
 */
export function ContextMenu({ anchor, items, label, onClose }: { anchor: HTMLElement; items: MenuItem[]; label: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onClose)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])
  const rect = anchor.getBoundingClientRect()
  const height = items.length * 49
  const below = rect.bottom + 6 + height < window.innerHeight - 70
  const style = {
    right: Math.max(12, window.innerWidth - rect.right),
    ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 })
  }
  return createPortal(
    <div className="context-backdrop" onClick={onClose}>
      <div className="menu context-menu" role="menu" aria-label={label} style={style} onClick={(event) => event.stopPropagation()}>
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={item.danger ? 'danger-text' : undefined}
            disabled={item.disabled}
            onClick={() => {
              onClose()
              item.onClick()
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>,
    document.body
  )
}
