// @vitest-environment node
/**
 * The nose wheel the tug is placed by and the matrices its model is drawn with, held to the drawn aircraft's own matrix
 * and to the two model files.
 */
import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { BUILTIN_NOSE_WHEELS } from '@/constants/builtinNoseWheels'
import type { ModelPlacement } from '@/utils/aircraft/modelPool'
import type { TugKind } from '@/utils/aircraft/pushbackTug'
import { noseWheelAt } from '@/utils/gltf/noseWheel'
import type { FuselagePoint, NoseWheelData } from '@/utils/gltf/types'
import { aircraftModelHeading } from '@/utils/modelOrientation'
import { createNodePoses, nodePoses, noseOf, TUG_MOVING_NODES, type TugNode, tugModelMatrix } from '@/utils/tugModel'
import type { TugNose, TugPlacement, TugPose } from '@/utils/tugPlacement'

const fs = (await import(`node:${'fs'}`)) as { readFileSync(path: URL): Uint8Array }

type Vec3 = [number, number, number]

const RAD = Math.PI / 180
const POSE: TugPose = { latitude: 37.72, longitude: -122.22, heading: 130 }
const HEIGHT_M = 4

/** The model frame of a glTF model in Cesium: +Z ahead along X, +X along Y, +Y up */
const toModelFrame = ([x, y, z]: Vec3) => new Cesium.Cartesian3(z, x, y)

/** A glTF point drawn with a model matrix, in metres east, north and up of the pose's reference point */
function drawnAt(matrix: Cesium.Matrix4, point: Vec3): Vec3 {
  const world = Cesium.Matrix4.multiplyByPoint(matrix, toModelFrame(point), new Cesium.Cartesian3())
  const reference = Cesium.Cartesian3.fromDegrees(POSE.longitude, POSE.latitude, HEIGHT_M)
  const toLocal = Cesium.Matrix4.inverseTransformation(
    Cesium.Transforms.eastNorthUpToFixedFrame(reference),
    new Cesium.Matrix4(),
  )
  const local = Cesium.Matrix4.multiplyByPoint(toLocal, world, new Cesium.Cartesian3())
  return [local.x, local.y, local.z]
}

function expectPoint(point: number[], expected: number[], digits = 5) {
  expected.forEach((value, i) => {
    expect(point[i]).toBeCloseTo(value, digits)
  })
}

/** The ends of a fuselage on one axis with the nose wheel given at each, and nothing known on the other axis */
function noseData(
  axis: 'x' | 'z',
  negative: [number, FuselagePoint],
  positive: [number, FuselagePoint],
): NoseWheelData {
  const end = ([tip, wheel]: [number, FuselagePoint]) => ({ tip, wheel, rule: 1 as const })
  const none = { along: Number.NaN, across: Number.NaN, up: Number.NaN }
  const unknown = { negative: end([Number.NaN, none]), positive: end([Number.NaN, none]) }
  const known = { negative: end(negative), positive: end(positive) }
  return { x: axis === 'x' ? known : unknown, z: axis === 'z' ? known : unknown, steering: null }
}

/** The converted B738 of FSLTL, whose nose is on +Z, as its file was read */
const B738 = noseData(
  'z',
  [-22.628, { along: -18.453, across: 0, up: -2.463 }],
  [17.133, { along: 12.963, across: 0.052, up: -1.924 }],
)

const blankNose = (): TugNose => ({ aheadM: 0, rightM: 0, tipAheadM: 0, rule: 'table' })

describe('the nose wheel in metres', () => {
  it('is 12.96 m ahead on a converted B738, 4.17 m behind the tip, and left of the middle by its offset', () => {
    const nose = noseOf(B738, { rotationOffset: 180, scale: { x: 1, y: 1, z: 1 } }, blankNose())
    expect(nose.aheadM).toBeCloseTo(12.963, 9)
    expect(nose.tipAheadM).toBeCloseTo(4.17, 9)
    expect(nose.rightM).toBeCloseTo(-0.052, 9)
  })

  it('is ahead on a built-in B738, whose nose is on -Z, and right of the middle by its offset', () => {
    const row = BUILTIN_NOSE_WHEELS['b738.glb'] ?? expect.fail('no row')
    const data = noseData('z', [row.noseZ, row.wheel], [row.tailZ, row.wheel])
    const nose = noseOf(data, { rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } }, blankNose())
    expect(nose.aheadM).toBeCloseTo(15.766, 9)
    expect(nose.tipAheadM).toBeCloseTo(4.085, 9)
    expect(nose.rightM).toBeCloseTo(0.074, 9)
  })

  it('takes the length by scale.x and the offset by scale.y for a nose on Z, and the other way round on X', () => {
    const scale = { x: 2, y: 3, z: 5 }
    const ends: Parameters<typeof noseData> = [
      'x',
      [-20, { along: -16, across: 0.5, up: 0 }],
      [20, { along: 16, across: 0.5, up: 0 }],
    ]
    const onZ = noseOf(noseData('z', ends[1], ends[2]), { rotationOffset: 180, scale }, blankNose())
    expect(onZ).toEqual({ aheadM: 32, rightM: -1.5, tipAheadM: 8, rule: 1 })
    const onX = noseOf(noseData(...ends), { rotationOffset: 270, scale }, blankNose())
    expect(onX).toEqual({ aheadM: 48, rightM: 1, tipAheadM: 12, rule: 1 })
  })

  it.each([0, 90, 180, 270])(
    'is where the aircraft is drawn with its nose wheel, at an offset of %s degrees',
    (offset) => {
      const wheelAt = (along: number): FuselagePoint => ({ along, across: 0.5, up: 0 })
      const axis = offset % 180 === 0 ? 'z' : 'x'
      const data = noseData(axis, [-20, wheelAt(-16)], [20, wheelAt(16)])
      const placement: ModelPlacement = { rotationOffset: offset, scale: { x: 1.1, y: 0.9, z: 1 } }
      const hpr = new Cesium.HeadingPitchRoll(aircraftModelHeading(POSE.heading, offset), 0, 0)
      const reference = Cesium.Cartesian3.fromDegrees(POSE.longitude, POSE.latitude, HEIGHT_M)
      const matrix = Cesium.Transforms.headingPitchRollToFixedFrame(reference, hpr)
      const { x, y, z } = placement.scale
      Cesium.Matrix4.multiply(matrix, Cesium.Matrix4.fromScale(new Cesium.Cartesian3(x, y, z)), matrix)
      const { along } = noseWheelAt(data, offset).wheel
      const [east, north] = drawnAt(matrix, axis === 'z' ? [0.5, 0, along] : [along, 0, 0.5])
      const [sin, cos] = [Math.sin(POSE.heading * RAD), Math.cos(POSE.heading * RAD)]
      const nose = noseOf(data, placement, blankNose())
      expect(nose.aheadM).toBeCloseTo(east * sin + north * cos, 5)
      expect(nose.rightM).toBeCloseTo(east * cos - north * sin, 5)
    },
  )
})

function placement(extra: Partial<TugPlacement> = {}): TugPlacement {
  return {
    origin: { eastM: 0, northM: 0 },
    pin: { eastM: 0, northM: 4.5 },
    tugHeading: 0,
    barHeading: 0,
    barLengthM: 4.5,
    gateOpenDeg: 0,
    rolledM: 0,
    noseWheelDeg: 0,
    opacity: 1,
    ...extra,
  }
}

const low = (extra: Partial<TugPlacement> = {}) => placement({ barHeading: null, barLengthM: null, ...extra })

/** A point of a node as it was in the file, moved by the node's matrix, as glTF x, y and z */
function moved(kind: TugKind, at: TugPlacement, node: TugNode, point: Vec3): Vec3 {
  const matrix = nodePoses(kind, at, createNodePoses())[node]
  const { x, y, z } = Cesium.Matrix4.multiplyByPoint(matrix, new Cesium.Cartesian3(...point), new Cesium.Cartesian3())
  return [x, y, z]
}

describe('the nodes of the tow-bar tug', () => {
  it('all keep the identity at the bar of the file with both headings equal', () => {
    const poses = nodePoses('towBar', placement({ tugHeading: 77, barHeading: 77 }), createNodePoses())
    for (const node of TUG_MOVING_NODES.towBar) {
      expect(Cesium.Matrix4.equalsEpsilon(poses[node], Cesium.Matrix4.IDENTITY, 1e-12), node).toBe(true)
    }
  })

  it.each([2.6, 6.3])('put the pin at the end of a bar of %s m, with the tube from head to eye', (barLengthM) => {
    const at = placement({ barLengthM })
    expectPoint(moved('towBar', at, 'tug', [4.5, 0, 0]), [barLengthM, 0, 0], 9)
    expectPoint(moved('towBar', at, 'bar_eye', [4.5, 0.36, 0]), [barLengthM, 0.36, 0], 9)
    // The tube keeps its start, and its end keeps its distance from the eye
    expectPoint(moved('towBar', at, 'bar_tube', [0.8, 0.36, 0.07]), [0.8, 0.36, 0.07], 9)
    expectPoint(moved('towBar', at, 'bar_tube', [4.1, 0.36, 0.07]), [barLengthM - 0.4, 0.36, 0.07], 9)
  })

  it('turn the tug about the pin, clockwise from above for a greater heading, with its wheels under it', () => {
    const at = placement({ barLengthM: 5, barHeading: 350, tugHeading: 20 })
    const [sin, cos] = [Math.sin(30 * RAD), Math.cos(30 * RAD)]
    expectPoint(moved('towBar', at, 'tug', [4.5, 0, 0]), [5, 0, 0], 9)
    // Right of +X, which is clockwise, is glTF +Z
    expectPoint(moved('towBar', at, 'tug', [6.5, 0, 0]), [5 + 2 * cos, 0, 2 * sin], 9)
    for (const [node, axle] of [
      ['wheels_front', 6.05],
      ['wheels_rear', 8.05],
    ] as const) {
      const ofTug = moved('towBar', at, 'tug', [axle, 0.38, 0.9])
      expectPoint(moved('towBar', { ...at, rolledM: -3.3 }, node, [axle, 0.38, 0.9]), ofTug, 9)
    }
  })

  it('refuse a placement without a bar', () => {
    expect(() => nodePoses('towBar', low(), createNodePoses())).toThrow('no tow bar')
  })
})

describe('the nodes of the low tug', () => {
  it('all keep the identity with the gates closed', () => {
    const poses = nodePoses('towbarless', low({ tugHeading: 77 }), createNodePoses())
    for (const node of TUG_MOVING_NODES.towbarless) {
      expect(Cesium.Matrix4.equalsEpsilon(poses[node], Cesium.Matrix4.IDENTITY, 1e-12), node).toBe(true)
    }
  })

  it('point the opened gates outward to -X, each from its own hinge', () => {
    const at = low({ gateOpenDeg: 90 })
    expectPoint(moved('towbarless', at, 'gate_left', [-0.7, 0.42, -1.12]), [-0.7, 0.42, -1.12], 9)
    expectPoint(moved('towbarless', at, 'gate_left', [-0.7, 0.42, -0.04]), [-1.78, 0.42, -1.12], 9)
    expectPoint(moved('towbarless', at, 'gate_right', [-0.7, 0.42, 1.12]), [-0.7, 0.42, 1.12], 9)
    expectPoint(moved('towbarless', at, 'gate_right', [-0.7, 0.42, 0.04]), [-1.78, 0.42, 1.12], 9)
  })
})

describe('the wheels', () => {
  const rows = [
    ['towBar', 'wheels_front', 6.05, 0.38],
    ['towBar', 'wheels_rear', 8.05, 0.38],
    ['towbarless', 'wheels_front', 5.84, 0.53],
    ['towbarless', 'wheels_rear', 0.34, 0.53],
  ] as const

  it.each(rows)('of the %s tug, %s, make a quarter turn in a quarter of their girth', (kind, node, axle, radius) => {
    const at = (rolledM: number) => ({ ...(kind === 'towBar' ? placement() : low()), rolledM })
    const quarter = (Math.PI / 2) * radius
    const top: Vec3 = [axle, 2 * radius, 0.9]
    // Rolling away from the aircraft takes the top of the wheel to +X, and pushing to -X
    expectPoint(moved(kind, at(quarter), node, top), [axle + radius, radius, 0.9], 9)
    expectPoint(moved(kind, at(-quarter), node, top), [axle - radius, radius, 0.9], 9)
    expectPoint(moved(kind, at(4 * quarter), node, top), top, 9)
  })
})

interface FileNode {
  name: string
  min: Vec3
  max: Vec3
  hasTransform: boolean
  isRoot: boolean
}

/** The nodes of a tug's file with the bounds of their shapes */
function fileNodes(file: string): FileNode[] {
  const glb = fs.readFileSync(new URL(`../public/${file}`, import.meta.url))
  const jsonLength = new DataView(glb.buffer, glb.byteOffset, glb.byteLength).getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength)))
  const roots: number[] = json.scenes[json.scene ?? 0].nodes
  return json.nodes.map((node: Record<string, unknown> & { name: string; mesh: number }, index: number) => {
    const primitives: { attributes: { POSITION: number } }[] = json.meshes[node.mesh].primitives
    const bounds = primitives.map(({ attributes }) => json.accessors[attributes.POSITION] as { min: Vec3; max: Vec3 })
    const outermost = (pick: 'min' | 'max') =>
      [0, 1, 2].map((i) => Math[pick](...bounds.map((b) => b[pick][i]))) as Vec3
    const hasTransform = ['matrix', 'translation', 'rotation', 'scale'].some((key) => key in node)
    return {
      name: node.name,
      min: outermost('min'),
      max: outermost('max'),
      hasTransform,
      isRoot: roots.includes(index),
    }
  })
}

describe('the model files', () => {
  const towBar = fileNodes('tug-towbar.glb')
  const towbarless = fileNodes('tug-towbarless.glb')
  const nodeOf = (nodes: FileNode[], name: string) =>
    nodes.find((node) => node.name === name) ?? expect.fail(`no node ${name}`)
  const middle = ({ min, max }: FileNode) => min.map((value, i) => (value + max[i]) / 2)

  it('have the nodes that move, and the one that stays, at the root without a transform', () => {
    const names = (nodes: FileNode[]) => nodes.map(({ name }) => name).sort()
    expect(names(towBar)).toEqual([...TUG_MOVING_NODES.towBar, 'bar_head'].sort())
    expect(names(towbarless)).toEqual([...TUG_MOVING_NODES.towbarless, 'tug'].sort())
    for (const node of [...towBar, ...towbarless]) expect(node).toMatchObject({ hasTransform: false, isRoot: true })
  })

  it('have each axle where the wheels are turned about', () => {
    for (const [kind, nodes] of [
      ['towBar', towBar],
      ['towbarless', towbarless],
    ] as const) {
      for (const name of ['wheels_front', 'wheels_rear'] as const) {
        const axle = middle(nodeOf(nodes, name)) as Vec3
        const at = { ...(kind === 'towBar' ? placement() : low()), rolledM: 0.7 }
        expectPoint(moved(kind, at, name, axle), axle, 2)
      }
    }
  })

  it.each([2.6, 4.5, 6.3])('keep both ends of the tube inside neck and sleeve with a bar of %s m', (barLengthM) => {
    const at = placement({ barLengthM })
    const [head, tube, eye] = ['bar_head', 'bar_tube', 'bar_eye'].map((name) => nodeOf(towBar, name))
    expect(moved('towBar', at, 'bar_tube', tube.min)[0]).toBeLessThan(head.max[0])
    expect(moved('towBar', at, 'bar_tube', tube.max)[0]).toBeGreaterThan(moved('towBar', at, 'bar_eye', eye.min)[0])
  })

  it('have the eye of the bar round the pin', () => {
    const eye = nodeOf(towBar, 'bar_eye')
    // The ring is 0.18 m across
    expect(moved('towBar', placement({ barLengthM: 6.3 }), 'bar_eye', eye.max)[0]).toBeCloseTo(6.3 + 0.09, 2)
  })

  it('leave a lane of 2.10 m between the opened gates', () => {
    const at = low({ gateOpenDeg: 90 })
    for (const [name, side] of [
      ['gate_left', -1],
      ['gate_right', 1],
    ] as const) {
      const { min, max } = nodeOf(towbarless, name)
      const corners = [moved('towbarless', at, name, min), moved('towbarless', at, name, max)]
      for (const [x, , z] of corners) {
        expect(z * side).toBeGreaterThanOrEqual(1.05)
        expect(x).toBeLessThan(-0.6)
      }
      expect(Math.min(...corners.map(([x]) => x))).toBeLessThan(-1.7)
    }
  })
})

describe('the model matrix', () => {
  const origin = { eastM: 12, northM: -7 }

  it('stands the hitch at the origin with +X along the bar', () => {
    const at = placement({ origin, barHeading: 130, tugHeading: 150 })
    const matrix = tugModelMatrix(at, POSE, HEIGHT_M, new Cesium.Matrix4())
    expectPoint(drawnAt(matrix, [0, 0, 0]), [12, -7, 0])
    expectPoint(drawnAt(matrix, [10, 2, 0]), [12 + 10 * Math.sin(130 * RAD), -7 + 10 * Math.cos(130 * RAD), 2])
    // glTF +Z is right of +X
    expectPoint(drawnAt(matrix, [0, 0, 3]), [12 + 3 * Math.cos(130 * RAD), -7 - 3 * Math.sin(130 * RAD), 0])
  })

  it('points +X along the low tug', () => {
    const matrix = tugModelMatrix(low({ origin, tugHeading: 220 }), POSE, HEIGHT_M, new Cesium.Matrix4())
    expectPoint(drawnAt(matrix, [10, 0, 0]), [12 + 10 * Math.sin(220 * RAD), -7 + 10 * Math.cos(220 * RAD), 0])
  })

  it('stands the tow-bar tug at the placed pin along its own heading', () => {
    const [sin, cos] = [Math.sin(130 * RAD), Math.cos(130 * RAD)]
    const pin = { eastM: 12 + 5 * sin, northM: -7 + 5 * cos }
    const at = placement({ origin, pin, barHeading: 130, tugHeading: 150, barLengthM: 5 })
    const matrix = tugModelMatrix(at, POSE, HEIGHT_M, new Cesium.Matrix4())
    const drawn = (x: number) => drawnAt(matrix, moved('towBar', at, 'tug', [x, 0, 0]))
    expectPoint(drawn(4.5), [pin.eastM, pin.northM, 0])
    expectPoint(drawn(8.5), [pin.eastM + 4 * Math.sin(150 * RAD), pin.northM + 4 * Math.cos(150 * RAD), 0])
  })
})

it('writes every answer into the objects passed in', () => {
  const [nose, poses, matrix] = [blankNose(), createNodePoses(), new Cesium.Matrix4()]
  const matrices = { ...poses }
  expect(noseOf(B738, { rotationOffset: 180, scale: { x: 1, y: 1, z: 1 } }, nose)).toBe(nose)
  expect(nodePoses('towBar', placement({ barLengthM: 3 }), poses)).toBe(poses)
  for (const node of TUG_MOVING_NODES.towBar) expect(poses[node]).toBe(matrices[node])
  expect(tugModelMatrix(placement(), POSE, HEIGHT_M, matrix)).toBe(matrix)
})
