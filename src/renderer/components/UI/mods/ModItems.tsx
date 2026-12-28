import type { ReactNode } from 'react'
import type { ModSwitches } from '@/hooks/useModSwitches'
import {
  type AircraftModInfo,
  type ModGitInfo,
  modService,
  type SceneryModInfo,
  type TowerModInfo,
} from '@/services/ModService'
import { sceneryModLine } from '@/utils/modsScreen'
import { isTauri } from '@/utils/tauriApi'

interface ModItemProps {
  mod: { id: string; gitInfo?: ModGitInfo; official?: boolean }
  name: string
  switches: ModSwitches
  /** What stands at the right of the name */
  action?: ReactNode
  children: ReactNode
}

/** Official scenery's name and badge; it cannot be switched off */
function OfficialModHeader({ name }: { name: string }) {
  return (
    <div className="mod-checkbox" style={{ cursor: 'default' }}>
      <span className="mod-name">{name}</span>
      <span className="mod-repo-badge" title="Official scenery for TowerCab 3D">
        Official
      </span>
    </div>
  )
}

/** One mod: its switch, name and badges, with its details below; official scenery has no switch */
function ModItem({ mod, name, switches, action, children }: ModItemProps) {
  if (mod.official) {
    return (
      <div className="mod-item">
        <div className="mod-header-row">
          <OfficialModHeader name={name} />
          {action}
        </div>
        {children}
      </div>
    )
  }
  return (
    <div className="mod-item">
      <div className="mod-header-row">
        <label className="mod-checkbox">
          <input type="checkbox" checked={!switches.isOff(mod.id)} onChange={() => switches.toggle(mod.id)} />
          <span className="mod-name">{name}</span>
          {mod.gitInfo?.isGitRepo && mod.gitInfo.repoName && (
            <span className="mod-repo-badge" title="From git repository">
              {mod.gitInfo.repoName}
            </span>
          )}
          {switches.isPending(mod.id) && (
            <span className="pending-badge" title="Changes at the next start">
              *
            </span>
          )}
        </label>
        {action}
      </div>
      {children}
    </div>
  )
}

/** Who made a mod and its version, either of which a manifest can leave out */
function ModCredits({ author, version }: { author?: string; version?: string }) {
  return (
    <div className="mod-details">
      {author && <span className="mod-author">by {author}</span>}
      {version && <span className="mod-version">v{version}</span>}
    </div>
  )
}

interface RepositionButtonProps {
  scenery: SceneryModInfo
  onPosition: (scenery: SceneryModInfo) => void
}

/** Moves the package's cab; only the desktop app can write a manifest, and only that of a package of the user's own */
function RepositionButton({ scenery, onPosition }: RepositionButtonProps) {
  const hasCab = scenery.manifest.models.some((model) => model.role === 'cab')
  if (scenery.official || !hasCab || !isTauri()) return null
  const isUsed = modService.usedCab(scenery) !== null
  return (
    <button
      type="button"
      className="control-button position-button"
      onClick={() => onPosition(scenery)}
      disabled={!isUsed}
      title={
        isUsed
          ? "Move this package's cab and set its camera"
          : 'This cab is not in use: the package is switched off, or another one gives the airport its cab'
      }
    >
      Reposition
    </button>
  )
}

interface SceneryModItemProps extends RepositionButtonProps {
  switches: ModSwitches
}

export function SceneryModItem({ scenery, switches, onPosition }: SceneryModItemProps) {
  const { name, author, version, models } = scenery.manifest
  return (
    <ModItem
      mod={scenery}
      name={name}
      switches={switches}
      action={<RepositionButton scenery={scenery} onPosition={onPosition} />}
    >
      <ModCredits author={author} version={version} />
      <div className="mod-details">{sceneryModLine(scenery.icao, models)}</div>
    </ModItem>
  )
}

export function AircraftModItem({ aircraft, switches }: { aircraft: AircraftModInfo; switches: ModSwitches }) {
  const { name, author, version } = aircraft.manifest
  return (
    <ModItem mod={aircraft} name={name || 'Unnamed'} switches={switches}>
      <ModCredits author={author} version={version} />
      <div className="mod-details">Types: {aircraft.aircraftTypes.join(', ')}</div>
    </ModItem>
  )
}

export function TowerModItem({ tower, switches }: { tower: TowerModInfo; switches: ModSwitches }) {
  const { placement } = tower
  const { name, author, version } = tower.manifest
  return (
    <ModItem mod={tower} name={name || tower.icao || 'Unnamed'} switches={switches}>
      <ModCredits author={author} version={version} />
      <div className="mod-details mod-path">{tower.path}</div>
      <div className="mod-details mod-position">
        Position: {placement ? `${placement.lat.toFixed(4)}, ${placement.lon.toFixed(4)}` : 'no position'}
        {placement && <span className="position-source"> ({placement.source})</span>}
      </div>
    </ModItem>
  )
}
