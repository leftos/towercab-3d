/**
 * Takes the settings that darkened the night by hand out of what older versions stored or exported. The light outside
 * darkens the whole scene now, and Night Brightness sets how far.
 */

type StoredGraphics = Record<string, unknown> | null | undefined

/**
 * A graphics group without the three night darkening settings of older versions.
 *
 * @param graphics - A stored or exported graphics group
 * @returns The group without them; undefined and null as they are
 */
export function withoutNightDarkening(graphics: StoredGraphics): StoredGraphics {
  if (!graphics) return graphics
  const {
    enableNightDarkening: _switch,
    nightDarkeningIntensity: _intensity,
    aircraftNightVisibility: _visibility,
    ...rest
  } = graphics
  return rest
}

/**
 * v52 → v53: The night darkening settings go; the repair step adds Night Brightness at its default.
 *
 * @param state - The persisted settings of an older version
 * @returns The state without them
 */
export function dropNightDarkening<State extends { graphics?: StoredGraphics }>(state: State): State {
  console.log('[Settings] Migrating v52 to v53: night darkening settings removed')
  return { ...state, graphics: withoutNightDarkening(state.graphics) }
}
