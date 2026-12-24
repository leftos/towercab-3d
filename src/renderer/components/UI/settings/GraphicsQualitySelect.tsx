import { useSettingsStore } from '@/stores/settingsStore'
import type { ShownQualityLevel } from '@/types'
import { matchQualityLevel } from '@/utils/qualityLevel'

const QUALITY_HINTS: Record<ShownQualityLevel, string> = {
  low: 'For phones and slow computers: no 3D buildings or shadows.',
  medium: 'For tablets and laptops: simpler 3D buildings, no shadows.',
  high: 'The standard look: detailed 3D buildings and shadows.',
  ultra: 'Sharper ground, more houses and smoother edges, for a strong graphics card.',
  custom: 'Your own mix of the settings below.',
}

const KEPT_SET_HINT = 'Pick Custom to go back to your own mix.'

/** What the Graphics Quality choice shows for the shown level and a kept hand-made set */
export interface QualityChoice {
  hint: string
  customDisabled: boolean
}

/**
 * The hint under the Graphics Quality select, and whether its Custom option is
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

function GraphicsQualitySelect() {
  const graphics = useSettingsStore((state) => state.graphics)
  const cesium = useSettingsStore((state) => state.cesium)
  const weather = useSettingsStore((state) => state.weather)
  const memory = useSettingsStore((state) => state.memory)
  const customQuality = useSettingsStore((state) => state.customQuality)
  const applyQualityLevel = useSettingsStore((state) => state.applyQualityLevel)
  const level = matchQualityLevel({ graphics, cesium, weather, memory })
  const { hint, customDisabled } = qualityChoice(level, customQuality !== null)

  return (
    <div className="setting-item">
      <span id="graphics-quality-label">Graphics Quality</span>
      <select
        id="graphics-quality-select"
        aria-labelledby="graphics-quality-label"
        className="select-input"
        value={level}
        onChange={(event) => applyQualityLevel(event.target.value as ShownQualityLevel)}
      >
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
        <option value="ultra">Ultra</option>
        <option value="custom" disabled={customDisabled}>
          Custom
        </option>
      </select>
      <p className="setting-hint">{hint}</p>
    </div>
  )
}

export default GraphicsQualitySelect
