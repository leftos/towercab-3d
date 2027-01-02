// @vitest-environment node
/** How a model's clip steers its nose wheel. Positive is to the aircraft's right, clockwise seen from above. */
import { describe, expect, it } from 'vitest'
import { isNoseSteeringClip } from '@/utils/gltf/clipNames'
import { box, buildGlb2, documentOf, type TestClip, type TestNode, turn } from '@/utils/gltf/glbBuilder.test-support'
import { steeringTime } from '@/utils/gltf/noseSteering'
import { readNoseWheel } from '@/utils/gltf/noseWheelReader'
import type { NoseSteering } from '@/utils/gltf/types'

type Axis = [number, number, number]
const UP: Axis = [0, 1, 0]

/** Keys at times with the wheel's angle to the right, on a node whose parent has `up` as its up axis */
const steer = (name: string, node: number, keys: [number, number][], up = UP, rest = 0): TestClip => ({
  name,
  channels: [{ node, path: 'rotation', keys: keys.map(([time, right]) => [time, turn(up, rest - right)]) }],
})

const spin: TestClip = {
  name: 'c_tire',
  channels: [{ node: 3, path: 'rotation', keys: [0, 120, 240, 360].map((d) => [d, turn([1, 0, 0], d)]) }],
}

/** A fuselage, a leg that steers, and the wheel under it; `legParent` turns the space the leg steers in */
const nodes = (legParent: Partial<TestNode> = {}): TestNode[] => [
  { name: 'fuselage', box: box([0, 2, 0], [4, 4, 40]) },
  { name: 'mount', children: [2], ...legParent },
  { name: 'leg', translation: [0, 0, -16], children: [3] },
  { name: 'wheel', translation: [0, -1.5, 0], box: box([0, 0, 0], [0.4, 1, 1]) },
  { name: 'elsewhere', translation: [0, 3, 10] },
]

function steering(clips: TestClip[], tree = nodes()): NoseSteering | null {
  const data = readNoseWheel('test.glb', documentOf(buildGlb2(tree, [spin, ...clips])))
  if (!data) throw new Error('No nose wheel was read')
  return data.steering
}

describe('the steering of a nose wheel', () => {
  it('is measured from the middle key, to the left and to the right', () => {
    const found = steering([
      steer('GEAR_STEER', 2, [
        [0, -70],
        [2, 0],
        [5, 70],
      ]),
    ])
    expect(found).toMatchObject({ clip: 'GEAR_STEER', neutralTime: 2 })
    expect(found?.firstKeyDeg).toBeCloseTo(-70, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(70, 3)
  })

  it('keeps uneven sides', () => {
    const found = steering([
      steer('nose_steer', 2, [
        [100, 60],
        [150, 0],
        [200, -45],
      ]),
    ])
    expect(found?.firstKeyDeg).toBeCloseTo(60, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(-45, 3)
  })

  it('does not need the neutral to be the node at rest', () => {
    const found = steering([
      steer(
        'c_wheel_key',
        2,
        [
          [0, -30],
          [1, 0],
          [2, 30],
        ],
        UP,
        50,
      ),
    ])
    expect(found?.firstKeyDeg).toBeCloseTo(-30, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(30, 3)
  })

  it('adds the steps up past a half turn', () => {
    const keys = [-180, -90, 0, 90, 180].map((deg, i) => [i, deg] as [number, number])
    const found = steering([steer('custom_anim_GEAR_CENTER_STEER_ANGLE_09', 2, keys)])
    expect(found).toMatchObject({ firstKeyTime: 0, neutralTime: 0, lastKeyTime: 4 })
    expect(found?.firstKeyDeg).toBeCloseTo(0, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(360, 3)
  })

  it.each([
    ['straight', 0, 0],
    ['to the right', 36, 10],
    ['to the left', -36, 90],
  ])('of a clip that makes a full turn starts and ends straight: a wheel %s', (_, deg, time) => {
    const keys = Array.from({ length: 101 }, (_, i) => [i, i * 3.6] as [number, number])
    const found = steering([steer('GEAR_STEER', 2, keys)])
    if (!found) throw new Error('no steering')
    expect(steeringTime(found, deg)).toBeCloseTo(time, 3)
  })

  it.each([
    ['upside down', { rotation: turn([0, 0, 1], 180) }, [0, -1, 0] as Axis],
    ['with Z up', { rotation: turn([1, 0, 0], -90) }, [0, 0, 1] as Axis],
    // A mirror turns the sense of every rotation round
    ['mirrored', { scale: [-1, 1, 1] as Axis }, [0, -1, 0] as Axis],
  ])("is told in the model's space for a leg mounted %s", (_, mount, up) => {
    const found = steering(
      [
        steer(
          'GEAR_STEER',
          2,
          [
            [0, -70],
            [2, 0],
            [5, 70],
          ],
          up,
        ),
      ],
      nodes(mount),
    )
    expect(found?.firstKeyDeg).toBeCloseTo(-70, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(70, 3)
  })

  it('stands halfway between two middle keys', () => {
    const found = steering([
      steer('custom_anim_C_WHEEL_LR', 2, [
        [0, -45],
        [475, 0],
        [525, 0],
        [1000, 45],
      ]),
    ])
    expect(found?.neutralTime).toBeCloseTo(500, 5)
    expect(found?.firstKeyDeg).toBeCloseTo(-45, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(45, 3)
  })

  it('has its neutral halfway between only two keys', () => {
    const found = steering([
      steer('GEAR_Steering', 2, [
        [0, -40],
        [4, 40],
      ]),
    ])
    expect(found?.neutralTime).toBeCloseTo(2, 5)
    expect(found?.firstKeyDeg).toBeCloseTo(-40, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(40, 3)
  })

  it('leaves out a rest pose before the sweep', () => {
    const keys: [number, number][] = [
      [0, 0],
      [100, -50],
      [150, 0],
      [200, 50],
    ]
    const found = steering([steer('custom_anim_C_WHEEL_LR', 2, keys)])
    expect(found).toMatchObject({ firstKeyTime: 100, neutralTime: 150, lastKeyTime: 200 })
    expect(found?.firstKeyDeg).toBeCloseTo(-50, 3)
    expect(found?.lastKeyDeg).toBeCloseTo(50, 3)
  })

  it('leaves out a held first half before a sweep of sampled keys', () => {
    const keys = Array.from({ length: 201 }, (_, i) => [i, i < 100 ? -90 : -90 + (i - 100) * 1.8] as [number, number])
    const found = steering([steer('custom_anim_C_WHEEL_LR', 2, keys)])
    expect(found).toMatchObject({ firstKeyTime: 100, neutralTime: 150, lastKeyTime: 200 })
    expect(found?.firstKeyDeg).toBeCloseTo(-90, 2)
    expect(found?.lastKeyDeg).toBeCloseTo(90, 2)
  })

  it('takes the first of two even sweeps, one way and back', () => {
    const keys: [number, number][] = [
      [0, -40],
      [1, 0],
      [2, 40],
      [3, 0],
      [4, -40.5],
    ]
    const found = steering([steer('GEAR_STEER', 2, keys)])
    expect(found).toMatchObject({ firstKeyTime: 0, neutralTime: 1, lastKeyTime: 2 })
    expect(found?.firstKeyDeg).toBeCloseTo(-40, 3)
  })

  it('has a neutral between the two middle keys of a sweep only where that leaves even sides', () => {
    const at = (second: number): [number, number][] => [
      [0, -36],
      [1, second],
      [3, 12],
      [4, 36],
    ]
    const found = steering([steer('GEAR_STEER', 2, at(-12))])
    expect(found?.neutralTime).toBeCloseTo(2, 5)
    expect(found?.lastKeyDeg).toBeCloseTo(36, 3)
    expect(steering([steer('GEAR_STEER', 2, at(-20))])).toBeNull()
  })

  it.each([
    [4, false],
    [6, true],
  ])('that turns by %d degrees in all counts: %s', (total, counts) => {
    const keys: [number, number][] = [
      [0, -total / 2],
      [1, 0],
      [2, total / 2],
    ]
    expect(steering([steer('GEAR_STEER', 2, keys)]) !== null).toBe(counts)
  })

  it.each<[string, [number, number][]]>([
    [
      'steps by a half turn',
      [
        [0, -180],
        [1, 0],
        [2, 180],
      ],
    ],
    [
      'has two keys a half turn apart',
      [
        [0, -90],
        [1, 90],
      ],
    ],
    [
      'never moves',
      [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
    ],
    ['has one key', [[0, 20]]],
  ])('is unknown for a clip that %s', (_, keys) => {
    expect(steering([steer('GEAR_STEER', 2, keys)])).toBeNull()
  })

  it('comes from the clip that turns the wheel or what carries it, else from the first', () => {
    const elsewhere = steer('c_wheel', 4, [
      [0, -10],
      [1, 0],
      [2, 10],
    ])
    const onLeg = steer('GEAR_STEER', 2, [
      [0, -70],
      [1, 0],
      [2, 70],
    ])
    const onWheel = steer('nose_steering', 3, [
      [0, -50],
      [1, 0],
      [2, 50],
    ])
    expect(steering([elsewhere, onLeg])?.clip).toBe('GEAR_STEER')
    expect(steering([elsewhere, onWheel])?.clip).toBe('nose_steering')
    expect(steering([elsewhere])?.clip).toBe('c_wheel')
  })

  it('is not taken from a clip that steers one side', () => {
    expect(
      steering([
        steer('STEER_GEAR_L', 2, [
          [0, -70],
          [1, 0],
          [2, 70],
        ]),
      ]),
    ).toBeNull()
  })
})

describe('the clip time of a nose wheel angle', () => {
  const sweep = (first: [number, number], neutralTime: number, last: [number, number]): NoseSteering => ({
    clip: 'GEAR_STEER',
    firstKeyTime: first[0],
    firstKeyDeg: first[1],
    neutralTime,
    lastKeyTime: last[0],
    lastKeyDeg: last[1],
  })
  const leftFirst = sweep([100, -50], 150, [170, 40])
  const rightFirst = sweep([0, 60], 2, [5, -30])
  const rightOnly = sweep([4, 0], 4, [6, 20])
  const fullTurn = sweep([10, 0], 10, [110, 360])
  const fullTurnLeft = sweep([10, 0], 10, [110, -360])

  it.each<[string, NoseSteering, number, number]>([
    ['straight', leftFirst, 0, 150],
    ['to the right', leftFirst, 10, 155],
    ['to the left', leftFirst, -25, 125],
    ['past the right end', leftFirst, 60, 170],
    ['past the left end', leftFirst, -60, 100],
    ['to the right where that comes first', rightFirst, 30, 1],
    ['to the left where that comes last', rightFirst, -10, 3],
    ['past the right end where that comes first', rightFirst, 90, 0],
    ['to the only side there is', rightOnly, 5, 4.5],
    ['to the side there is not', rightOnly, -5, 4],
    ['straight with one side only', rightOnly, 0, 4],
    ['straight on a full turn', fullTurn, 0, 10],
    ['past the right end of a full turn', fullTurn, 400, 110],
    ['past the left end of a full turn', fullTurn, -400, 10],
    ['to the left of a full turn', fullTurn, -36, 100],
    ['to the right of a full turn that goes left', fullTurnLeft, 36, 100],
  ])('is right for a wheel %s', (_, steering, deg, time) => {
    expect(steeringTime(steering, deg)).toBeCloseTo(time, 9)
  })
})

describe('the clip time of a full turn', () => {
  // Keys 3.6 degrees and one second apart: 100 of them stop at 356.4 degrees, 101 make the whole 360
  const turning = (keys: number, way: number): NoseSteering => {
    const clip = Array.from({ length: keys }, (_, i) => [i, way * i * 3.6] as [number, number])
    const found = steering([steer('GEAR_STEER', 2, clip)])
    if (!found) throw new Error('no steering')
    return found
  }

  it.each<[number, string, number, number]>([
    [100, 'straight', 0, 0],
    [100, 'in the near half of the gap', -1, 0],
    [100, 'in the far half of the gap', -3, 99],
    [100, 'to the other side', -36, 90],
    [100, 'to the side the clip turns', 36, 10],
    [100, 'past the other end', -400, 0],
    [101, 'straight', 0, 0],
    [101, 'just to the other side', -1, 99.722],
    [101, 'a little to the other side', -3, 99.167],
    [101, 'to the other side', -36, 90],
    [101, 'to the side the clip turns', 36, 10],
    [101, 'past the other end', -400, 0],
  ])('of %d keys, for a wheel %s, whichever way the clip turns', (keys, _, deg, time) => {
    expect(steeringTime(turning(keys, 1), deg)).toBeCloseTo(time, 2)
    expect(steeringTime(turning(keys, -1), -deg)).toBeCloseTo(time, 2)
  })
})

describe('the names of nose wheel steering clips', () => {
  it.each(
    `custom_anim_C_WHEEL_LR c_wheel c_wheel_key GEAR_STEER GEAR_Steering center_gear_steer front_gear_steer nose_steer
    nose_steering custom_anim_GEAR_CENTER_STEER_ANGLE_03 GEAR_STEER_1 custom_anim_C_WHEEL_LR_0_12 Steering`.split(
      /\s+/,
    ),
  )('%s steers', (name) => {
    expect(isNoseSteeringClip(name)).toBe(true)
  })

  it.each([
    'STEER_GEAR_L',
    'STEER_GEAR_R',
    'c_tire_key',
    'c_wheel_spin',
    'l_gear_steer',
    'GEAR_STEER_L',
    'c_gear',
    'Steering_L',
  ])('%s does not', (name) => {
    expect(isNoseSteeringClip(name)).toBe(false)
  })
})
