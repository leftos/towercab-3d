import type { ReactNode } from 'react'
import CollapsibleSection from '@/components/UI/settings/CollapsibleSection'
import type { ModSwitches } from '@/hooks/useModSwitches'
import { customVMRService } from '@/services/CustomVMRService'
import type { ModLoadingResult, SceneryModInfo } from '@/services/ModService'
import { modRepoNames, ownScenery } from '@/utils/modsScreen'
import { isRemoteMode } from '@/utils/remoteMode'
import { isTauri } from '@/utils/tauriApi'
import { AircraftModItem, SceneryModItem, TowerModItem } from './ModItems'
import ModReposSection from './ModReposSection'

/** How many airports with a tower position of the user's own are named before the list is cut */
const CUSTOM_POSITIONS_SHOWN = 10

interface YourModsPageProps {
  result: ModLoadingResult
  switches: ModSwitches
  onPosition: (scenery: SceneryModInfo) => void
}

/** The Your mods page: everything found in the mods folder, with a switch for each mod; a remote browser also lists official scenery here */
function YourModsPage({ result, switches, onPosition }: YourModsPageProps) {
  const repoCount = modRepoNames(result).length
  const isRemote = isRemoteMode()

  return (
    <>
      <h3 className="mods-page-title">Your mods</h3>
      <ModSection
        title="Scenery"
        emptyText={isRemote ? 'No scenery installed' : 'No scenery of your own installed'}
        defaultExpanded
      >
        {ownScenery(result, isRemote).map((scenery) => (
          <SceneryModItem key={scenery.id} scenery={scenery} switches={switches} onPosition={onPosition} />
        ))}
      </ModSection>
      <ModSection title="Tower Models" emptyText="No tower mods installed" defaultExpanded>
        {result.towers.map((tower) => (
          <TowerModItem key={tower.id} tower={tower} switches={switches} />
        ))}
      </ModSection>
      <ModSection title="Aircraft Models" emptyText="No aircraft mods installed" defaultExpanded={false}>
        {result.aircraft.map((aircraft) => (
          <AircraftModItem key={aircraft.id} aircraft={aircraft} switches={switches} />
        ))}
      </ModSection>
      <VmrSection />
      {isTauri() && repoCount > 0 && <ModReposSection repoCount={repoCount} />}
      <TowerPositionsSection positions={result.towerPositions} />
      {switches.hasPending && (
        <div className="pending-changes-bar" role="status">
          <span className="pending-notice">Changes require app restart to take effect</span>
          <button type="button" className="control-button primary" onClick={switches.save}>
            Save Changes
          </button>
        </div>
      )}
    </>
  )
}

interface ModSectionProps {
  title: string
  emptyText: string
  defaultExpanded: boolean
  children: ReactNode[]
}

/** The mods of one kind, counted in the heading */
function ModSection({ title, emptyText, defaultExpanded, children }: ModSectionProps) {
  return (
    <CollapsibleSection title={`${title} (${children.length})`} defaultExpanded={defaultExpanded}>
      {children.length === 0 ? <p className="mods-hint">{emptyText}</p> : <div className="mods-list">{children}</div>}
    </CollapsibleSection>
  )
}

function VmrSection() {
  const { vmrFiles, defaultRules, airlineRules } = customVMRService.getStats()

  return (
    <CollapsibleSection title={`VMR Files (${vmrFiles})`}>
      {vmrFiles === 0 ? (
        <p className="mods-hint">No VMR files installed</p>
      ) : (
        <div className="mod-item">
          <div className="mod-details">
            {defaultRules} default rules, {airlineRules} airline rules
          </div>
          <div className="mod-details">
            {customVMRService.getLoadedFiles().map((file) => (
              <span key={file} className="vmr-file">
                {file}
              </span>
            ))}
          </div>
        </div>
      )}
    </CollapsibleSection>
  )
}

function TowerPositionsSection({ positions }: { positions: ModLoadingResult['towerPositions'] }) {
  const { builtin, custom } = positions
  const shown = custom.slice(0, CUSTOM_POSITIONS_SHOWN).join(', ')

  return (
    <CollapsibleSection title={`Tower Positions (${builtin})`}>
      <div className="mod-item">
        <div className="mod-details">Built-in: {builtin} airports</div>
        {custom.length > 0 && (
          <div className="mod-details">
            Custom: {custom.length} airports ({shown}
            {custom.length > CUSTOM_POSITIONS_SHOWN ? '...' : ''})
          </div>
        )}
      </div>
    </CollapsibleSection>
  )
}

export default YourModsPage
