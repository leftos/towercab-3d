/** What each animation clip of an aircraft model moves, told from its name. */

/** The motion that drives an animation clip */
export type AnimationClipClass = 'gear' | 'spoiler' | 'reverser' | 'wheelSpin'

/** A clip-name suffix of per-model numbers, as FSLTL `custom_anim_*` names carry (`_09`, `_1_08`) */
const NUMBERED = '(?:_\\d+)+'

/** Clip names that look like a class but are not driven: steering, wheel RPM, tyre contact points, flap swings */
const EXCLUDED_CLIP_PATTERNS: RegExp[] = [
  /STEER/i,
  /^custom_anim_C_WHEEL_LR$/i,
  /^c_wheel(?:_key)?$/i,
  new RegExp(`^custom_anim_ROTATION_VELOCITY_BODY_Y${NUMBERED}$`, 'i'),
  new RegExp(`^custom_anim_(?:LEFT|RIGHT|CENTER)_WHEEL_RPM${NUMBERED}$`, 'i'),
  /^fx_tire_contactPoint_/i,
  new RegExp(`^custom_anim_GROUND_VELOCITY${NUMBERED}$`, 'i'),
  /^spoiler_UTT787_aileron$/i,
]

/** Ground spoilers and speedbrakes */
const SPOILER_CLIP_PATTERNS: RegExp[] = [
  new RegExp(`^custom_anim_SPOILERS_(?:LEFT|RIGHT)_POSITION${NUMBERED}$`, 'i'),
  /^[lr]_spoiler_key$/i,
  /^SPO(?:IL|LI)ERS(?:_(?:left|right))?$/i,
  /^HANDLING_Spoilers_(?:Ground|l|r)$/i,
  /^[\w-]+_Spoiler_(?:L|R|LR)\d*$/i,
  /^Spoiler_[LR]\d+(?:[LR]\d+)?$/i,
  /^spoiler_Q_new$/i,
  /^TFS_777_Spoiler_(?:Inner_[LR]|Out_(?:L|R|LR)[\d-]+)$/i,
  /^TFS_A380_spoiler_(?:inner|[LR]_outer)$/i,
  /^UTT_787_spoiler_[lr]_(?:in|out\d)$/i,
  /^AIA_Fokker_TailSpeedBrake$/i,
]

/** Thrust reverser sleeves and buckets */
const REVERSER_CLIP_PATTERNS: RegExp[] = [
  /^custom_anim_REV_THRUST$/i,
  /^reverse_thrust$/i,
  /^REVERSERS?$/i,
  /^thrust_rev_\d+$/i,
  /^engine_rev$/i,
  new RegExp(`^custom_anim_TURB_ENG_REVERSE_NOZZLE_PERCENT${NUMBERED}$`, 'i'),
]

/** Rotation of a wheel on the centreline about its axle */
const CENTRE_WHEEL_CLIP_PATTERNS: RegExp[] = [
  new RegExp(`^custom_anim_CENTER_WHEEL_ROTATION_ANGLE${NUMBERED}$`, 'i'),
  /^WHEEL_ROLL_center$/i,
  /^c_tire(?:_anim|_blurred_key|_still_key|_roll|_key)?$/i,
  /^center_tire_roll$/i,
  /^GEAR_Center_Tire$/i,
  /^Wheel_F_Roll$/i,
]

/** Wheel rotation about the axle */
const WHEEL_SPIN_CLIP_PATTERNS: RegExp[] = [
  ...CENTRE_WHEEL_CLIP_PATTERNS,
  new RegExp(`^custom_anim_(?:LEFT|RIGHT)_WHEEL_ROTATION_ANGLE${NUMBERED}$`, 'i'),
  /^WHEEL_ROLL_(?:left|right)$/i,
  /^[lr]_tire(?:_anim|_blurred_key|_still_key|_roll|_key)?$/i,
  /^tire_anim$/i,
  /^GEAR_(?:Left|Right)_Tire$/i,
  /^Wheel_[LR]_Roll$/i,
]

/** Steering of the nose wheel, by the whole name; a clip that steers one side's wheels has another name */
const NOSE_STEERING_CLIP_PATTERN = new RegExp(
  `^(?:${[
    'custom_anim_C_WHEEL_LR',
    'c_wheel',
    'c_wheel_key',
    'GEAR_STEER',
    'GEAR_Steering',
    'center_gear_steer',
    'front_gear_steer',
    'nose_steer',
    'nose_steering',
    'Steering',
    'custom_anim_GEAR_CENTER_STEER_ANGLE',
  ].join('|')})(?:${NUMBERED})?$`,
  'i',
)

const matchesAny = (patterns: RegExp[], name: string): boolean => patterns.some((p) => p.test(name))

/**
 * The motion that drives an animation clip, from its name. Spoiler, reverser and wheel-spin clips come from a checked
 * allowlist of the names in the converted FSLTL and AIG models; every other clip with GEAR in its name is gear.
 * Steering clips (GEAR_STEER, custom_anim_C_WHEEL_LR and the like) and the near misses in EXCLUDED_CLIP_PATTERNS are
 * driven by nothing.
 *
 * @param name - The glTF animation name
 * @returns The clip's class, or null for a clip nothing drives
 */
export function classifyAnimationClip(name: string): AnimationClipClass | null {
  if (matchesAny(EXCLUDED_CLIP_PATTERNS, name)) return null
  if (matchesAny(WHEEL_SPIN_CLIP_PATTERNS, name)) return 'wheelSpin'
  if (matchesAny(SPOILER_CLIP_PATTERNS, name)) return 'spoiler'
  if (matchesAny(REVERSER_CLIP_PATTERNS, name)) return 'reverser'
  return /GEAR/i.test(name) ? 'gear' : null
}

/**
 * Whether gear progress drives this animation clip.
 * MSFS models name nose-wheel steering clips with GEAR too (GEAR_STEER and the like), and some name wheel spins
 * GEAR_*_Tire; neither is driven by gear progress.
 *
 * @param name - The glTF animation name
 * @returns True for gear extension/retraction clips
 */
export function isGearClip(name: string): boolean {
  return classifyAnimationClip(name) === 'gear'
}

/**
 * Whether a clip turns a wheel on the centreline about its axle.
 *
 * @param name - The glTF animation name
 */
export function isCentreWheelClip(name: string): boolean {
  return matchesAny(CENTRE_WHEEL_CLIP_PATTERNS, name)
}

/**
 * Whether a clip steers the nose wheel.
 *
 * @param name - The glTF animation name
 */
export function isNoseSteeringClip(name: string): boolean {
  return NOSE_STEERING_CLIP_PATTERN.test(name)
}
