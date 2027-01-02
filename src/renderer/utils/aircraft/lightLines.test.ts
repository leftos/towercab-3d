/** The light lines of the MSFS packages, most of them as they stand there */
import { describe, expect, it } from 'vitest'
import { type AircraftLight, fitLights, parseAircraftLights } from '@/utils/aircraft/lightLines'

const A20N_STROBE =
  'Type:2#Index:0#LocalPosition:-15.409,-57.334,4.15#LocalRotation:0,0,60#EffectFile:LIGHT_FSLTL_A320_StrobeDouble#Node:#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_StrobeSimple'
const B738_BEACON =
  'Type:1#Index:0#LocalPosition:-5,0,9.7#LocalRotation:0,0,0#EffectFile:LIGHT_FSLTL_B737_BeaconTop#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_BeaconTop'
const B77W_LANDING =
  'Type:5#Index:0#LocalPosition:#Node:takeoff_L#LocalRotation:0,0,10#EffectFile:LIGHT_FSLTL_B777_LandingLarge#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_Takeoff'
const MAX8_NAV =
  'Type:3#Index:1#LocalPosition:0,0,0#LocalRotation:-270,0,0#EffectFile:LIGHT_AIA_B737MAX_Navred#Node:wing_l_nav#PotentiometerIndex:1#EmMesh:blank'
const B717_NAV =
  'Type:3#Index:1#LocalPosition:-5.530000,-45.340000,1.040000#LocalRotation:0.000000,0.000000,45.000000#EffectFile:LIGHT_AIA_B717_Navred#PotentiometerIndex:1#EmMesh:blank'
const B747_TAXI =
  'Type:6#Index:1#LocalPosition:0.000000,0.000000,0.000000#LocalRotation:-270.000000,0.000000,0.000000#EffectFile:LIGHT_AIA_B747_Taxi#PotentiometerIndex:1#Node:taxi_nose_r#EmMesh:blank'

// A name given twice, in FSLTL_B734 with the value first and in FSLTL_E75L with it last
const B734_STROBE =
  'Type:2#Index:0#LocalPosition:0,0,0#LocalRotation:-10,0,55#Node:strobe_l#EffectFile:LIGHT_FSLTL_B737_StrobeSimpleold#Node:#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_StrobeSimple'
const E75L_TAXI =
  'Type:6#Index:0#LocalPosition:0,0,0#LocalRotation:0,0,0#Node:#Node:takeoff#EffectFile:LIGHT_FSLTL_E170_Taxi#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_Taxi'

// Lights for the eye of an inspector or of other pilots, under the types of other kinds
const DASH8_ENGINE =
  'Type:5#Index:0#LocalPosition:0,0,0#LocalRotation:0,0,180#EffectFile:LIGHT_AIG_Dash8-400_Engine#Node:LIGHT_engine_left#PotentiometerIndex:1#EmMesh:LIGHT_engine_left'
const TBM_PULSE =
  'Type:9#Index:0#LocalPosition:-15.4,-19.8,1.15#LocalRotation:5,0,0#EffectFile:LIGHT_ASOBO_TBM930_Pulse#PotentiometerIndex:3#EmMesh:LIGHT_ASOBO_Landing'
const TBM_RECOGNITION =
  'Type:7#Index:0#LocalPosition:-15.93,-20.4,1.2#LocalRotation:0,0,45#EffectFile:LIGHT_ASOBO_TBM930_Recognition#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_TBM930_Recognition'

/** Two typing errors of the packages, and a line with nothing in it */
const BROKEN = [
  'Type:5#Index:0#LocalPosition:5.2822,-7.61155.153,-0.265#LocalRotation:5,0,8#EffectFile:LIGHT_FSLTL_B737_LandingLarge#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_LandingLeft',
  'Type:6#Index:0#LocalPosition:35.204,-0.2534,2.0535LocalRotation:0,0,0#EffectFile:LIGHT_FSLTL_B737_TaxiLarge#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_Taxi',
  'Type:6#Index:0#LocalPosition:35.204,0.2534,2.0535LocalRotation:0,0,0#EffectFile:LIGHT_FSLTL_B737_TaxiLarge#PotentiometerIndex:1#EmMesh:LIGHT_ASOBO_Taxi',
  '',
]

const ORIGIN = '0, 0, 0'
const line = (type: number, effect: string, position = '1,2,3') =>
  `Type:${type}#LocalPosition:${position}#EffectFile:${effect}`

/** The kind and colour of the one light of a line, or null when it gives none */
function kindAndColour(text: string): string | null {
  const [light] = parseAircraftLights([text], ORIGIN)
  return light ? `${light.colour} ${light.kind}` : null
}

describe('parseAircraftLights', () => {
  it('gives the lights of real lines', () => {
    const lights = parseAircraftLights([A20N_STROBE, B77W_LANDING, MAX8_NAV, B747_TAXI, B717_NAV], ORIGIN)
    expect(lights).toEqual([
      {
        kind: 'strobe',
        colour: 'white',
        place: { x: expect.closeTo(17.475, 3), y: expect.closeTo(1.265, 3), z: expect.closeTo(-4.697, 3) },
        node: null,
        rotationDeg: [0, 0, 60],
      },
      { kind: 'landing', colour: 'white', place: null, node: 'takeoff_L', rotationDeg: [0, 0, 10] },
      { kind: 'navigation', colour: 'red', place: null, node: 'wing_l_nav', rotationDeg: [-270, 0, 0] },
      { kind: 'taxi', colour: 'white', place: null, node: 'taxi_nose_r', rotationDeg: [-270, 0, 0] },
      {
        kind: 'navigation',
        colour: 'red',
        place: { x: expect.closeTo(13.82, 3), y: expect.closeTo(0.317, 3), z: expect.closeTo(-1.686, 3) },
        node: null,
        rotationDeg: [0, 0, 45],
      },
    ])
  })

  it('leaves out a broken line and no other', () => {
    expect(parseAircraftLights([...BROKEN, B738_BEACON], ORIGIN).map(({ kind }) => kind)).toEqual(['beacon'])
    expect(parseAircraftLights([`${B738_BEACON}#LocalRotation:0,x,0`], ORIGIN)).toEqual([])
  })

  it.each([
    [1, 'LIGHT_FSLTL_B737_BeaconTop', 'red beacon'],
    [1, 'LIGHT_X_BeaconWhite', 'white beacon'],
    [1, 'LIGHT_ASOBO_NavigationWhite', 'white navigation'],
    [3, 'LIGHT_AIA_B717_Navwhi', 'white navigation'],
    [3, 'LIGHT_AIA_B717_Navgreen', 'green navigation'],
    [3, 'LIGHT_AIA_B747_Strobe', 'white strobe'],
    [5, 'LIGHT_FSLTL_A320_TakeOff', 'white takeoff'],
    [7, 'LIGHT_FSLTL_B777_RwyTurnoff', 'white turnoff'],
    [5, 'LIGHT_AIA_B737_Wing', 'white wing'],
    [6, 'LIGHT_X_taxi', 'white taxi'],
    [9, 'LIGHT_X_logo', 'white logo'],
    [1, '', 'red beacon'],
    [2, '', 'white strobe'],
    [6, '', 'white taxi'],
    [9, '', 'white logo'],
    [1, 'LIGHT_X_Recognition', null],
    [7, '', null],
  ])('reads type %i with the effect "%s" as %s', (type, effect, expected) => {
    expect(kindAndColour(line(type, effect))).toBe(expected)
  })

  it.each([
    ['last', B734_STROBE, 'strobe_l'],
    ['first', E75L_TAXI, 'takeoff'],
    ['nowhere', B734_STROBE.replace('#Node:#', '#Node:later#'), 'later'],
  ])('keeps the value of a field that is given twice and empty %s', (_where, text, node) => {
    expect(parseAircraftLights([text], ORIGIN)).toMatchObject([{ node, place: null }])
  })

  it.each([DASH8_ENGINE, TBM_PULSE, TBM_RECOGNITION])('leaves out a light of no kind drawn: %s', (text) => {
    expect(parseAircraftLights([text], ORIGIN)).toEqual([])
  })

  it.each([
    ['on the left', '-5,-45,1', 'red'],
    ['on the right', '-5,45,1', 'green'],
    ['in the middle', '5,1.6,1', 'white'],
    ['at a tailplane tip', '-60,15,20', 'white'],
  ])('gives a navigation light without a colour word %s its colour', (_where, position, colour) => {
    expect(kindAndColour(line(3, '', position))).toBe(`${colour} navigation`)
  })

  it('adds the datum to positions, and without one gives the lights at nodes alone', () => {
    const [light] = parseAircraftLights([B738_BEACON], '83.5, 1, -1')
    expect(light.place?.x).toBeCloseTo(-0.3048, 6)
    expect(light.place?.y).toBeCloseTo(8.7 * 0.3048, 6)
    expect(light.place?.z).toBeCloseTo(78.5 * 0.3048, 6)
    for (const datum of [null, '83.5']) {
      expect(parseAircraftLights([B738_BEACON, B77W_LANDING], datum).map(({ node }) => node)).toEqual(['takeoff_L'])
    }
  })

  it('makes one light of twins at one place or node', () => {
    const near = B738_BEACON.replace('9.7', '9.85')
    const far = B738_BEACON.replace('9.7', '9.9')
    expect(parseAircraftLights([B738_BEACON, near], ORIGIN)).toHaveLength(1)
    expect(parseAircraftLights([B738_BEACON, far], ORIGIN)).toHaveLength(2)
    const otherCase = B77W_LANDING.replace('takeoff_L', 'Takeoff_l')
    const otherKind = B77W_LANDING.replace('LandingLarge', 'Taxi')
    expect(parseAircraftLights([B77W_LANDING, otherCase, otherKind], ORIGIN)).toHaveLength(2)
  })
})

describe('fitLights', () => {
  const atNode = (node: string): AircraftLight => ({ ...parseAircraftLights([B77W_LANDING], null)[0], node })

  it('scales places and leaves the rest', () => {
    const [light] = parseAircraftLights([B738_BEACON], ORIGIN)
    const [fitted] = fitLights([light], { names: [], scale: 0.5 })
    expect(fitted).toEqual({ ...light, place: { x: 0, y: (light.place?.y ?? 0) / 2, z: (light.place?.z ?? 0) / 2 } })
  })

  it("gives nodes in the file's spelling and drops a light whose node the file lacks", () => {
    const lights = ['taxi_l', 'TAXI_R', 'gone'].map(atNode)
    const fitted = fitLights(lights, { names: ['Taxi_L', 'taxi_l', 'Taxi_r'], scale: 1 })
    expect(fitted.map(({ node }) => node)).toEqual(['taxi_l', 'Taxi_r'])
  })
})
