import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILDING_LOOKUP_BUILD_BUDGET_MS } from '@/constants'
import { attachBuildingLookup, getTileFeatureStats, type LookupTextureFactory } from '@/utils/buildingBaseLookup'
import { FaceBuilder } from '@/utils/buildingFaces'
import { ENU, fakeContext, fakeModel, type Prism, prismGeometry } from '@/utils/buildingLookupFakes.test-support'
import {
  forgetHiddenParts,
  isInHiddenPart,
  resolveHiddenParts,
  setHiddenBuildingParts,
} from '@/utils/buildingPartHiding'
import { createBuildingStyle, setHiddenBuildings } from '@/utils/buildingStyle'

type Tags = Record<string, unknown>

/** Three buildings the tiles give one relation's tags: apart, in the middle, and a crescent round the middle one. */
const RELATION: Tags = { elementType: 'relation', elementId: 9077350 }
const [GARAGE, HEAD_HOUSE, CRESCENT, OTHER] = [0, 1, 2, 3]

function box(id: number, [x0, x1]: [number, number], [y0, y1]: [number, number], z: [number, number] = [0, 10]): Prism {
  const outer = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ] as const
  return { id, outer, z }
}

const SITE: readonly Prism[] = [
  box(GARAGE, [0, 20], [0, 20]),
  box(HEAD_HOUSE, [40, 60], [40, 60]),
  {
    id: CRESCENT,
    outer: [
      [30, 30],
      [70, 30],
      [70, 70],
      [62, 70],
      [62, 38],
      [38, 38],
      [38, 70],
      [30, 70],
    ],
    z: [0, 10],
  },
  box(OTHER, [45, 55], [45, 55], [10, 20]),
]
const SITE_TAGS: readonly Tags[] = [RELATION, RELATION, RELATION, { elementType: 'way', elementId: 7 }]

/** The latitude and longitude above or below a point of a frame, along the ellipsoid normal. */
function placeOf(point: readonly [number, number, number], frame: Cesium.Matrix4 = ENU): { lat: number; lon: number } {
  const world = Cesium.Matrix4.multiplyByPoint(frame, new Cesium.Cartesian3(...point), new Cesium.Cartesian3())
  const { latitude, longitude } = Cesium.Cartographic.fromCartesian(world)
  return { lat: Cesium.Math.toDegrees(latitude), lon: Cesium.Math.toDegrees(longitude) }
}

function partAt(x: number, y: number) {
  return { key: 'r9077350', ...placeOf([x, y, 0]) }
}

const IN_HEAD_HOUSE = partAt(50, 50)

function tileContent(tags: readonly Tags[], model: object = {}, reads: string[] = []): Cesium.Cesium3DTileContent {
  const features = tags.map((values) => ({
    getProperty: (name: string) => {
      reads.push(name)
      return values[name]
    },
  }))
  const content = { _model: model, featuresLength: tags.length, url: 'site.glb', applyStyle: vi.fn() }
  return { ...content, getFeature: (f: number) => features[f] } as unknown as Cesium.Cesium3DTileContent
}

/** The ids of a tile's features that are hidden. */
function hiddenIn(content: Cesium.Cesium3DTileContent): number[] {
  return Array.from({ length: content.featuresLength }, (_, f) => f).filter((f) => isInHiddenPart(content, f))
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  setHiddenBuildingParts([])
  setHiddenBuildings(new Set())
  vi.restoreAllMocks()
})

describe('resolveHiddenParts', () => {
  /** The features hidden for one wanted place among the prisms. */
  function found(part: { key: string; lat: number; lon: number }, prisms = SITE, tags = SITE_TAGS): number[] {
    const content = tileContent(tags)
    setHiddenBuildingParts([part])
    resolveHiddenParts(content, () => [prismGeometry(prisms)])
    return hiddenIn(content)
  }

  it('finds the one feature of three with one id that holds the place, whatever wraps it', () => {
    expect(found(IN_HEAD_HOUSE)).toEqual([HEAD_HOUSE])
    expect(found(partAt(34, 50))).toEqual([CRESCENT])
    expect(found(partAt(10, 10))).toEqual([GARAGE])
  })

  it('finds none for a place between the features, though the outline round them holds it', () => {
    expect(found(partAt(39, 50))).toEqual([])
    expect(found(partAt(25, 25))).toEqual([])
  })

  it('finds every feature of the id that holds the place', () => {
    const stacked = [box(0, [0, 20], [0, 20]), box(1, [5, 25], [0, 20], [10, 20])]
    expect(found(partAt(10, 10), stacked, [RELATION, RELATION])).toEqual([0, 1])
  })

  it('counts upward faces alone', () => {
    const content = tileContent([RELATION])
    setHiddenBuildingParts([partAt(10, 10)])
    resolveHiddenParts(content, () => [prismGeometry([box(0, [0, 20], [0, 20])], { roof: 'none', floor: true })])
    expect(hiddenIn(content)).toEqual([])
  })

  it("matches a building part by its parent's id or its own", () => {
    const part = { ...RELATION, 'part#elementType': 'way', 'part#elementId': 101 }
    const prisms = [box(0, [0, 20], [0, 20])]
    expect(found(partAt(10, 10), prisms, [part])).toEqual([0])
    expect(found({ ...partAt(10, 10), key: 'w101' }, prisms, [part])).toEqual([0])
    expect(found({ ...partAt(10, 10), key: 'w102' }, prisms, [part])).toEqual([])
  })

  it("finds one part by its parent's id and another by its own, both wanted at once", () => {
    const part = { ...RELATION, 'part#elementType': 'way', 'part#elementId': 101 }
    const content = tileContent([RELATION, part])
    setHiddenBuildingParts([partAt(10, 10), { ...partAt(50, 10), key: 'w101' }])
    resolveHiddenParts(content, () => [prismGeometry([box(0, [0, 20], [0, 20]), box(1, [40, 60], [0, 20])])])
    expect(hiddenIn(content)).toEqual([0, 1])

    const alone = tileContent([part])
    setHiddenBuildingParts([{ ...partAt(10, 10), key: 'w101' }, partAt(15, 15)])
    resolveHiddenParts(alone, () => [prismGeometry([box(0, [0, 20], [0, 20])])])
    setHiddenBuildingParts([partAt(15, 15)])
    expect(hiddenIn(alone)).toEqual([0])
    setHiddenBuildingParts([{ ...partAt(10, 10), key: 'w101' }])
    expect(hiddenIn(alone)).toEqual([0])
  })

  it('follows the ellipsoid normal down from a roof 1,650 m up, 0.5 m either side of its wall', () => {
    const frame = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(-104.67, 39.86, 0))
    const geometry = { ...prismGeometry([box(0, [0, 20], [0, 20], [1600, 1650])]), modelMatrix: frame }
    const foundAt = (y: number) => {
      const content = tileContent([RELATION])
      setHiddenBuildingParts([{ key: 'r9077350', ...placeOf([10, y, 1650], frame) }])
      resolveHiddenParts(content, () => [geometry])
      return hiddenIn(content)
    }
    expect([-0.5, 0.5, 19.5, 20.5].map(foundAt)).toEqual([[], [0], [0], []])
  })

  it('reads no geometry of a tile without the id, nor of a tile it has already read for the place', () => {
    const read = vi.fn(() => [prismGeometry(SITE)])
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    resolveHiddenParts(tileContent([{ elementType: 'way', elementId: 9077350 }]), read)
    expect(read).not.toHaveBeenCalled()

    const content = tileContent(SITE_TAGS)
    resolveHiddenParts(content, read)
    setHiddenBuildingParts([])
    expect(hiddenIn(content)).toEqual([])
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    resolveHiddenParts(content, read)
    expect(read).toHaveBeenCalledTimes(1)
    expect(hiddenIn(content)).toEqual([HEAD_HOUSE])
  })

  it('looks again after a read that failed, and after the tile was forgotten', () => {
    const content = tileContent(SITE_TAGS)
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    expect(resolveHiddenParts(content, () => undefined)).toBe(false)
    expect(hiddenIn(content)).toEqual([])
    expect(resolveHiddenParts(content, () => [prismGeometry(SITE)])).toBe(true)
    forgetHiddenParts(content)
    expect(hiddenIn(content)).toEqual([])
    expect(resolveHiddenParts(content, () => [prismGeometry(SITE)])).toBe(true)
  })
})

/** A clock that stands still, so a pass's budget never runs out. */
const STILL = () => 0

/** Attaches the lookup, its shape fallback off, to a fake tileset. */
function attach(now: () => number = STILL, createTexture: LookupTextureFactory = () => ({ destroy: () => {} })) {
  const fake = fakeContext()
  const tileset = { tileLoad: new Cesium.Event(), tileUnload: new Cesium.Event(), style: { name: 'building style' } }
  const scene = { postRender: new Cesium.Event(), context: fake.context, requestRender: vi.fn() }
  const detach = attachBuildingLookup(
    tileset as unknown as Cesium.Cesium3DTileset,
    scene as unknown as Cesium.Scene,
    createTexture,
    () => false,
    now,
  )
  const siteTile = (prisms = SITE, tags = SITE_TAGS) => ({
    content: tileContent(tags, fakeModel(fake, prismGeometry(prisms))),
  })
  const load = (tile = siteTile()) => {
    tileset.tileLoad.raiseEvent(tile)
    return tile
  }
  return { fake, tileset, scene, detach, siteTile, load, render: () => scene.postRender.raiseEvent() }
}

function restylesOf({ content }: { content: Cesium.Cesium3DTileContent }): number {
  return (content as unknown as { applyStyle: ReturnType<typeof vi.fn> }).applyStyle.mock.calls.length
}

describe('hidden parts in the building lookup', () => {
  it('finds the part as it builds a tile and restyles the tile, with the shape fallback off', () => {
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    const { load, render } = attach()
    const tile = load()
    expect(hiddenIn(tile.content)).toEqual([])
    render()
    expect(hiddenIn(tile.content)).toEqual([HEAD_HOUSE])
    expect(restylesOf(tile)).toBe(1)
  })

  it.each(['face step', 'texture publish'])('restyles a tile whose %s fails after the part was found', (stage) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fail = () => {
      throw new Error('no facade')
    }
    if (stage === 'face step') vi.spyOn(FaceBuilder.prototype, 'step').mockImplementation(fail)
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    const { load, render, scene } = attach(STILL, stage === 'texture publish' ? fail : undefined)
    const tile = load()
    render()
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(hiddenIn(tile.content)).toEqual([HEAD_HOUSE])
    expect(restylesOf(tile)).toBe(1)
    expect(scene.requestRender).toHaveBeenCalledTimes(1)
    render()
    expect(restylesOf(tile)).toBe(1)
  })

  it('builds the facades of a tile in which the search for parts fails, logs it and draws the building', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    const { load, render, siteTile } = attach()
    const tile = siteTile()
    const { getFeature } = tile.content
    // The facade build never reads a feature's elementType; the search does.
    Object.assign(tile.content, {
      getFeature: (f: number) => ({
        getProperty: (name: string) => {
          if (name === 'elementType') throw new Error('no such property')
          return getFeature(f).getProperty(name)
        },
      }),
    })
    load(tile)
    render()
    expect(getTileFeatureStats(tile.content)?.faceCount[HEAD_HOUSE]).toBe(4)
    expect(hiddenIn(tile.content)).toEqual([])
    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0][0])).toContain('looking for building parts to hide failed for tile site.glb')
  })

  it('finds a part wanted after its tile was built, restyling that tile alone, and rests', () => {
    const { load, render, scene, siteTile } = attach()
    const tile = load()
    const other = load(siteTile([box(0, [0, 20], [0, 20])], [{ elementType: 'way', elementId: 7 }]))
    render()
    expect(restylesOf(tile)).toBe(0)
    scene.requestRender.mockClear()

    setHiddenBuildingParts([IN_HEAD_HOUSE])
    render()

    expect(hiddenIn(tile.content)).toEqual([HEAD_HOUSE])
    expect([restylesOf(tile), restylesOf(other)]).toEqual([1, 0])
    expect(scene.requestRender).toHaveBeenCalledTimes(1)
    render()
    expect(scene.requestRender).toHaveBeenCalledTimes(1)
  })

  it('finds a part wanted while its tile was being built', () => {
    let time = 0
    const { load, render } = attach(() => {
      time += (BUILDING_LOOKUP_BUILD_BUDGET_MS + 1) / 2
      return time
    })
    const tile = load()
    render()
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    render()
    expect(hiddenIn(tile.content)).toEqual([HEAD_HOUSE])
  })

  it('reads built tiles again within the budget of a frame, asking for the next', () => {
    let step = 0
    let time = 0
    const { load, render, scene } = attach(() => {
      time += step
      return time
    })
    const tiles = [load(), load()]
    render()
    scene.requestRender.mockClear()
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    // Each pass reads the clock once as it starts and once before each tile, so one tile fits.
    step = (BUILDING_LOOKUP_BUILD_BUDGET_MS + 1) / 2
    render()
    expect(tiles.map(({ content }) => hiddenIn(content))).toEqual([[HEAD_HOUSE], []])
    expect(scene.requestRender).toHaveBeenCalledTimes(1)
    render()
    expect(tiles.map(({ content }) => hiddenIn(content))).toEqual([[HEAD_HOUSE], [HEAD_HOUSE]])
  })

  it('forgets a tile that unloads and finds the part again when it loads again', () => {
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    const { load, render, siteTile, tileset } = attach()
    const tile = load()
    render()
    const before = tile.content
    tileset.tileUnload.raiseEvent(tile)
    expect(hiddenIn(before)).toEqual([])

    tile.content = siteTile().content
    load(tile)
    expect(hiddenIn(tile.content)).toEqual([])
    render()
    expect(hiddenIn(tile.content)).toEqual([HEAD_HOUSE])
  })

  it('forgets every tile of a tileset that is replaced and finds the part in the new one', () => {
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    const old = attach()
    const oldTile = old.load()
    old.render()
    old.detach()
    expect(hiddenIn(oldTile.content)).toEqual([])

    const next = attach()
    const tile = next.load()
    next.render()
    expect(hiddenIn(tile.content)).toEqual([HEAD_HOUSE])
  })

  it('shows the part again once the airport changed, and hides the one the next airport names', () => {
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    const { load, render } = attach()
    const tile = load()
    render()
    setHiddenBuildingParts([])
    expect(hiddenIn(tile.content)).toEqual([])
    setHiddenBuildingParts([partAt(10, 10)])
    render()
    expect(hiddenIn(tile.content)).toEqual([GARAGE])
  })

  it('warns once, naming the building, for a place in none of its features, and hides nothing', () => {
    const { load, render } = attach()
    const nowhere = partAt(39, 41)
    setHiddenBuildingParts([nowhere])
    const tiles = [load(), load()]
    render()
    setHiddenBuildingParts([{ ...nowhere }])
    render()
    expect(tiles.flatMap(({ content }) => hiddenIn(content))).toEqual([])
    expect(console.warn).toHaveBeenCalledTimes(1)
    expect(String(vi.mocked(console.warn).mock.calls[0][0])).toContain('relation/9077350')
  })

  it('warns of nothing while another tile holds the feature under the place, or no tile has the id', () => {
    const { load, render, siteTile } = attach()
    setHiddenBuildingParts([partAt(51, 51), { ...partAt(51, 51), key: 'w404' }])
    load(siteTile([box(0, [0, 20], [0, 20])], [RELATION]))
    load()
    render()
    expect(console.warn).not.toHaveBeenCalled()
  })
})

describe('hidden parts in the building style', () => {
  const style = createBuildingStyle()
  const shows = (content: Cesium.Cesium3DTileContent) =>
    Array.from({ length: content.featuresLength }, (_, featureId) => {
      const feature = { ...content.getFeature(featureId), content, featureId }
      return style.show.evaluate(feature as unknown as Cesium.Cesium3DTileFeature)
    })

  it('hides the feature under the place alone, and nothing in a tile that was not read yet', () => {
    const reads: string[] = []
    const content = tileContent(SITE_TAGS, {}, reads)
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    expect(shows(content)).toEqual([true, true, true, true])
    resolveHiddenParts(content, () => [prismGeometry(SITE)])
    reads.length = 0
    expect(shows(content)).toEqual([true, false, true, true])
    expect(reads).toEqual([])
  })

  it('hides a part beside the buildings hidden whole', () => {
    const content = tileContent(SITE_TAGS)
    setHiddenBuildings(new Set(['w7']))
    setHiddenBuildingParts([IN_HEAD_HOUSE])
    resolveHiddenParts(content, () => [prismGeometry(SITE)])
    expect(shows(content)).toEqual([true, false, true, false])
  })
})
