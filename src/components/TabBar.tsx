import { Icon } from './Icon'

const TABS = [
  { name: 'games', href: '#/', label: 'Games' },
  { name: 'add', href: '#/add', label: 'Add game' },
  { name: 'settings', href: '#/settings', label: 'Settings' },
] as const

export function TabBar({ current }: { current: string }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((tab) => (
        <a key={tab.name} href={tab.href} aria-current={tab.name === current ? 'page' : undefined}>
          <Icon name={tab.name} />
          {tab.label}
        </a>
      ))}
    </nav>
  )
}
