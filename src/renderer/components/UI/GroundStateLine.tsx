import { groundStateInForce, type StationGroundState } from '@/stores/weather/groundState'
import { useWeatherStore } from '@/stores/weatherStore'

/** The debug panel's line on what lies on the ground */
export function groundStateText(state: StationGroundState | null, isHeld: boolean): string {
  if (!state) return 'Ground: no reports'
  const { stationIcao, waterMm, depthMm, isLoose, wetness, standingMm } = state
  const parts = [
    `Ground: ${stationIcao} snow ${Math.round(depthMm)} mm (${waterMm.toFixed(1)} mm water)`,
    ...(isLoose ? ['loose'] : []),
    `wet ${wetness.toFixed(2)}`,
    `standing ${standingMm.toFixed(1)} mm`,
  ]
  return `${parts.join(', ')}${isHeld ? ' (held)' : ''}`
}

/** The snow and water on the ground now, for the weather debug panel */
export function GroundStateLine() {
  const state = useWeatherStore(groundStateInForce)
  const isHeld = useWeatherStore(({ heldGroundState }) => heldGroundState !== null)

  return <div className="weather-debug-row">{groundStateText(state, isHeld)}</div>
}
