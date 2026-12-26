import {
  Cable,
  Camera,
  Cloud,
  Code,
  HardDrive,
  Info,
  type LucideIcon,
  Mountain,
  Package,
  Plane,
  Sliders,
  Tag,
} from 'lucide-react'
import type { RegistryPageId } from '@/components/UI/settings/registry/pages'

export type DrawerCategoryId = RegistryPageId | 'mods' | 'about'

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
  { id: 'connections', name: 'Connections', shortName: 'Connect', icon: Cable },
  { id: 'labels', name: 'Traffic & Labels', shortName: 'Labels', icon: Tag },
  { id: 'models', name: 'Aircraft Models', shortName: 'Models', icon: Plane },
  { id: 'scene', name: 'Scene', shortName: 'Scene', icon: Mountain },
  { id: 'weather', name: 'Weather', shortName: 'Weather', icon: Cloud },
  { id: 'camera', name: 'Camera & Input', shortName: 'Camera', icon: Camera },
  { id: 'storage', name: 'Storage & Replay', shortName: 'Storage', icon: HardDrive },
  { id: 'mods', name: 'Mods', shortName: 'Mods', icon: Package },
  { id: 'developer', name: 'Developer', shortName: 'Developer', icon: Code },
  { id: 'about', name: 'About', shortName: 'About', icon: Info },
]

interface DrawerRailProps {
  /** The category whose page is shown; null while search results or the changed settings are */
  current: DrawerCategoryId | null
  /** The categories that hold a changed setting */
  changed: ReadonlySet<DrawerCategoryId>
  onSelect: (id: DrawerCategoryId) => void
}

/** The column of icons that switches the drawer's category, with a dot on those that hold a changed setting */
export function DrawerRail({ current, changed, onSelect }: DrawerRailProps) {
  return (
    <nav className="settings-rail" aria-label="Settings categories">
      {DRAWER_CATEGORIES.map(({ id, name, shortName, icon: Icon }) => (
        <button
          key={id}
          type="button"
          title={name}
          aria-label={changed.has(id) ? `${name}, changed settings` : name}
          aria-current={id === current ? 'page' : undefined}
          onClick={() => onSelect(id)}
        >
          <Icon aria-hidden="true" size={21} strokeWidth={1.7} />
          <span>{shortName}</span>
          {changed.has(id) && <i className="settings-rail-dot" />}
        </button>
      ))}
    </nav>
  )
}
