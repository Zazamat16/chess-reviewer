import { useState, type FormEvent } from 'react'
import { AppError, messageOf } from '../lib/errors'
import { useServices } from '../services'

export function UsernameForm({ action }: { action: string }) {
  const { archive, settings, saveSettings } = useServices()
  const [name, setName] = useState(settings.username)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const username = name.trim().replace(/^@/, '')
    if (!username) return setNote({ bad: true, text: 'Enter your chess.com username.' })
    setBusy(true)
    setNote(null)
    try {
      await archive.months(username)
      await saveSettings({ ...settings, username })
      setNote({ bad: false, text: 'Saved.' })
    } catch (error) {
      // Saved games stay usable offline, but an unchecked name could silently be a typo.
      const text = error instanceof AppError && error.code === 'network'
        ? `The name couldn't be checked. ${error.message}`
        : messageOf(error)
      setNote({ bad: true, text })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" onSubmit={(e) => void submit(e)}>
      <label htmlFor="username">chess.com username</label>
      <input
        id="username"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="go"
      />
      <button className="primary" disabled={busy}>{busy ? 'Checking…' : action}</button>
      {note && <p className={note.bad ? 'error' : 'hint'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>}
    </form>
  )
}
