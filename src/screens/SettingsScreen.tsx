import { InstallHint } from '../components/InstallHint'
import { UsernameForm } from '../components/UsernameForm'

export function SettingsScreen() {
  return (
    <main className="screen">
      <header className="bar"><h1>Settings</h1></header>
      <InstallHint />
      <UsernameForm action="Save" />
      <p className="hint">
        Games come from chess.com's public API and are stored only on this device. This app is not affiliated with
        chess.com.
      </p>
    </main>
  )
}
