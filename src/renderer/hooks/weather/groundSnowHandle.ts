import { groundStateInForce } from '@/stores/weather/groundState'
import { useWeatherStore } from '@/stores/weatherStore'
import type { GroundSnowHandle } from '@/types/harness'

/** The test hook's handle on the snow and water on the ground; it holds in the store, so that insets follow */
export const groundSnowHandle: GroundSnowHandle = {
  state: () => groundStateInForce(useWeatherStore.getState()),
  hold: (state) => useWeatherStore.getState().holdGroundState(state),
}
