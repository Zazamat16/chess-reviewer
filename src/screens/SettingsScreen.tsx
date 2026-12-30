import { ExportButton, ImportButton } from '../components/BackupPanel'
import { InstallHint } from '../components/InstallHint'
import { UsernameForm } from '../components/UsernameForm'
import { LEVELS, type Level } from '../config/engine'
import { useServices } from '../services'

const LINKS = [
  ['Source code of this app', 'https://github.com/Zazamat16/chess-reviewer'],
  ['Source code of Stockfish.js 19.0.2', 'https://github.com/nmrugg/stockfish.js/tree/v19.0.2'],
  ['GNU General Public License v3', './engine/stockfish-licence.txt'],
  ['Licences of other libraries', './third-party-licenses.txt'],
] as const

export function SettingsScreen() {
  const { settings, saveSettings } = useServices()
  return (
    <main className="screen">
      <header className="bar"><h1>Settings</h1></header>
      <InstallHint />
      <UsernameForm action="Save" />
      <fieldset className="levels">
        <legend>Review depth</legend>
        {(Object.keys(LEVELS) as Level[]).map((level) => (
          <label key={level}>
            <input
              type="radio"
              name="level"
              checked={settings.level === level}
              onChange={() => void saveSettings({ ...settings, level })}
            />
            {LEVELS[level].label}
            <span className="dim">{LEVELS[level].movetimeMs / 1000} s a move</span>
          </label>
        ))}
      </fieldset>
      <section className="backup">
        <h2>Backup</h2>
        <p className="hint">
          Saves your games, reviews and training progress as one file. Importing adds to what is here and never replaces newer
          progress. Use it to move from the browser to the Home Screen app.
        </p>
        <div className="stack"><ExportButton /><ImportButton /></div>
      </section>
      <section className="about">
        <h2>About</h2>
        <p className="hint">
          Games come from chess.com's public API and are stored only on this device. This app is not affiliated with
          chess.com. It is free software under the GNU GPL v3 or later, comes with no warranty, and includes the
          Stockfish chess engine.
        </p>
        {LINKS.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noreferrer">{label}</a>)}
      </section>
    </main>
  )
}
