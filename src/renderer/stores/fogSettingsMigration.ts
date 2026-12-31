/**
 * Reads the visible fog setting of older versions, stored or exported, under its name today, and takes out the cloud
 * opacity that nothing reads.
 */

type StoredWeather = Record<string, unknown> | null | undefined

/**
 * A weather group with the visible fog setting under `showFog` and without `cloudOpacity`.
 *
 * @param weather - A stored or exported weather group
 * @returns The group with today's keys, `showFog` winning over the older key; undefined and null as they are
 */
export function withVisibleFog(weather: StoredWeather): StoredWeather {
  if (!weather) return weather
  const { showBabylonFog, cloudOpacity: _opacity, ...rest } = weather
  return showBabylonFog === undefined ? rest : { showFog: showBabylonFog, ...rest }
}

/**
 * v53 → v54: The visible fog setting takes its name, and the cloud opacity goes.
 *
 * @param state - The persisted settings of an older version
 * @returns The state with today's weather keys
 */
export function renameVisibleFog<State extends { weather?: StoredWeather }>(state: State): State {
  console.log('[Settings] Migrating v53 to v54: visible fog setting renamed, cloud opacity removed')
  return { ...state, weather: withVisibleFog(state.weather) }
}
