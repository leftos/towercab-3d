/** Which lights of an aircraft are on, from what it does: no feed says so itself. */

/** What an aircraft does at the instant it is drawn for */
export interface LightCues {
  isParked: boolean
  inContact: boolean
  altitudeM: number
  groundspeedKt: number
  /** Whether it has moved in the last minutes */
  hasMovedLately: boolean
  isBackward: boolean
  isOnRunway: boolean
  isAlongRunway: boolean
  isNight: boolean
}

export interface LightState {
  navigation: boolean
  beacon: boolean
  strobe: boolean
  taxi: boolean
  landing: boolean
}

/** Landing lights go off on the way up through 10,000 ft */
const LANDING_LIGHTS_BELOW_M = 3048
const MOVING_KT = 1

/** The lights that are on */
export function aircraftLightState(cues: LightCues): LightState {
  const { inContact, isOnRunway, isAlongRunway, isNight } = cues
  if (!inContact) {
    const landing = cues.altitudeM < LANDING_LIGHTS_BELOW_M
    return { navigation: isNight, beacon: true, strobe: true, taxi: false, landing }
  }
  if (isOnRunway) return { navigation: isNight, beacon: true, strobe: true, taxi: true, landing: isAlongRunway }
  const isActive = !cues.isParked && (cues.hasMovedLately || cues.groundspeedKt > MOVING_KT)
  const isTaxiing = isActive && !cues.isBackward && cues.groundspeedKt > MOVING_KT
  return { navigation: isNight, beacon: isActive, strobe: false, taxi: isTaxiing, landing: false }
}
