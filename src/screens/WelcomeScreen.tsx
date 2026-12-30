import { ImportButton } from '../components/BackupPanel'
import { InstallHint } from '../components/InstallHint'
import { UsernameForm } from '../components/UsernameForm'

export function WelcomeScreen() {
  return (
    <main className="screen welcome">
      <img src="./favicon.svg" alt="" width="72" height="72" />
      <h1>Learn from your own games</h1>
      <p>Enter your username to load your finished games. Everything stays on this device.</p>
      <InstallHint />
      <UsernameForm action="Show my games" />
      <ImportButton />
    </main>
  )
}
