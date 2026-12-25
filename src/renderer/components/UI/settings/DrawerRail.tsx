import {
  Cable,
  Cloud,
  Code,
  Gamepad2,
  Gauge,
  Info,
  type LucideIcon,
  Mountain,
  Package,
  Plane,
  Sliders,
  Tag,
} from 'lucide-react'
import type { RegistryPageId } from '@/components/UI/settings/registry/pages'

export type DrawerCategoryId =
  | RegistryPageId
  | 'configuration'
  | 'aircraft'
  | 'graphics'
  | 'controls'
  | 'performance'
  | 'mods'
  | 'about'

interface DrawerCategory {
  id: DrawerCategoryId
  name: string
  /** Label under the icon on a touch screen, where no tooltip shows */
  shortName: string
  icon: LucideIcon
}

/** The drawer's categories, in rail order */
export const DRAWER_CATEGORIES: readonly DrawerCategory[] = [
  { id: 'general', name: 'General', shortName: 'General', icon: Sliders },
  { id: 'configuration', name: 'Configuration', shortName: 'Config', icon: Cable },
  { id: 'labels', name: 'Traffic & Labels', shortName: 'Labels', icon: Tag },
  { id: 'aircraft', name: 'Aircraft', shortName: 'Aircraft', icon: Plane },
  { id: 'graphics', name: 'Graphics', shortName: 'Graphics', icon: Mountain },
  { id: 'weather', name: 'Weather', shortName: 'Weather', icon: Cloud },
  { id: 'controls', name: 'Controls & Camera', shortName: 'Controls', icon: Gamepad2 },
  { id: 'performance', name: 'Performance', shortName: 'Perf', icon: Gauge },
  { id: 'mods', name: 'Mods', shortName: 'Mods', icon: Package },
  { id: 'developer', name: 'Developer', shortName: 'Developer', icon: Code },
  { id: 'about', name: 'About', shortName: 'About', icon: Info },
]

interface DrawerRailProps {
  current: DrawerCategoryId
  onSelect: (id: DrawerCategoryId) => void
}

/** The column of icons that switches the drawer's category */
export function DrawerRail({ current, onSelect }: DrawerRailProps) {
  return (
    <nav className="settings-rail" aria-label="Settings categories">
      {DRAWER_CATEGORIES.map(({ id, name, shortName, icon: Icon }) => (
        <button
          key={id}
          type="button"
          title={name}
          aria-label={name}
          aria-current={id === current ? 'page' : undefined}
          onClick={() => onSelect(id)}
        >
          <Icon aria-hidden="true" size={21} strokeWidth={1.7} />
          <span>{shortName}</span>
        </button>
      ))}
    </nav>
  )
}
