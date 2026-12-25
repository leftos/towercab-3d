import type { ChoiceSpec, SettingValue } from '@/components/UI/settings/registry/types'
import { SegmentedControl } from '@/components/UI/settings/SettingControls'
import { useSettingsStore } from '@/stores/settingsStore'
import type { ShownQualityLevel } from '@/types'
import { matchQualityLevel } from '@/utils/qualityLevel'
import '@/components/UI/settings/SettingsDrawer.css'

const FIELD_ID = 'setting-scene.quality.level'
const HINT_ID = `${FIELD_ID}-hint`

const LEVELS: ChoiceSpec<SettingValue> = {
  kind: 'segmented',
  options: [
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
    { value: 'ultra', label: 'Ultra' },
    { value: 'custom', label: 'Custom' },
  ],
}

const QUALITY_HINTS: Record<ShownQualityLevel, string> = {
  low: 'For phones and slow computers: no 3D buildings or shadows.',
  medium: 'For tablets and laptops: simpler 3D buildings, no shadows.',
  high: 'The standard look: detailed 3D buildings and shadows.',
  ultra: 'Sharper ground, more houses and smoother edges, for a strong graphics card.',
  custom: 'Your own mix of the settings below.',
}

const KEPT_SET_HINT = 'Pick Custom to go back to your own mix.'
const NO_KEPT_SET = 'You have no mix of your own to go back to'

/** What the Graphics Quality choice shows for the shown level and a kept hand-made set */
export interface QualityChoice {
  hint: string
  customDisabled: boolean
}

/**
 * The hint under the Graphics Quality buttons, and whether its Custom option is
 * disabled because no hand-made set is kept to go back to.
 *
 * @param level - The quality level the settings currently match
 * @param hasKeptSet - Whether a hand-made set is kept
 * @returns The hint text and whether Custom is disabled
 */
export function qualityChoice(level: ShownQualityLevel, hasKeptSet: boolean): QualityChoice {
  const base = QUALITY_HINTS[level]
  const hint = level === 'custom' || !hasKeptSet ? base : `${base} ${KEPT_SET_HINT}`
  return { hint, customDisabled: level !== 'custom' && !hasKeptSet }
}

export interface GraphicsQualityViewProps {
  /** The quality level the settings currently match */
  level: ShownQualityLevel
  /** Whether a hand-made set is kept */
  hasKeptSet: boolean
  onPick: (level: ShownQualityLevel) => void
}

export function GraphicsQualityView({ level, hasKeptSet, onPick }: GraphicsQualityViewProps) {
  const { hint, customDisabled } = qualityChoice(level, hasKeptSet)
  return (
    <div className="drawer-row drawer-row-quality">
      <span className="drawer-label">Graphics Quality</span>
      <div className="drawer-control">
        <SegmentedControl
          id={FIELD_ID}
          label="Graphics Quality"
          describedBy={HINT_ID}
          disabled={false}
          unavailable={customDisabled ? { value: 'custom', reason: NO_KEPT_SET } : undefined}
          spec={LEVELS}
          value={level}
          onChange={(value) => onPick(value as ShownQualityLevel)}
        />
      </div>
      <p id={HINT_ID} className="drawer-hint">
        {hint}
      </p>
    </div>
  )
}

/** The choice of a graphics quality level, which sets many of the page's other settings at once */
function GraphicsQualitySelect() {
  const graphics = useSettingsStore((state) => state.graphics)
  const cesium = useSettingsStore((state) => state.cesium)
  const weather = useSettingsStore((state) => state.weather)
  const memory = useSettingsStore((state) => state.memory)
  const customQuality = useSettingsStore((state) => state.customQuality)
  const applyQualityLevel = useSettingsStore((state) => state.applyQualityLevel)
  const level = matchQualityLevel({ graphics, cesium, weather, memory })
  return <GraphicsQualityView level={level} hasKeptSet={customQuality !== null} onPick={applyQualityLevel} />
}

export default GraphicsQualitySelect
