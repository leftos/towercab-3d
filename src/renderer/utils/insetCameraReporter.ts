import type { CameraStateUpdate } from '@/types/shared-worker'

/** The camera fields the inset and the main window report to each other. */
export type InsetCameraState = Required<CameraStateUpdate>

const CAMERA_FIELDS = [
  'heading',
  'pitch',
  'fov',
  'positionOffsetX',
  'positionOffsetY',
  'positionOffsetZ',
  'followingCallsign',
  'followMode',
  'orbitDistance',
  'orbitHeading',
  'orbitPitch',
] as const

const SIMPLE_FIELDS = [
  'heading',
  'pitch',
  'fov',
  'positionOffsetX',
  'positionOffsetY',
  'positionOffsetZ',
  'orbitDistance',
  'orbitHeading',
  'orbitPitch',
] as const

export interface InsetCameraReporter {
  /** The update to send for this camera state, or null when the main window already holds it. */
  report: (camera: InsetCameraState) => CameraStateUpdate | null
  /**
   * Runs a message handler from the main window with reporting suspended, then makes the message's
   * defined fields over the old baseline the baseline, and reports the camera `readCamera` returns.
   */
  handleMainWindowMessage: (
    update: CameraStateUpdate,
    handler: () => void,
    readCamera: () => InsetCameraState | undefined,
  ) => CameraStateUpdate | null
}

function pickCameraState(camera: InsetCameraState): InsetCameraState {
  const picked = {} as InsetCameraState
  for (const field of CAMERA_FIELDS) Object.assign(picked, { [field]: camera[field] })
  return picked
}

function differenceFrom(camera: InsetCameraState, baseline: InsetCameraState): CameraStateUpdate {
  const update: CameraStateUpdate = {}
  for (const field of SIMPLE_FIELDS) {
    if (camera[field] !== baseline[field]) Object.assign(update, { [field]: camera[field] })
  }
  if (camera.followingCallsign !== baseline.followingCallsign || camera.followMode !== baseline.followMode) {
    update.followingCallsign = camera.followingCallsign
    update.followMode = camera.followMode
  }
  return update
}

function keepsSameFollow(current: InsetCameraState, baseline: InsetCameraState): boolean {
  return current.followingCallsign !== null && current.followingCallsign === baseline.followingCallsign
}

function changesOnlyHeadingAndPitch(update: CameraStateUpdate): boolean {
  return Object.keys(update).every((field) => field === 'heading' || field === 'pitch')
}

function baselineAfterMainUpdate(
  baseline: InsetCameraState | null,
  update: CameraStateUpdate,
  cameraAfter: InsetCameraState | undefined,
): InsetCameraState | null {
  const base = baseline ?? (cameraAfter ? pickCameraState(cameraAfter) : null)
  if (!base) return null
  const next = { ...base }
  for (const [field, value] of Object.entries(update)) {
    if (value !== undefined && (CAMERA_FIELDS as readonly string[]).includes(field)) {
      Object.assign(next, { [field]: value })
    }
  }
  return next
}

/**
 * Reports what an inset viewport's camera holds that the main window does not, and absorbs what the
 * main window sends without echoing it back.
 *
 * The baseline is the last camera state the main window is known to hold, compared field by field
 * with each new camera state; it is never the previous store state, whose nested notifications can
 * carry the same camera twice.
 */
export function createInsetCameraReporter(): InsetCameraReporter {
  let baseline: InsetCameraState | null = null
  let suspended = false

  const report: InsetCameraReporter['report'] = (camera) => {
    if (suspended) return null
    const current = pickCameraState(camera)
    if (!baseline) {
      baseline = current
      return null
    }
    const update = differenceFrom(current, baseline)
    if (Object.keys(update).length === 0) return null
    // The follow recomputes heading and pitch every frame; reporting them would save and render the
    // main window every frame, so they wait for the next change of another kind.
    if (keepsSameFollow(current, baseline) && changesOnlyHeadingAndPitch(update)) return null
    baseline = current
    return update
  }

  const handleMainWindowMessage: InsetCameraReporter['handleMainWindowMessage'] = (update, handler, readCamera) => {
    suspended = true
    let followUp: CameraStateUpdate | null = null
    try {
      handler()
    } finally {
      suspended = false
      const camera = readCamera()
      baseline = baselineAfterMainUpdate(baseline, update, camera)
      followUp = camera ? report(camera) : null
    }
    return followUp
  }

  return { report, handleMainWindowMessage }
}
