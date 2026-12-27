import type { ReactNode } from 'react'
import type { ModSwitches } from '@/hooks/useModSwitches'
import type { AircraftModInfo, ModGitInfo, SceneryModInfo, TowerModInfo } from '@/services/ModService'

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

export function SceneryModItem({ scenery, switches }: { scenery: SceneryModInfo; switches: ModSwitches }) {
  const { name, author, version, models } = scenery.manifest
  return (
    <ModItem mod={scenery} name={name} switches={switches}>
      <ModCredits author={author} version={version} />
      <div className="mod-details">
        {scenery.icao} · {models.length} {models.length === 1 ? 'model' : 'models'}
      </div>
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

interface TowerModItemProps {
  tower: TowerModInfo
  switches: ModSwitches
  onPosition: (tower: TowerModInfo) => void
}

export function TowerModItem({ tower, switches, onPosition }: TowerModItemProps) {
  const { placement } = tower
  const { name, author, version } = tower.manifest
  const positionButton = (
    <button
      type="button"
      className="control-button position-button"
      onClick={() => onPosition(tower)}
      disabled={!placement}
      title={placement ? 'Reposition this tower model' : 'No position data available'}
    >
      Reposition
    </button>
  )

  return (
    <ModItem mod={tower} name={name || tower.icao || 'Unnamed'} switches={switches} action={positionButton}>
      <ModCredits author={author} version={version} />
      <div className="mod-details mod-path">{tower.path}</div>
      <div className="mod-details mod-position">
        Position: {placement ? `${placement.lat.toFixed(4)}, ${placement.lon.toFixed(4)}` : 'no position'}
        {placement && <span className="position-source"> ({placement.source})</span>}
      </div>
    </ModItem>
  )
}
