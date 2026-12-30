import { useState, type ChangeEvent } from 'react'
import { exportData, importData, parseBackup } from '../db/backup'
import { isAbort, messageOf } from '../lib/errors'
import { useServices } from '../services'

/** iOS saves files from a Home Screen app through the share sheet. Elsewhere a normal download is better. */
async function saveFile(file: File): Promise<void> {
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (e) {
      if (isAbort(e)) return // Closed without saving.
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function ExportButton() {
  const { db } = useServices()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')

  // Two taps on purpose: iOS only opens the share sheet right after a tap, and collecting the data takes longer.
  async function prepare() {
    setError('')
    try {
      const data = await exportData(db)
      const name = `chess-reviewer-${data.exportedAt.slice(0, 10)}.json`
      setFile(new File([JSON.stringify(data)], name, { type: 'application/json' }))
    } catch (e) {
      setError(messageOf(e))
    }
  }
  return (
    <>
      {file
        ? <button className="primary" onClick={() => void saveFile(file).then(() => setFile(null))}>Save file ({(file.size / 1e6).toFixed(1)} MB)</button>
        : <button onClick={() => void prepare()}>Export data</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}

export function ImportButton() {
  const { db, settings, saveSettings } = useServices()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function read(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const { backup, bad } = parseBackup(await file.text())
      await importData(db, backup)
      const n = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
      setMessage(`Imported ${n(backup.games.length, 'game')}, ${n(backup.reviews.length, 'review')} and ${n(backup.puzzles.length, 'puzzle')}.${bad ? ` ${n(bad, 'damaged record')} left out.` : ''}`)
      // On a new device this also fills in the username.
      if (!settings.username) await saveSettings(backup.settings)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      input.value = '' // So the same file can be chosen again.
      setBusy(false)
    }
  }
  return (
    <>
      <label className={`button ${busy ? 'busy' : ''}`}>
        {busy ? 'Importing…' : 'Import data'}
        <input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => void read(e)} />
      </label>
      {message && <p className="hint" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}
