/**
 * Lets the positioning wizard move a scenery cab while it is drawn. No copy of the wizard's placement is kept:
 * the cab's position and matrix read the store each time, so a cab that loads meanwhile stands there too.
 */

import {
  absoluteModelPosition,
  type CabGround,
  positionedCabKey,
  useTowerPositioningStore,
} from '@/stores/towerPositioningStore'
import type { LoadedSceneryModel } from '@/types/mod'
import type { CabPlacement } from '@/utils/cabPlacementEdit'
import {
  addGroundedModel,
  type GroundedModel,
  type GroundedModelOptions,
  type GroundReport,
} from '@/utils/groundedModel'
import { towerModelMatrix } from '@/utils/modelOrientation'

type WizardState = ReturnType<typeof useTowerPositioningStore.getState>

/** Where a cab stands in a state of the wizard: at the wizard's place while it is on this cab, else at its own. */
function placementOf(cab: LoadedSceneryModel, state: WizardState): CabPlacement {
  return (positionedCabKey(state) === cab.key ? absoluteModelPosition(state) : null) ?? cab
}

function samePlacement(a: CabPlacement, b: CabPlacement): boolean {
  return a.lat === b.lat && a.lon === b.lon && a.height === b.height && a.rotation === b.rotation
}

/** The step the wizard is at on a cab, or null while it is not on it. */
function stepOn(cab: LoadedSceneryModel, state: WizardState): WizardState['step'] | null {
  return positionedCabKey(state) === cab.key ? state.step : null
}

function cabGroundOf(ground: GroundReport): CabGround {
  if (ground.kind === 'sampled') return ground.height
  return ground.kind === 'sampling' ? 'pending' : null
}

/**
 * Starts loading a cab that follows the positioning wizard while that is on it.
 *
 * @param cab - The cab, with its own place
 * @param options - The rest of its load, as `addGroundedModel` takes it
 * @returns Handle on the cab, whose dispose also stops following the wizard
 */
export function addWizardCab(
  cab: LoadedSceneryModel,
  options: Omit<GroundedModelOptions, 'position' | 'matrixAt' | 'onGround'>,
): GroundedModel {
  const placement = () => placementOf(cab, useTowerPositioningStore.getState())
  // The last ground of the cab at its own place, to put it back on; null before it stood there
  let homeGround: number | null = null
  let latest: GroundReport = { kind: 'sampling' }
  let handle: GroundedModel | null = null
  const keepHomeGround = () => {
    if (!samePlacement(placement(), cab)) return
    if (latest.kind === 'sampled') homeGround = latest.height
    // Without an answer the cab keeps the ground it has, which can be that of a place it came back from
    if (latest.kind === 'unknown') homeGround ??= handle?.groundHeight() ?? null
  }
  const grounded = addGroundedModel({
    ...options,
    position: placement,
    matrixAt: (ground) => {
      const { lat, lon, height, rotation } = placement()
      return towerModelMatrix(lon, lat, ground + height, rotation, cab.scale)
    },
    onGround: (ground) => {
      latest = ground
      keepHomeGround()
      const wizard = useTowerPositioningStore.getState()
      if (stepOn(cab, wizard) !== null) wizard.setCabGround(cabGroundOf(ground))
    },
  })
  handle = grounded
  // A start without real terrain is reported before there is a handle to read the ground from
  keepHomeGround()
  const unfollow = useTowerPositioningStore.subscribe((state, previous) => {
    if (!samePlacement(placementOf(cab, state), placementOf(cab, previous))) grounded.reposition()
    const [step, previousStep] = [stepOn(cab, state), stepOn(cab, previous)]
    if (step === previousStep) return
    if (step === null && homeGround !== null) grounded.standOn(homeGround)
    if (step !== 'model') grounded.resample()
  })
  return {
    ...grounded,
    dispose: () => {
      unfollow()
      grounded.dispose()
    },
  }
}
