// @vitest-environment node
/** Where the nose wheel of a model stands, by each of the three rules. Every model here is 40 m long. */
import { describe, expect, it } from 'vitest'
import {
  box,
  buildGlb1,
  buildGlb2,
  documentOf,
  type TestClip,
  type TestNode,
  turn,
} from '@/utils/gltf/glbBuilder.test-support'
import type { Gltf1Json } from '@/utils/gltf/gltf1Parts'
import { noseWheelAt } from '@/utils/gltf/noseWheel'
import { readNoseWheel } from '@/utils/gltf/noseWheelReader'
import type { NoseWheelData } from '@/utils/gltf/types'
import { aircraftModelHeading } from '@/utils/modelOrientation'

const FUSELAGE: TestNode = { name: 'fuselage', box: box([0, 2, 0], [4, 4, 40]) }
const MAIN_LEFT: TestNode = { name: 'main_l', box: box([-3, -1.5, 2], [0.5, 1, 1]) }
const MAIN_RIGHT: TestNode = { name: 'main_r', box: box([3, -1.5, 2], [0.5, 1, 1]) }

/** A clip that turns nodes one revolution about their axles */
const spin = (name: string, ...nodes: number[]): TestClip => ({
  name,
  channels: nodes.map((node) => ({
    node,
    path: 'rotation' as const,
    keys: [0, 90, 180, 270, 360].map((deg) => [deg / 360, turn([1, 0, 0], deg)] as [number, number[]]),
  })),
})

function read(nodes: TestNode[], clips: TestClip[] = []): NoseWheelData {
  const data = readNoseWheel('test.glb', documentOf(buildGlb2(nodes, clips)))
  if (!data) throw new Error('No nose wheel was read')
  return data
}

describe('rule 1, the node of a centre wheel clip', () => {
  const wheel = (z: number): TestNode => ({
    name: 'wheel',
    translation: [0, -1.5, z],
    box: box([0, 0, 0], [0.4, 1, 1]),
  })

  it.each([
    ['-Z', 0, -20, -16],
    ['+Z', 180, 20, 16],
  ])('finds the wheel of a nose on %s', (_, offset, tip, along) => {
    const nose = noseWheelAt(read([FUSELAGE, wheel(along)], [spin('c_tire_key', 1)]), offset)
    expect(nose).toMatchObject({ rule: 1, tip, wheel: { along, across: 0, up: -1.5 } })
  })

  it('takes the mean of two tyres', () => {
    const tyres: TestNode[] = [
      { name: 'tyre_l', translation: [-0.3, -1.5, -15.9], box: box([0, 0, 0], [0.2, 1, 1]) },
      { name: 'tyre_r', translation: [0.3, -1.5, -16.1], box: box([0, 0, 0], [0.2, 1, 1]) },
    ]
    const nose = noseWheelAt(read([FUSELAGE, ...tyres], [spin('GEAR_Center_Tire', 1, 2)]), 0)
    expect(nose.rule).toBe(1)
    expect(nose.wheel.along).toBeCloseTo(-16, 5)
    expect(nose.wheel.across).toBeCloseTo(0, 5)
  })

  it.each([undefined, 24])(
    'takes the wheel where the gear clip leaves it, with the gear down (stride %s)',
    (byteStride) => {
      const nodes: TestNode[] = [
        FUSELAGE,
        { name: 'leg', translation: [0, 0, -14], rotation: turn([1, 0, 0], 90), children: [2] },
        { name: 'wheel', translation: [0, -2, 0], box: box([0, 0, 0], [0.4, 1, 1]) },
      ]
      const gear: TestClip = {
        name: 'c_gear',
        byteStride,
        channels: [
          {
            node: 1,
            path: 'rotation',
            keys: [
              [0, turn([1, 0, 0], 90)],
              [3, turn([1, 0, 0], 0)],
            ],
          },
        ],
      }
      const { rule, wheel: found } = noseWheelAt(read(nodes, [gear, spin('c_tire', 2)]), 0)
      expect(rule).toBe(1)
      expect(found.along).toBeCloseTo(-14, 5)
      expect(found.up).toBeCloseTo(-2, 5)
    },
  )

  it('leaves out a centre wheel far aft', () => {
    const data = read([FUSELAGE, wheel(4)], [spin('c_tire', 1)])
    expect(noseWheelAt(data, 0).rule).toBe(3)
    expect(noseWheelAt(data, 180).rule).toBe(3)
  })

  it('leaves out a side wheel clip', () => {
    const data = read([FUSELAGE, { ...wheel(-16), translation: [-3, -1.5, -16] }], [spin('l_tire_key', 1)])
    expect(noseWheelAt(data, 0).rule).toBe(3)
  })

  it('keeps two nodes with one name apart', () => {
    const nodes = [FUSELAGE, { ...wheel(3), name: 'tyre' }, { ...wheel(-16), name: 'tyre' }]
    expect(noseWheelAt(read(nodes, [spin('c_tire', 2)]), 0)).toMatchObject({ rule: 1, wheel: { along: -16 } })
  })
})

describe('rule 2, the frontmost small part on the centreline that reaches the ground', () => {
  const noseWheel: TestNode = { name: 'nose_gear', box: box([0.1, -1.4, -16], [0.4, 1.2, 1]) }

  it('takes the wheel, not a tail skid, a main gear or a long belly', () => {
    const nodes = [
      FUSELAGE,
      { name: 'tail_skid', box: box([0, -1.7, 15], [0.2, 0.6, 0.5]) },
      { name: 'belly', box: box([0, -1.5, -17], [1, 1, 6]) },
      MAIN_LEFT,
      MAIN_RIGHT,
      { name: 'off_centre', box: box([0.8, -1.5, -18], [0.3, 1, 1]) },
      noseWheel,
    ]
    const nose = noseWheelAt(read(nodes), 0)
    expect(nose).toMatchObject({ rule: 2, tip: -20 })
    expect(nose.wheel.along).toBeCloseTo(-16, 5)
    expect(nose.wheel.across).toBeCloseTo(0.1, 5)
    expect(nose.wheel.up).toBeCloseTo(-1.4, 5)
  })

  it.each([
    { above: 0.26, rule: 2 },
    { above: 0.34, rule: 3 },
  ])('takes a nose tyre that ends $above m above the main ones by rule $rule', ({ above, rule }) => {
    const raised: TestNode = { name: 'nose_gear', box: box([0, -1.4 + above, -16], [0.4, 1.2, 1]) }
    expect(noseWheelAt(read([FUSELAGE, MAIN_LEFT, MAIN_RIGHT, raised]), 0).rule).toBe(rule)
  })

  it('leaves out a part that ends above the ground', () => {
    const antenna: TestNode = { name: 'antenna', box: box([0, -0.5, -18], [0.1, 1, 0.5]) }
    expect(noseWheelAt(read([FUSELAGE, antenna, MAIN_LEFT, MAIN_RIGHT, noseWheel]), 0).wheel.along).toBeCloseTo(-16, 5)
    expect(noseWheelAt(read([FUSELAGE, antenna, MAIN_LEFT, MAIN_RIGHT]), 0).rule).toBe(3)
  })
})

describe('rule 3, a share of the length', () => {
  it.each([
    [0, -20, -15.8],
    [180, 20, 15.8],
  ])('stands 10.5%% behind the tip on the centreline at the lowest point (offset %d)', (offset, tip, along) => {
    const nose = noseWheelAt(read([FUSELAGE, MAIN_LEFT, MAIN_RIGHT]), offset)
    expect(nose).toMatchObject({ rule: 3, tip, steering: null })
    expect(nose.wheel.along).toBeCloseTo(along, 5)
    expect(nose.wheel.across).toBeCloseTo(0, 5)
    expect(nose.wheel.up).toBeCloseTo(-2, 5)
  })
})

describe('the centreline', () => {
  type Size = [number, number, number]
  /** Turns a layout for a fuselage on Z into one on X */
  const onAxis = (axis: 'z' | 'x', center: Size, size: Size) =>
    axis === 'z' ? box(center, size) : box([center[2], center[1], center[0]], [size[2], size[1], size[0]])

  /** Parts beside the fuselage; every layout but the last moves the middle of the whole box off the fuselage's own */
  const layouts: [string, [Size, Size][], [Size, Size][]][] = [
    [
      'a wing stub on one side only',
      [
        [
          [0, 2, 0],
          [4, 4, 40],
        ],
      ],
      [
        [
          [8, 2, 0],
          [12, 0.5, 5],
        ],
      ],
    ],
    [
      'two long parts beside the fuselage',
      [
        [
          [0, 2, 0],
          [4, 4, 40],
        ],
      ],
      [
        [
          [-6, 2, 0],
          [1, 1, 39],
        ],
        [
          [6, 2, 0],
          [1, 1, 39],
        ],
        [
          [8, 2, 0],
          [2, 0.5, 5],
        ],
      ],
    ],
    [
      'a fuselage in a left and a right half',
      [
        [
          [-1, 2, 0],
          [2, 4, 40],
        ],
        [
          [1, 2, 0],
          [2, 4, 40],
        ],
      ],
      [
        [
          [3, 2, 0],
          [2, 0.5, 5],
        ],
      ],
    ],
    [
      'a pair of wings longer than each section of the fuselage',
      [
        [
          [0, 2, -13.35],
          [4, 4, 13.3],
        ],
        [
          [0, 2, 0],
          [4, 4, 13.3],
        ],
        [
          [0, 2, 13.35],
          [4, 4, 13.3],
        ],
      ],
      [
        [
          [-10, 2, 0],
          [15.8, 0.5, 15],
        ],
        [
          [10, 2, 0],
          [15.8, 0.5, 15],
        ],
      ],
    ],
  ]
  const cases = layouts.flatMap(([name, body, beside]) =>
    (
      [
        ['z', 0],
        ['z', 180],
        ['x', 90],
        ['x', 270],
      ] as const
    ).map(([axis, offset]) => [name, offset, axis, [...body, ...beside]] as const),
  )

  it.each(cases)('is the middle of the fuselage beside %s (offset %d)', (_, offset, axis, boxes) => {
    const nodes = boxes.map(([center, size]): TestNode => ({ box: onAxis(axis, center, size) }))
    const byShare = noseWheelAt(read([...nodes, { box: onAxis(axis, [3, -1.5, 2], [0.5, 1, 1]) }]), offset)
    expect(byShare.rule).toBe(3)
    expect(byShare.wheel.across).toBeCloseTo(0, 5)

    const along = 16 * byShare.direction
    const byPart = noseWheelAt(read([...nodes, { box: onAxis(axis, [0, -1.5, along], [0.4, 1, 1]) }]), offset)
    expect(byPart).toMatchObject({ rule: 2, wheel: { along } })
  })

  it('stays the middle of the box for a model in one part', () => {
    const nose = noseWheelAt(read([{ box: { min: [-3, 0, -20], max: [5, 4, 20] } }]), 0)
    expect(nose).toMatchObject({ rule: 3, wheel: { across: 1 } })
  })
})

describe('which end is the nose', () => {
  it.each([
    [90, -1],
    [270, 1],
    [-90, 1],
    [450, -1],
  ])('follows an offset of %d degrees for a fuselage on X', (offset, direction) => {
    const nodes = [
      { name: 'fuselage', box: box([0, 2, 0], [40, 4, 4]) },
      {
        name: 'wheel',
        translation: [16 * direction, -1.5, 0.2] as [number, number, number],
        box: box([0, 0, 0], [1, 1, 0.4]),
      },
    ]
    const nose = noseWheelAt(read(nodes, [spin('c_tire', 1)]), offset)
    expect(nose).toMatchObject({ rule: 1, axis: 'x', direction, tip: 20 * direction })
    expect(nose.wheel).toMatchObject({ along: 16 * direction, up: -1.5 })
    expect(nose.wheel.across).toBeCloseTo(0.2, 5)
  })

  it.each([0, 90, 180, 270])('is the end that leads when the model is drawn (offset %d)', (offset) => {
    const { axis, direction } = noseWheelAt(read([FUSELAGE]), offset)
    // glTF +Z faces 90 degrees clockwise of the model's heading, and glTF +X the heading itself
    const heading = (aircraftModelHeading(0, offset) * 180) / Math.PI
    const bearing = heading + (axis === 'z' ? 90 : 0) + (direction < 0 ? 180 : 0)
    expect(Math.cos((bearing * Math.PI) / 180)).toBeCloseTo(1, 9)
  })
})

describe('a glTF 1.0 file', () => {
  // The fuselage's own space has its length on X; the root's matrix turns that onto Z, the nose on -Z, and moves it
  const root = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 5, 1]
  const speck = { min: [60, 9, 9], max: [60.1, 9.1, 9] } as {
    min: [number, number, number]
    max: [number, number, number]
  }
  const file = buildGlb1(
    { root: { matrix: root, children: ['body'] }, body: { boxes: [box([0, 0, 0], [40, 4, 4]), speck] } },
    ['root'],
  )

  it('is measured through its node tree, without specks, and answers by rule 3', () => {
    const data = readNoseWheel('mods/old.glb', documentOf(file))
    if (!data) throw new Error('No nose wheel was read')
    const nose = noseWheelAt(data, 0)
    expect(nose).toMatchObject({ rule: 3, tip: -15, steering: null })
    expect(nose.wheel.along).toBeCloseTo(-10.8, 5)
    expect(nose.wheel.up).toBeCloseTo(-1, 5)
    expect(noseWheelAt(data, 180).tip).toBeCloseTo(25, 5)
  })

  it.each<[string, (json: Gltf1Json) => void]>([
    ['without a top-level scene, from the first of its scenes', (json) => delete json.scene],
    [
      'without any scene, from every root node',
      (json) => {
        delete json.scene
        delete json.scenes
      },
    ],
  ])('is read %s', (_, change) => {
    const document = documentOf(file)
    if (document.version !== 1) throw new Error('Not a glTF 1.0 file')
    change(document.json)
    const data = readNoseWheel('mods/old.glb', document)
    expect(data?.z.negative).toMatchObject({ rule: 3, tip: -15 })
    expect(data?.z.positive.tip).toBeCloseTo(25, 5)
  })

  it('does not take the row of a built-in file that only shares its name', () => {
    const data = readNoseWheel('https://host/api/mods/aircraft/x/b738.glb?v=2', documentOf(file))
    expect(data?.z.negative.rule).toBe(3)
  })
})
