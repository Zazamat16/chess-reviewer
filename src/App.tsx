import { useCallback, useEffect, useState } from 'react'
import { TabBar } from './components/TabBar'
import { UpdateToast } from './components/UpdateToast'
import { database, loadSettings, saveSettings, type Db, type Settings } from './db/db'
import { Archive } from './lib/archive'
import { ChessComApi } from './lib/chesscomApi'
import { useRoute } from './router'
import { AddScreen } from './screens/AddScreen'
import { GameScreen } from './screens/GameScreen'
import { GamesScreen } from './screens/GamesScreen'
import { PatternsScreen } from './screens/PatternsScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { PracticeScreen, RetryScreen, TrainScreen } from './screens/TrainScreen'
import { WelcomeScreen } from './screens/WelcomeScreen'
import { ServicesContext } from './services'

const api = new ChessComApi()
type Ready = { db: Db; archive: Archive; settings: Settings }

export function App() {
  const [ready, setReady] = useState<Ready | null>(null)
  const [failed, setFailed] = useState(false)
  const route = useRoute()

  useEffect(() => {
    let live = true
    database()
      .then(async (db) => {
        const settings = await loadSettings(db)
        if (live) setReady({ db, archive: new Archive(db, api), settings })
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])

  const save = useCallback(async (next: Settings) => {
    // Show the change at once: waiting for storage makes a tapped option flicker back.
    setReady((r) => r && { ...r, settings: next })
    await saveSettings(await database(), next)
    // Ask the browser not to clear our data when space runs low.
    void navigator.storage?.persist?.().catch(() => false)
  }, [])

  if (failed)
    return (
      <main className="screen centred">
        <h1>Storage is unavailable</h1>
        <p>This app keeps your games on the device. Turn off Private Browsing, then reload.</p>
      </main>
    )
  if (!ready) return null

  return (
    <ServicesContext.Provider value={{ ...ready, saveSettings: save }}>
      {!ready.settings.username ? (
        <WelcomeScreen />
      ) : route.name === 'game' ? (
        <GameScreen key={route.id} id={route.id} at={route.at} />
      ) : route.name === 'retry' ? (
        <RetryScreen key={`${route.id}/${route.ply}`} id={route.id} ply={route.ply} />
      ) : route.name === 'practice' ? (
        <PracticeScreen />
      ) : (
        <>
          {route.name === 'games' && <GamesScreen key={ready.settings.username} />}
          {route.name === 'add' && <AddScreen />}
          {route.name === 'train' && <TrainScreen />}
          {route.name === 'patterns' && <PatternsScreen />}
          {route.name === 'settings' && <SettingsScreen />}
          <TabBar current={route.name} />
        </>
      )}
      <UpdateToast />
    </ServicesContext.Provider>
  )
}
