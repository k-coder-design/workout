import { useEffect, useState } from 'react'
import { CARDIO_MACHINES, type CardioMachine } from '../../shared/types'
import { ErrorNote, Field, Page, Segmented, useAction, useLoad } from '../components/controls'
import { api } from '../lib/client'
import { cardioLine, localToday, MACHINE_SHORT, shortDate } from '../lib/format'
import { CardioFields, cardioDraft, cardioInput, type CardioDraft } from './CardioForm'

const MACHINE_KEY = 'workout.cardioMachine'

function lastMachine(): CardioMachine {
  try {
    const saved = localStorage.getItem(MACHINE_KEY)
    return CARDIO_MACHINES.includes(saved as CardioMachine) ? (saved as CardioMachine) : 'treadmill'
  } catch {
    return 'treadmill'
  }
}

/**
 * Cardio on its own, from Today (phase 4, round 2 design): pick the machine, type its numbers, save. It is kept
 * as a finished workout called "Cardio" and shows under Recent workouts. The machine used last is chosen first.
 * From the Calendar it is dated the chosen day.
 */
export function CardioPage({ date, onBack, onSaved }: { date?: string; onBack: () => void; onSaved: () => void }) {
  const [machine, setMachine] = useState<CardioMachine>(lastMachine)
  // Each load says which machine it is for: two machines with no sessions both load null, and the form must still
  // start again for the new one.
  const { data: loaded } = useLoad(() => api('cardio.last', machine).then((last) => ({ machine, last })), [machine])
  const last = loaded?.machine === machine ? loaded.last : undefined
  const [draft, setDraft] = useState<CardioDraft | null>(null)
  const [comment, setComment] = useState('')
  const save = useAction()

  // A new machine starts a new entry from its own last time.
  useEffect(() => {
    if (loaded) setDraft(cardioDraft(null, loaded.last))
  }, [loaded])

  const pick = (next: CardioMachine | null) => {
    if (!next || next === machine) return
    setDraft(null)
    save.clear()
    setMachine(next)
  }
  const submit = () => {
    if (!draft) return
    void save.run(() => api('cardio.log', { machine, date: date ?? localToday(), comment: comment.trim() || null, ...cardioInput(draft) })).then((ok) => {
      if (!ok) return
      try {
        localStorage.setItem(MACHINE_KEY, machine)
      } catch {
        // Private mode: the treadmill comes first next time.
      }
      onSaved()
    })
  }

  return (
    <Page back={date ? 'Calendar' : 'Today'} onBack={onBack}>
      <h1>Cardio</h1>
      {date && date !== localToday() && <p className="muted">For {shortDate(date)}</p>}
      <Segmented label="Machine" options={CARDIO_MACHINES.map((m) => ({ value: m, label: MACHINE_SHORT[m] }))} value={machine} onChange={pick} />
      <section className="card focus cardio-card">
        <div className="info-row first">
          <span className="label">{last ? `Last time · ${shortDate(last.date)}` : 'Last time'}</span>
          <span className={last ? '' : 'muted'}>{last ? cardioLine(last.details) : 'No sessions yet'}</span>
        </div>
        {draft && last !== undefined && <CardioFields machine={machine} draft={draft} last={last ?? null} onChange={setDraft} />}
        <Field label="Comment">
          <input value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1000} placeholder="Optional" enterKeyHint="done" />
        </Field>
        <ErrorNote error={save.error} />
        <button type="button" className="button primary wide" disabled={!draft || save.busy} onClick={submit}>
          Save cardio
        </button>
      </section>
    </Page>
  )
}
