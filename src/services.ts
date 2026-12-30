import { createContext, useContext } from 'react'
import type { Db, Settings } from './db/db'
import type { Archive } from './lib/archive'

export interface Services {
  db: Db
  archive: Archive
  settings: Settings
  saveSettings: (next: Settings) => Promise<void>
}

export const ServicesContext = createContext<Services | null>(null)

export function useServices(): Services {
  const value = useContext(ServicesContext)
  if (!value) throw new Error('ServicesContext is missing')
  return value
}
