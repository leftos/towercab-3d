import * as Cesium from 'cesium'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AerodromeService } from '@/services/AerodromeService'
import type { AerodromeRing, BuildingTypeLookup } from '@/types'
import { fenceArea } from '@/utils/airportBuildingTyping'
import { attachBuildingLookup, featureHash } from '@/utils/buildingBaseLookup'
import { BOX_TRIANGLES, type FakeContext, fakeContext, fakeModel } from '@/utils/buildingLookupFakes.test-support'
import {
  applyBuildingStyle,
  createBuildingStyle,
  decodePackedColour,
  FacadeClass,
  FenceSide,
  PACK_CHANNEL_MIN,
  PACK_CODE_MAX,
  PACK_HASH_STATES,
  PACK_HEIGHT_STEP_M,
  type PackedBuilding,
  setBuildingTypeLookup,
  setHiddenBuildings,
  setShapeFallbackArea,
} from '@/utils/buildingStyle'
import { elementKey } from '@/utils/buildingTags'

/** A batch-table cell: a column can hold null or '' where a building lacks the tag. */
type Tags = Record<string, string | number | null>

/** A tile feature as the style evaluator sees it: properties only, with every read counted. */
function stubFeature(tags: Tags, reads: Map<string, number> = new Map()) {
  const read = (name: string) => {
    reads.set(name, (reads.get(name) ?? 0) + 1)
    return tags[name]
  }
  return { getPropertyInherited: read, getProperty: read }
}

const style = createBuildingStyle()

/** Evaluates the style's colour on a stub feature and returns it as 0-255 channels plus alpha. */
function evaluate(tags: Tags, reads?: Map<string, number>): { rgb: [number, number, number]; alpha: number } {
  const feature = stubFeature(tags, reads) as unknown as Cesium.Cesium3DTileFeature
  const colour = (style.color as Cesium.StyleExpression).evaluateColor(feature, new Cesium.Color())
  return {
    rgb: [Math.round(colour.red * 255), Math.round(colour.green * 255), Math.round(colour.blue * 255)],
    alpha: colour.alpha,
  }
}

function packed(tags: Tags): PackedBuilding {
  return decodePackedColour(evaluate(tags).rgb)
}

const AT_KSFO = { 'cesium#latitude': 37.61568, 'cesium#longitude': -122.38905 }

describe('createBuildingStyle class', () => {
  it.each([
    [{ building: 'parking' }, FacadeClass.GARAGE],
    [{ building: 'yes', amenity: 'parking' }, FacadeClass.GARAGE],
    [{ building: 'yes', amenity: 'parking', parking: 'multi-storey' }, FacadeClass.GARAGE],
    [{ building: 'yes', parking: 'multi-storey' }, FacadeClass.GARAGE],
    [{ building: 'staircase' }, FacadeClass.GARAGE],
    [{ building: 'garage' }, FacadeClass.PLAIN],
    [{ building: 'garages' }, FacadeClass.PLAIN],
    [{ building: 'shed' }, FacadeClass.PLAIN],
    [{ building: 'carport' }, FacadeClass.CARPORT],
    [{ building: 'hangar' }, FacadeClass.HANGAR],
    [{ building: 'industrial' }, FacadeClass.HANGAR],
    [{ building: 'warehouse' }, FacadeClass.WAREHOUSE],
    [{ building: 'house' }, FacadeClass.HOUSE],
    [{ building: 'apartments' }, FacadeClass.GENERIC],
    [{ building: 'detached' }, FacadeClass.HOUSE],
    [{ building: 'office' }, FacadeClass.OFFICE],
    [{ building: 'commercial' }, FacadeClass.OFFICE],
    [{ building: 'school' }, FacadeClass.CIVIC],
    [{ building: 'government' }, FacadeClass.CIVIC],
    [{ building: 'yes', amenity: 'library' }, FacadeClass.CIVIC],
    [{ building: 'college' }, FacadeClass.OFFICE],
    [{ building: 'civic', amenity: 'parking' }, FacadeClass.GARAGE],
    [{ building: 'hotel' }, FacadeClass.HOTEL],
    [{ building: 'motel' }, FacadeClass.HOTEL],
    [{ building: 'yes', tourism: 'hotel' }, FacadeClass.HOTEL],
    [{ building: 'yes', tourism: 'motel' }, FacadeClass.HOTEL],
    [{ building: 'fire_station' }, FacadeClass.FIRE_STATION],
    [{ building: 'yes', amenity: 'fire_station' }, FacadeClass.FIRE_STATION],
    [{ building: 'retail' }, FacadeClass.RETAIL],
    [{ building: 'supermarket' }, FacadeClass.RETAIL],
    [{ building: 'storage_tank' }, FacadeClass.TANK],
    [{ building: 'yes', man_made: 'storage_tank' }, FacadeClass.TANK],
    [{ building: 'static_caravan' }, FacadeClass.CARAVAN],
    [{ building: 'roof' }, FacadeClass.CANOPY],
    [{ building: 'canopy' }, FacadeClass.CANOPY],
    [{ building: 'terminal' }, FacadeClass.TERMINAL],
    [{ building: 'transportation', aeroway: 'terminal' }, FacadeClass.TERMINAL],
    [{ building: 'bridge' }, FacadeClass.BRIDGE],
    [{ building: 'yes', aeroway: 'terminal' }, FacadeClass.TERMINAL],
    [{ building: 'yes', aeroway: 'tower' }, FacadeClass.TOWER],
    [{ building: 'yes', aeroway: 'control_tower' }, FacadeClass.TOWER],
    [{ building: 'control_tower' }, FacadeClass.TOWER],
    [{ building: 'yes', service: 'aircraft_control' }, FacadeClass.TOWER],
    [{ building: 'yes', 'tower:type': 'aircraft_control' }, FacadeClass.TOWER],
    [{ building: 'yes', 'tower:type': 'air_traffic_control' }, FacadeClass.TOWER],
    [{ building: 'yes', 'tower:type': 'airport_control' }, FacadeClass.TOWER],
    [{ building: 'yes', man_made: 'tower', 'tower:type': 'observation' }, FacadeClass.GENERIC],
    [{ building: 'tower_shaft' }, FacadeClass.TOWER_SHAFT],
    [{ building: 'yes' }, FacadeClass.GENERIC],
    [{ building: null }, FacadeClass.GENERIC],
    [{}, FacadeClass.GENERIC],
  ])('classes %o as %i', (tags, expected) => {
    expect(packed({ ...AT_KSFO, ...tags }).facadeClass).toBe(expected)
  })

  it('lets an earlier class win when tags name two', () => {
    expect(packed({ building: 'terminal', service: 'aircraft_control' }).facadeClass).toBe(FacadeClass.TOWER)
    expect(packed({ building: 'control_tower', aeroway: 'terminal' }).facadeClass).toBe(FacadeClass.TOWER)
    expect(packed({ building: 'tower_shaft', aeroway: 'terminal' }).facadeClass).toBe(FacadeClass.TOWER_SHAFT)
    expect(packed({ building: 'bridge', aeroway: 'terminal' }).facadeClass).toBe(FacadeClass.BRIDGE)
    expect(packed({ building: 'garage', amenity: 'parking' }).facadeClass).toBe(FacadeClass.GARAGE)
    expect(packed({ building: 'house', aeroway: 'hangar' }).facadeClass).toBe(FacadeClass.HANGAR)
    expect(packed({ building: 'hotel', amenity: 'fire_station' }).facadeClass).toBe(FacadeClass.FIRE_STATION)
    expect(packed({ building: 'office', tourism: 'hotel' }).facadeClass).toBe(FacadeClass.HOTEL)
  })
})

/** A lookup of frozen hints by element key, as `BuildingTypeService` resolves one. */
function lookupOf(entries: Record<string, Record<string, string>>): BuildingTypeLookup {
  return new Map(Object.entries(entries).map(([key, hint]) => [key, Object.freeze({ ...hint })] as const))
}

/** The hint tags of the KSFO central garage relation. */
const KSFO_GARAGE_HINT = { aeroway: 'terminal', building: 'transportation', 'building:levels': '5', height: '40' }

/** A part of relation 15730419: its unprefixed element is the parent relation. */
const GARAGE_PART = { ...AT_KSFO, elementType: 'relation', elementId: 15730419, type: 'building', 'part#elementId': 1 }

describe('building-type lookup', () => {
  afterEach(() => {
    setBuildingTypeLookup(null)
  })

  it("takes the lookup hint's class for a part of a grouping relation", () => {
    setBuildingTypeLookup(lookupOf({ r15730419: KSFO_GARAGE_HINT }))
    expect(packed(GARAGE_PART).facadeClass).toBe(FacadeClass.TERMINAL)
  })

  it('an untyped feature whose key has a hint takes the hint class', () => {
    setBuildingTypeLookup(lookupOf({ w24294330: { amenity: 'fire_station' } }))
    const untyped = { ...AT_KSFO, elementType: 'way', elementId: 24294330, building: 'yes' }
    expect(packed(untyped).facadeClass).toBe(FacadeClass.FIRE_STATION)
  })

  it('own tags win over a hint', () => {
    setBuildingTypeLookup(lookupOf({ r15730419: KSFO_GARAGE_HINT }))
    expect(packed({ ...GARAGE_PART, building: 'hangar' }).facadeClass).toBe(FacadeClass.HANGAR)
  })

  it('a way and a relation with one number read different entries', () => {
    setBuildingTypeLookup(lookupOf({ r7: { building: 'terminal' }, w7: { building: 'hangar' } }))
    expect(packed({ ...AT_KSFO, elementType: 'relation', elementId: 7 }).facadeClass).toBe(FacadeClass.TERMINAL)
    expect(packed({ ...AT_KSFO, elementType: 'way', elementId: 7 }).facadeClass).toBe(FacadeClass.HANGAR)
  })

  it('never reads a relation entry for a way that shares its number', () => {
    setBuildingTypeLookup(lookupOf({ r15730419: KSFO_GARAGE_HINT }))
    expect(packed({ ...AT_KSFO, elementType: 'way', elementId: 15730419 }).facadeClass).toBe(FacadeClass.GENERIC)
  })

  it("a building part reads its parent's unprefixed key", () => {
    setBuildingTypeLookup(lookupOf({ r15730419: KSFO_GARAGE_HINT, w1164338944: { building: 'hangar' } }))
    const part = { ...GARAGE_PART, 'part#elementId': 1164338944, 'part#elementType': 'way' }
    expect(packed(part).facadeClass).toBe(FacadeClass.TERMINAL)
  })

  it('stays GENERIC for a key the lookup does not hold', () => {
    setBuildingTypeLookup(lookupOf({ r15730419: KSFO_GARAGE_HINT }))
    expect(packed({ ...AT_KSFO, elementType: 'relation', elementId: 999999999 }).facadeClass).toBe(FacadeClass.GENERIC)
  })

  it("no lookup set gives today's behaviour", () => {
    setBuildingTypeLookup(null)
    expect(packed(GARAGE_PART).facadeClass).toBe(FacadeClass.GENERIC)
    expect(packed({ ...GARAGE_PART, building: 'hangar' }).facadeClass).toBe(FacadeClass.HANGAR)
  })
})

/** The KSFO tower's two parts of Terminal 2: their unprefixed tags are the terminal's. */
const KSFO_TERMINAL = {
  ...AT_KSFO,
  elementType: 'way',
  elementId: 60500080,
  building: 'transportation',
  aeroway: 'terminal',
}
const KSFO_CAB = { ...KSFO_TERMINAL, 'part#elementType': 'way', 'part#elementId': 554547693, 'part#aeroway': 'tower' }
const KSFO_SHAFT = { ...KSFO_TERMINAL, 'part#elementType': 'way', 'part#elementId': 462265110 }

/** An untyped building's part, by its own number and its parent's. */
const YES_PART = {
  ...AT_KSFO,
  elementType: 'way',
  elementId: 10,
  building: 'yes',
  'part#elementType': 'way',
  'part#elementId': 20,
}
const SHAFT_HINT = { building: 'tower_shaft' }

describe('building parts of a control tower', () => {
  afterEach(() => {
    setBuildingTypeLookup(null)
  })

  it.each<[string, Tags, Record<string, Record<string, string>> | null, number]>([
    ['a cab with part#aeroway=tower on a terminal is a TOWER', KSFO_CAB, null, FacadeClass.TOWER],
    ["a cab's own tag beats its parent's hint", KSFO_CAB, { w60500080: { building: 'retail' } }, FacadeClass.TOWER],
    ["a cab's own tag beats its part hint", KSFO_CAB, { pw554547693: SHAFT_HINT }, FacadeClass.TOWER],
    ['part#aeroway=control_tower', { ...YES_PART, 'part#aeroway': 'control_tower' }, null, FacadeClass.TOWER],
    ['part#building=control_tower', { ...YES_PART, 'part#building': 'control_tower' }, null, FacadeClass.TOWER],
    [
      'part#building:part=control_tower',
      { ...YES_PART, 'part#building:part': 'control_tower' },
      null,
      FacadeClass.TOWER,
    ],
    [
      'part#building:part=yes is no tower by its own tags',
      { ...YES_PART, 'part#building:part': 'yes' },
      null,
      FacadeClass.GENERIC,
    ],
    [
      'part#building:part=tower_shaft is no tower',
      { ...YES_PART, 'part#building:part': 'tower_shaft' },
      null,
      FacadeClass.GENERIC,
    ],
    ['part#service=aircraft_control', { ...YES_PART, 'part#service': 'aircraft_control' }, null, FacadeClass.TOWER],
    [
      'part#tower:type=aircraft_control',
      { ...YES_PART, 'part#tower:type': 'aircraft_control' },
      null,
      FacadeClass.TOWER,
    ],
    ['a hinted shaft on a terminal is a TOWER_SHAFT', KSFO_SHAFT, { pw462265110: SHAFT_HINT }, FacadeClass.TOWER_SHAFT],
    ['an unhinted shaft keeps its parent class', KSFO_SHAFT, null, FacadeClass.TERMINAL],
    [
      'a part hint no rule reads falls through to the parent tags',
      KSFO_SHAFT,
      { pw462265110: { man_made: 'tower' } },
      FacadeClass.TERMINAL,
    ],
    [
      'a part hint no rule reads falls through to the parent hint',
      YES_PART,
      { pw20: { man_made: 'tower' }, w10: { amenity: 'fire_station' } },
      FacadeClass.FIRE_STATION,
    ],
    [
      'an untyped part takes the hint under its parent key',
      YES_PART,
      { w10: { amenity: 'fire_station' } },
      FacadeClass.FIRE_STATION,
    ],
    [
      'a part without part#elementType takes the parent path',
      { ...KSFO_SHAFT, 'part#elementType': null },
      { pw462265110: SHAFT_HINT },
      FacadeClass.TERMINAL,
    ],
    [
      'a part with an unknown part#elementType takes the parent path',
      { ...KSFO_SHAFT, 'part#elementType': 'node' },
      { pw462265110: SHAFT_HINT, p462265110: SHAFT_HINT },
      FacadeClass.TERMINAL,
    ],
    [
      'part#man_made=tower alone is no control tower (a casino)',
      { ...YES_PART, building: 'retail', 'part#man_made': 'tower' },
      null,
      FacadeClass.RETAIL,
    ],
    [
      'other classes are not read from part# tags',
      { ...YES_PART, 'part#building': 'hangar' },
      null,
      FacadeClass.GENERIC,
    ],
    ['an empty part#aeroway', { ...KSFO_SHAFT, 'part#aeroway': '' }, null, FacadeClass.TERMINAL],
    ['a null part#aeroway', { ...KSFO_SHAFT, 'part#aeroway': null }, null, FacadeClass.TERMINAL],
    [
      'an empty part#elementId is no part',
      { ...KSFO_CAB, 'part#elementId': '' },
      { pw: SHAFT_HINT },
      FacadeClass.TERMINAL,
    ],
    [
      'a relation part reads its pr key',
      { ...KSFO_SHAFT, 'part#elementType': 'relation', 'part#elementId': 77 },
      { pr77: SHAFT_HINT, pw77: { building: 'hangar' } },
      FacadeClass.TOWER_SHAFT,
    ],
    [
      "a building entry with the part's number is not applied to the part",
      KSFO_SHAFT,
      { w462265110: { building: 'hangar' } },
      FacadeClass.TERMINAL,
    ],
    [
      "a part entry with a whole building's number is not applied to the building",
      { ...AT_KSFO, elementType: 'way', elementId: 20, building: 'yes' },
      { pw20: SHAFT_HINT },
      FacadeClass.GENERIC,
    ],
  ])('%s', (_name, tags, entries, expected) => {
    setBuildingTypeLookup(entries === null ? null : lookupOf(entries))
    expect(packed(tags).facadeClass).toBe(expected)
  })

  it('types a whole building from its own tags when its part# ids exist with undefined values', () => {
    const whole = {
      ...AT_KSFO,
      elementType: 'way',
      elementId: 614129592,
      building: 'control_tower',
      aeroway: 'tower',
      'part#elementId': undefined,
      'part#elementType': undefined,
      'part#aeroway': undefined,
    } as unknown as Tags
    expect(packed(whole).facadeClass).toBe(FacadeClass.TOWER)
  })

  it('reads part#elementId once and no other part# class tag for a whole building', () => {
    setBuildingTypeLookup(lookupOf({ pw20: SHAFT_HINT }))
    const reads = new Map<string, number>()
    evaluate({ ...AT_KSFO, elementType: 'way', elementId: 20, building: 'yes' }, reads)
    expect([...reads].filter(([name]) => name.startsWith('part#'))).toEqual([['part#elementId', 1]])
  })
})

describe('building parts of a bridge', () => {
  afterEach(() => {
    setBuildingTypeLookup(null)
  })

  it.each<[string, Tags, Record<string, Record<string, string>> | null, number]>([
    [
      'a bridge part of a terminal is a BRIDGE, whatever its height tags say',
      { ...KSFO_SHAFT, 'part#building:part': 'bridge', 'part#height': '4', 'part#min_height': '0' },
      null,
      FacadeClass.BRIDGE,
    ],
    [
      'a bridge part of an office keeps the office class',
      { ...KSFO_SHAFT, building: 'office', aeroway: null, 'part#building:part': 'bridge' },
      null,
      FacadeClass.OFFICE,
    ],
    ['an ordinary part of a terminal keeps TERMINAL', KSFO_SHAFT, null, FacadeClass.TERMINAL],
    ['a control tower part of a terminal is still a TOWER', KSFO_CAB, null, FacadeClass.TOWER],
  ])('%s', (_name, tags, entries, expected) => {
    setBuildingTypeLookup(entries === null ? null : lookupOf(entries))
    expect(packed(tags).facadeClass).toBe(expected)
  })
})

describe('elementKey', () => {
  function keyOf(tags: Tags): string {
    return elementKey(stubFeature(tags) as unknown as Cesium.Cesium3DTileFeature)
  }

  it.each<[string, Tags, string]>([
    ['a way', { elementType: 'way', elementId: 23654700 }, 'w23654700'],
    ['a relation', { elementType: 'relation', elementId: 17538425 }, 'r17538425'],
    ['a relation part', { elementType: 'relation', elementId: 15730419, 'part#elementId': 1164338944 }, 'r15730419'],
    ['no elementType', { elementId: 7 }, ''],
    ['no elementId', { elementType: 'way' }, ''],
    ['a null elementId', { elementType: 'way', elementId: null }, ''],
    ['an empty elementId', { elementType: 'way', elementId: '' }, ''],
    ['an unknown elementType', { elementType: 's', elementId: 1 }, ''],
    ['an elementType named like an Object member', { elementType: 'constructor', elementId: 1 }, ''],
  ])('%s', (_name, tags, expected) => {
    expect(keyOf(tags)).toBe(expected)
  })
})

describe('hidden buildings', () => {
  /** Two parts of building relation 456, by their own ids, as the tileset gives them. */
  const PART_A = { elementType: 'relation', elementId: 456, 'part#elementType': 'way', 'part#elementId': 101 }
  const PART_B = { ...PART_A, 'part#elementId': 102 }
  const PARENT = { elementType: 'relation', elementId: 456 }

  function shows(tags: Tags, reads?: Map<string, number>): unknown {
    return style.show.evaluate(stubFeature(tags, reads) as unknown as Cesium.Cesium3DTileFeature)
  }

  afterEach(() => {
    setHiddenBuildings(new Set())
  })

  it('hides a way named by its own id and no other', () => {
    setHiddenBuildings(new Set(['w123']))
    expect(shows({ elementType: 'way', elementId: 123 })).toBe(false)
    expect(shows({ elementType: 'way', elementId: 124 })).toBe(true)
  })

  it('hides a part named by its part id, leaving its parent and sibling parts', () => {
    setHiddenBuildings(new Set(['w101']))
    expect(shows(PART_A)).toBe(false)
    expect(shows(PART_B)).toBe(true)
    expect(shows(PARENT)).toBe(true)
  })

  it("hides every part of a building named by the parent's id", () => {
    setHiddenBuildings(new Set(['r456']))
    expect([PART_A, PART_B, PARENT].map((tags) => shows(tags))).toEqual([false, false, false])
  })

  it('keeps a relation and a way of one number apart, for buildings and parts', () => {
    setHiddenBuildings(new Set(['r7']))
    expect(shows({ elementType: 'relation', elementId: 7 })).toBe(false)
    expect(shows({ elementType: 'way', elementId: 7 })).toBe(true)
    expect(shows({ ...PARENT, 'part#elementType': 'relation', 'part#elementId': 7 })).toBe(false)
    expect(shows({ ...PARENT, 'part#elementType': 'way', 'part#elementId': 7 })).toBe(true)
  })

  it('reads no property while nothing is hidden', () => {
    const reads = new Map<string, number>()
    expect(shows(PART_A, reads)).toBe(true)
    expect(reads.size).toBe(0)
  })

  it('shows tile content that has no feature', () => {
    setHiddenBuildings(new Set(['w123']))
    expect(style.show.evaluate(undefined as unknown as Cesium.Cesium3DTileFeature)).toBe(true)
  })
})

describe('createBuildingStyle levels', () => {
  it('reads building:levels, a string on the ion tileset', () => {
    expect(packed({ building: 'office', 'building:levels': '7' }).levels).toBe(7)
  })

  it('reads a decimal through the unbucketed levels channel', () => {
    expect(packed({ 'building:levels': '7,5' }).levels).toBe(8)
    expect(packed({ 'building:levels': '12.5' }).levels).toBe(13)
  })

  it('is zero (unknown) when levels are missing or not a number', () => {
    expect(packed({ building: 'office' }).levels).toBe(0)
    expect(packed({ building: 'office', 'building:levels': '4;5' }).levels).toBe(0)
  })

  it("counts a building part's own storeys above its min_level", () => {
    const part = {
      'part#elementId': 'w9',
      'part#building:levels': '6',
      'part#building:min_level': '3',
      'building:levels': '9',
    }
    expect(packed(part).levels).toBe(3)
  })

  it('saturates at the largest code', () => {
    expect(packed({ 'building:levels': '60' }).levels).toBe(PACK_CODE_MAX)
  })
})

describe('createBuildingStyle height', () => {
  it('uses the explicit height, less any min_height, in buckets', () => {
    expect(packed({ height: '20', 'cesium#estimatedHeight': 99 }).heightM).toBe(20)
    const part = {
      'part#elementId': 'w9',
      'part#height': '38',
      'part#min_height': '20',
      'cesium#estimatedHeight': 41,
    }
    expect(packed(part).heightM).toBe(18)
  })

  it('falls back to the estimated height when no explicit height parses', () => {
    expect(packed({ 'cesium#estimatedHeight': 9 }).heightM).toBe(10)
    expect(packed({ height: 'tall', 'cesium#estimatedHeight': 12 }).heightM).toBe(12)
  })

  // Every part of one element carries the element's own cesium#estimatedHeight (probe-koak.json),
  // so a part without a part#height has an unknown height, not the element's top.
  it('leaves a part without its own height unknown', () => {
    const part = {
      'part#elementId': 'w9',
      'part#building:levels': '2',
      'part#min_height': '10',
      'cesium#estimatedHeight': 40,
    }
    expect(packed(part).heightM).toBe(0)
  })

  it('keeps the estimated height for a building, less its min_height', () => {
    expect(packed({ 'building:levels': '5', min_height: '10', 'cesium#estimatedHeight': 40 }).heightM).toBe(30)
  })

  it('is zero (unknown) without any height and clamps extreme heights', () => {
    expect(packed({}).heightM).toBe(0)
    expect(packed({ height: '-5' }).heightM).toBe(0)
    expect(packed({ height: '500' }).heightM).toBe(PACK_CODE_MAX * PACK_HEIGHT_STEP_M)
  })

  it('leaves the roof out of the wall height: roof:height when tagged', () => {
    expect(packed({ height: '20', 'building:levels': '4', 'roof:height': '4' }).heightM).toBe(16)
  })

  it('leaves the roof out of the wall height: roof:levels as storeys when no roof:height', () => {
    expect(packed({ height: '18', 'building:levels': '4', 'roof:levels': '2' }).heightM).toBe(12)
  })

  it("takes a part's roof from the part", () => {
    const part = {
      'part#elementId': 'w9',
      'part#height': '30',
      'part#building:levels': '5',
      'part#roof:height': '6',
      'roof:height': '20',
    }
    expect(packed(part).heightM).toBe(24)
  })

  it('takes the roof off a tagged height only, never off the estimated height', () => {
    expect(packed({ 'cesium#estimatedHeight': 30, 'roof:height': '6' }).heightM).toBe(30)
    expect(packed({ height: '30', 'roof:height': '6' }).heightM).toBe(24)
  })

  it('ignores a roof that would leave less than one storey of wall', () => {
    expect(packed({ height: '20', 'roof:height': '-5' }).heightM).toBe(20)
    expect(packed({ height: '20', 'roof:height': '25' }).heightM).toBe(20)
  })
})

describe('createBuildingStyle absent cells', () => {
  it('treats null and empty cells as absent, so the estimated height still applies', () => {
    expect(packed({ height: null, 'building:levels': null, 'cesium#estimatedHeight': 9 })).toMatchObject({
      levels: 0,
      heightM: 10,
    })
    expect(packed({ height: '', 'building:levels': '', 'cesium#estimatedHeight': 9 })).toMatchObject({
      levels: 0,
      heightM: 10,
    })
  })

  it('reads the building when the part cells are null or empty', () => {
    const building = { height: '20', 'building:levels': '5' }
    expect(packed({ ...building, 'part#height': null, 'part#building:levels': null })).toMatchObject({
      levels: 5,
      heightM: 20,
    })
    expect(packed({ ...building, 'part#height': '', 'part#building:levels': '' })).toMatchObject({
      levels: 5,
      heightM: 20,
    })
  })
})

describe('createBuildingStyle part or building', () => {
  it('takes storeys from the part levels, and height only from its own height', () => {
    const levelsOnly = {
      'part#elementId': 'w9',
      'part#building:levels': '4',
      height: '40',
      'building:levels': '12',
      'cesium#estimatedHeight': 12,
    }
    expect(packed(levelsOnly)).toMatchObject({ levels: 4, heightM: 0 })

    const heightOnly = { 'part#elementId': 'w9', 'part#height': '10', height: '40', 'building:levels': '12' }
    expect(packed(heightOnly)).toMatchObject({ levels: 0, heightM: 10 })
  })

  it("gives a part with neither of its own tags the default storey, never the building's levels or height", () => {
    const part = {
      'part#elementId': 'w9',
      'part#min_height': '5',
      height: '40',
      'building:levels': '12',
      'cesium#estimatedHeight': 40,
    }
    expect(packed(part)).toMatchObject({ levels: 0, heightM: 0 })
  })

  it('reads a feature without part#elementId as a whole building, even with part# tags', () => {
    const whole = { 'part#building:levels': '4', 'part#height': '10', height: '40', 'building:levels': '12' }
    expect(packed(whole)).toMatchObject({ levels: 12, heightM: 40 })
  })
})

describe('createBuildingStyle tag numbers', () => {
  // The wall height in 2 m buckets, so the tag's own value shows through the packing.
  it.each([
    ['12', 12],
    ['12.5', 12],
    ['12 m', 12],
    ['7,5', 8],
    [' 9', 10],
    ['abc', 0],
    ['', 0],
    ['4;5', 0],
    ['30 ft', 0],
    [14, 14],
  ])('reads %o as a wall height', (height, expected) => {
    expect(packed({ height } as Tags).heightM).toBe(expected)
  })
})

/** A ready model drawing one feature: a 10 m tall box of `east` x `north` metres. */
function boxModel(fake: FakeContext, east: number, north: number) {
  const positions: number[] = []
  for (const z of [0, 10]) positions.push(0, 0, z, east, 0, z, east, north, z, 0, north, z)
  return fakeModel(fake, {
    positions: new Float32Array(positions),
    featureIds: new Float32Array(8),
    indices: new Uint16Array(BOX_TRIANGLES),
  })
}

/** Inside the test aerodrome: a box around `AT_KSFO`. */
const insideTestBox = (lon: number, lat: number) =>
  lon > -122.4 && lon < -122.37 && lat > 37.6 && lat < 37.63 ? FenceSide.INSIDE : FenceSide.OUTSIDE

describe('shape fallback', () => {
  const detachers: (() => void)[] = []

  afterEach(() => {
    setShapeFallbackArea(null)
    setBuildingTypeLookup(null)
    for (const detach of detachers.splice(0)) detach()
  })

  /** A one-feature tile content with `tags`; its footprint stats are built when `footprint` is given. */
  function tileContent(tags: Tags, footprint?: { east: number; north: number }): Cesium.Cesium3DTileContent {
    const fake = fakeContext()
    const model = footprint === undefined ? {} : boxModel(fake, footprint.east, footprint.north)
    const getFeature = () => ({ getProperty: (name: string) => tags[name] })
    const content = { _model: model, featuresLength: 1, url: 'shape.glb', getFeature }
    if (footprint !== undefined) {
      const tileset = { tileLoad: new Cesium.Event(), tileUnload: new Cesium.Event(), makeStyleDirty: () => {} }
      const scene = { postRender: new Cesium.Event(), context: fake.context, requestRender: () => {} }
      detachers.push(
        attachBuildingLookup(
          tileset as unknown as Cesium.Cesium3DTileset,
          scene as unknown as Cesium.Scene,
          () => ({ destroy: () => {} }),
          () => false,
          () => 0,
        ),
      )
      tileset.tileLoad.raiseEvent({ content })
      scene.postRender.raiseEvent()
    }
    return content as unknown as Cesium.Cesium3DTileContent
  }

  /** The class the style gives the tile's one feature. */
  function shapeClass(tags: Tags, footprint?: { east: number; north: number }, reads?: Map<string, number>): number {
    const feature = { ...stubFeature(tags, reads), content: tileContent(tags, footprint), featureId: 0 }
    const colour = (style.color as Cesium.StyleExpression).evaluateColor(
      feature as unknown as Cesium.Cesium3DTileFeature,
      new Cesium.Color(),
    )
    const rgb: [number, number, number] = [
      Math.round(colour.red * 255),
      Math.round(colour.green * 255),
      Math.round(colour.blue * 255),
    ]
    return decodePackedColour(rgb).facadeClass
  }

  const M2_1600 = { east: 40, north: 40 }
  const M2_1400 = { east: 35, north: 40 }
  const M2_1200 = { east: 30, north: 40 }
  const M2_2000 = { east: 50, north: 40 }
  const OUTSIDE = { 'cesium#latitude': 37.7, 'cesium#longitude': -122.2 }
  const UNTYPED = { ...AT_KSFO, building: 'yes' }

  it.each<[string, Tags, { east: number; north: number }, number]>([
    [
      'untyped, 1,600 m², estimated 10 m, untagged levels, inside → HANGAR',
      { ...UNTYPED, 'cesium#estimatedHeight': 10 },
      M2_1600,
      FacadeClass.HANGAR,
    ],
    [
      'untyped, 1,400 m², estimated 10 m, inside → GENERIC',
      { ...UNTYPED, 'cesium#estimatedHeight': 10 },
      M2_1400,
      FacadeClass.GENERIC,
    ],
    [
      'untyped, 1,600 m², estimated 25 m, inside → GENERIC',
      { ...UNTYPED, 'cesium#estimatedHeight': 25 },
      M2_1600,
      FacadeClass.GENERIC,
    ],
    [
      'untyped, 1,600 m², building:levels 3, inside → GENERIC',
      { ...UNTYPED, 'building:levels': '3', 'cesium#estimatedHeight': 9 },
      M2_1600,
      FacadeClass.GENERIC,
    ],
    [
      'untyped, 1,200 m², building:levels 5, inside → GARAGE',
      { ...UNTYPED, 'building:levels': '5', 'cesium#estimatedHeight': 15 },
      M2_1200,
      FacadeClass.GARAGE,
    ],
    [
      'untyped, 1,200 m², height 15 (no levels tag), inside → GARAGE',
      { ...UNTYPED, height: '15', 'cesium#estimatedHeight': 15 },
      M2_1200,
      FacadeClass.GARAGE,
    ],
    [
      'untyped, 2,000 m², height 15 (no levels tag), estimated 15 m, inside → HANGAR',
      { ...UNTYPED, height: '15', 'cesium#estimatedHeight': 15 },
      M2_2000,
      FacadeClass.HANGAR,
    ],
    [
      'untyped, 2,000 m², height 9 (no levels tag), estimated 9 m, inside → HANGAR',
      { ...UNTYPED, height: '9', 'cesium#estimatedHeight': 9 },
      M2_2000,
      FacadeClass.HANGAR,
    ],
    [
      'untyped, 1,200 m², building:levels 9, building:min_level 3, inside → GARAGE',
      { ...UNTYPED, 'building:levels': '9', 'building:min_level': '3', 'cesium#estimatedHeight': 27 },
      M2_1200,
      FacadeClass.GARAGE,
    ],
    [
      'untyped, 2,000 m², height 24 (no levels tag), estimated 24 m, inside → GARAGE',
      { ...UNTYPED, height: '24', 'cesium#estimatedHeight': 24 },
      M2_2000,
      FacadeClass.GARAGE,
    ],
    [
      'untyped, 1,200 m², building:min_level 1 (no levels), height 15, inside → GARAGE',
      { ...UNTYPED, 'building:min_level': '1', height: '15', 'cesium#estimatedHeight': 15 },
      M2_1200,
      FacadeClass.GARAGE,
    ],
    [
      'untyped part, 1,200 m², part#height 24, part#min_height 15, inside → GENERIC',
      {
        ...AT_KSFO,
        'part#elementId': 'w9',
        'part#height': '24',
        'part#min_height': '15',
        'cesium#estimatedHeight': 24,
      },
      M2_1200,
      FacadeClass.GENERIC,
    ],
    [
      'untyped, 1,200 m², building:levels 9, inside → GENERIC',
      { ...UNTYPED, 'building:levels': '9', 'cesium#estimatedHeight': 27 },
      M2_1200,
      FacadeClass.GENERIC,
    ],
    [
      'untyped, 1,200 m², no levels or height tag, estimated 15 m, inside → GENERIC',
      { ...UNTYPED, 'cesium#estimatedHeight': 15 },
      M2_1200,
      FacadeClass.GENERIC,
    ],
    [
      'part: part#building:levels 6, parent building:levels 1, 1,200 m², inside → GARAGE',
      {
        ...AT_KSFO,
        'part#elementId': 'w9',
        'part#building:levels': '6',
        'building:levels': '1',
        'cesium#estimatedHeight': 3,
      },
      M2_1200,
      FacadeClass.GARAGE,
    ],
    [
      'untyped, 1,600 m², outside → GENERIC',
      { ...OUTSIDE, building: 'yes', 'cesium#estimatedHeight': 10 },
      M2_1600,
      FacadeClass.GENERIC,
    ],
    [
      'building=house, 1,600 m², inside → HOUSE',
      { ...AT_KSFO, building: 'house', 'cesium#estimatedHeight': 10 },
      M2_1600,
      FacadeClass.HOUSE,
    ],
    [
      'untyped, 1,600 m², min_height 12, height 19, estimated 19 m, inside → GENERIC',
      { ...UNTYPED, min_height: '12', height: '19', 'cesium#estimatedHeight': 19 },
      M2_1600,
      FacadeClass.GENERIC,
    ],
    [
      'untyped, 2,000 m², building:min_level 2, no levels or height, estimated 9 m, inside → GENERIC',
      { ...UNTYPED, 'building:min_level': '2', 'cesium#estimatedHeight': 9 },
      M2_2000,
      FacadeClass.GENERIC,
    ],
    [
      'untyped part, 2,000 m², part#min_height 12, no height, estimated 19 m, inside → GENERIC',
      { ...AT_KSFO, 'part#elementId': 'w9', 'part#min_height': '12', 'cesium#estimatedHeight': 19 },
      M2_2000,
      FacadeClass.GENERIC,
    ],
    [
      'untyped part, 2,000 m², no tags of its own, estimated 19 m, inside → HANGAR',
      { ...AT_KSFO, 'part#elementId': 'w9', 'cesium#estimatedHeight': 19 },
      M2_2000,
      FacadeClass.HANGAR,
    ],
    [
      'untyped, 1,200 m², building:min_level 3 (no levels), height 15, inside → GENERIC',
      { ...UNTYPED, 'building:min_level': '3', height: '15', 'cesium#estimatedHeight': 15 },
      M2_1200,
      FacadeClass.GENERIC,
    ],
    [
      'untyped part, 1,200 m², part#height 24, part#building:min_level 3, inside → GARAGE',
      {
        ...AT_KSFO,
        'part#elementId': 'w9',
        'part#height': '24',
        'part#building:min_level': '3',
        'cesium#estimatedHeight': 24,
      },
      M2_1200,
      FacadeClass.GARAGE,
    ],
    [
      'untyped, 1,200 m², min_height 9, building:min_level 3, height 24, inside → GARAGE',
      {
        ...UNTYPED,
        min_height: '9',
        'building:min_level': '3',
        height: '24',
        'cesium#estimatedHeight': 24,
      },
      M2_1200,
      FacadeClass.GARAGE,
    ],
    [
      'untyped, 1,200 m², height 9, building:min_level -1, inside → GENERIC',
      { ...UNTYPED, 'building:min_level': '-1', height: '9' },
      M2_1200,
      FacadeClass.GENERIC,
    ],
    [
      'untyped, 2,000 m², height 9, estimated 9 m, building:min_level -1, inside → HANGAR',
      { ...UNTYPED, 'building:min_level': '-1', height: '9', 'cesium#estimatedHeight': 9 },
      M2_2000,
      FacadeClass.HANGAR,
    ],
  ])('%s', (_name, tags, footprint, expected) => {
    setShapeFallbackArea(insideTestBox)
    expect(shapeClass(tags, footprint)).toBe(expected)
  })

  it('grouping-relation part typed TERMINAL by the lookup, 1,600 m², inside → TERMINAL', () => {
    setShapeFallbackArea(insideTestBox)
    setBuildingTypeLookup(lookupOf({ r15730419: KSFO_GARAGE_HINT }))
    expect(shapeClass({ ...GARAGE_PART, 'cesium#estimatedHeight': 10 }, M2_1600)).toBe(FacadeClass.TERMINAL)
  })

  it('a hint beats the shape fallback inside the area: fire-station hint, 2,000 m², estimated 9 m → FIRE_STATION', () => {
    setShapeFallbackArea(insideTestBox)
    setBuildingTypeLookup(lookupOf({ w24294330: { amenity: 'fire_station' } }))
    const tags = { ...UNTYPED, elementType: 'way', elementId: 24294330, 'cesium#estimatedHeight': 9 }
    expect(shapeClass(tags, M2_2000)).toBe(FacadeClass.FIRE_STATION)
  })

  it('a hint beats the shape fallback inside the area: control-tower hint, 2,000 m², estimated 9 m → TOWER', () => {
    setShapeFallbackArea(insideTestBox)
    setBuildingTypeLookup(lookupOf({ w24294330: { aeroway: 'tower', building: 'control_tower' } }))
    const tags = { ...UNTYPED, elementType: 'way', elementId: 24294330, 'cesium#estimatedHeight': 9 }
    expect(shapeClass(tags, M2_2000)).toBe(FacadeClass.TOWER)
  })

  it('untyped, 1,600 m², area null (fallback off) → GENERIC', () => {
    setShapeFallbackArea(null)
    expect(shapeClass({ ...UNTYPED, 'cesium#estimatedHeight': 10 }, M2_1600)).toBe(FacadeClass.GENERIC)
  })

  it('untyped, inside, tile stats not built yet → GENERIC', () => {
    setShapeFallbackArea(insideTestBox)
    expect(shapeClass({ ...UNTYPED, 'cesium#estimatedHeight': 10 })).toBe(FacadeClass.GENERIC)
  })

  describe('house size rule (outside the fence)', () => {
    const OUT_YES = { ...OUTSIDE, building: 'yes' }
    const M2_100 = { east: 10, north: 10 }
    const M2_200 = { east: 10, north: 20 }
    const M2_49 = { east: 7, north: 7 }
    const M2_50 = { east: 5, north: 10 }
    const M2_400 = { east: 20, north: 20 }
    const M2_401 = { east: 1, north: 401 }

    it.each<[string, Tags, { east: number; north: number }, number]>([
      [
        'building=yes, untyped, outside, 200 m², no levels, estimated 3 m → HOUSE',
        { ...OUT_YES, 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'building=yes, outside, 49 m² → GENERIC',
        { ...OUT_YES, 'cesium#estimatedHeight': 3 },
        M2_49,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes, outside, 401 m² → GENERIC',
        { ...OUT_YES, 'cesium#estimatedHeight': 3 },
        M2_401,
        FacadeClass.GENERIC,
      ],
      ['building=yes, outside, 50 m² → HOUSE', { ...OUT_YES, 'cesium#estimatedHeight': 3 }, M2_50, FacadeClass.HOUSE],
      ['building=yes, outside, 400 m² → HOUSE', { ...OUT_YES, 'cesium#estimatedHeight': 3 }, M2_400, FacadeClass.HOUSE],
      [
        'building=yes, inside the fence, 200 m² → GENERIC',
        { ...UNTYPED, 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building part (part#elementId set), outside, 200 m² → GENERIC',
        { ...OUT_YES, 'part#elementId': 'w9', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=apartments, outside, 200 m² → GENERIC',
        { ...OUTSIDE, building: 'apartments', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes, outside, building:levels 3 → GENERIC',
        { ...OUT_YES, 'building:levels': '3', 'cesium#estimatedHeight': 9 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes, outside, building:levels 2 → HOUSE',
        { ...OUT_YES, 'building:levels': '2', 'cesium#estimatedHeight': 6 },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'building=yes, outside, no levels, height 12 (4 storeys) → GENERIC',
        { ...OUT_YES, height: '12', 'cesium#estimatedHeight': 12 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes, outside, no levels or height, estimated 9 m → GENERIC',
        { ...OUT_YES, 'cesium#estimatedHeight': 9 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'levels 2, estimated 12 m → HOUSE',
        { ...OUT_YES, 'building:levels': '2', 'cesium#estimatedHeight': 12 },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'levels 3, estimated 3 m → GENERIC',
        { ...OUT_YES, 'building:levels': '3', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'height 12, estimated 3 m → GENERIC',
        { ...OUT_YES, height: '12', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'height 12, min_height 6, estimated 12 m → HOUSE',
        { ...OUT_YES, height: '12', min_height: '6', 'cesium#estimatedHeight': 12 },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'levels 2, height 12, estimated 12 m → HOUSE',
        { ...OUT_YES, 'building:levels': '2', height: '12', 'cesium#estimatedHeight': 12 },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'no levels or height, estimated 8 m → HOUSE',
        { ...OUT_YES, 'cesium#estimatedHeight': 8 },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'no levels or height, estimated 8.5 m → GENERIC',
        { ...OUT_YES, 'cesium#estimatedHeight': 8.5 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes + name "Millbrae Smog Center & Repair", 200 m², outside → GENERIC',
        { ...OUT_YES, name: 'Millbrae Smog Center & Repair', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes + shop=car_repair → GENERIC',
        { ...OUT_YES, shop: 'car_repair', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes + office=company → GENERIC',
        { ...OUT_YES, office: 'company', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes + amenity=fuel → GENERIC',
        { ...OUT_YES, amenity: 'fuel', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes with no business key → HOUSE',
        { ...OUT_YES, name: '', 'cesium#estimatedHeight': 3 },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'building=yes, outside, 100 m², building:min_level 1, height 9 → GENERIC',
        { ...OUT_YES, 'building:min_level': '1', height: '9', 'cesium#estimatedHeight': 9 },
        M2_100,
        FacadeClass.GENERIC,
      ],
      [
        'building=yes, outside, 200 m², height 6, building:min_level -1 → HOUSE',
        { ...OUT_YES, 'building:min_level': '-1', height: '6' },
        M2_200,
        FacadeClass.HOUSE,
      ],
      [
        'building=yes, outside, 100 m², height 24, building:min_level 6 → GENERIC',
        { ...OUT_YES, 'building:min_level': '6', height: '24' },
        M2_100,
        FacadeClass.GENERIC,
      ],
    ])('%s', (_name, tags, footprint, expected) => {
      setShapeFallbackArea(insideTestBox)
      expect(shapeClass(tags, footprint)).toBe(expected)
    })

    it('a lookup hint wins over the house rule: fire-station hint, outside, 200 m² → FIRE_STATION', () => {
      setShapeFallbackArea(insideTestBox)
      setBuildingTypeLookup(lookupOf({ w5: { amenity: 'fire_station' } }))
      const tags = { ...OUT_YES, elementType: 'way', elementId: 5, 'cesium#estimatedHeight': 3 }
      expect(shapeClass(tags, M2_200)).toBe(FacadeClass.FIRE_STATION)
    })

    it('no airport selected (area null), outside, 200 m² → GENERIC', () => {
      setShapeFallbackArea(null)
      expect(shapeClass({ ...OUT_YES, 'cesium#estimatedHeight': 3 }, M2_200)).toBe(FacadeClass.GENERIC)
    })

    it('outside, tile stats not built yet → GENERIC', () => {
      setShapeFallbackArea(insideTestBox)
      expect(shapeClass({ ...OUT_YES, 'cesium#estimatedHeight': 3 })).toBe(FacadeClass.GENERIC)
    })

    it('a hint no class rule reads ({building: yes, man_made: tower}), outside, 200 m² → HOUSE', () => {
      setShapeFallbackArea(insideTestBox)
      setBuildingTypeLookup(lookupOf({ w6: { building: 'yes', man_made: 'tower' } }))
      const tags = { ...OUT_YES, elementType: 'way', elementId: 6, 'cesium#estimatedHeight': 3 }
      expect(shapeClass(tags, M2_200)).toBe(FacadeClass.HOUSE)
    })

    it('reads each tag at most once per feature on the house path', () => {
      setShapeFallbackArea(insideTestBox)
      const reads = new Map<string, number>()

      expect(shapeClass({ ...OUT_YES, 'cesium#estimatedHeight': 3 }, M2_200, reads)).toBe(FacadeClass.HOUSE)
      for (const [name, count] of reads) {
        expect(count, name).toBe(1)
      }
    })
  })

  describe('house rule needs a known outside', () => {
    /** A closed axis-aligned ring as the boundary file holds it: [lon, lat] pairs. */
    function ring(west: number, south: number, east: number, north: number): AerodromeRing {
      return [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ]
    }

    const KSFO_FENCE = { polygons: [{ outer: ring(-122.4, 37.6, -122.37, 37.63) }] }
    const KOAK_FENCE = { polygons: [{ outer: ring(-122.25, 37.65, -122.15, 37.75) }] }
    const AT_KOAK = { 'cesium#latitude': 37.7, 'cesium#longitude': -122.2 }
    const FAR = { 'cesium#latitude': 37.55, 'cesium#longitude': -122.3 }
    const HOUSE_SIZED = { building: 'yes', 'cesium#estimatedHeight': 3 }
    const M2_200 = { east: 10, north: 20 }

    /** A boundary service loaded from a reply holding `airports`, or one whose load failed. */
    async function fences(airports: Record<string, typeof KSFO_FENCE> | 'fail'): Promise<AerodromeService> {
      vi.stubGlobal('window', {})
      const reply =
        airports === 'fail'
          ? new Response('boom', { status: 500, statusText: 'Server error' })
          : new Response(JSON.stringify({ _meta: { generator: 't', licence: 't', source: 't' }, airports }))
      vi.stubGlobal(
        'fetch',
        vi.fn<typeof fetch>(async () => reply),
      )
      const service = new AerodromeService()
      try {
        await service.load()
      } catch {
        // A failed load leaves the service without boundaries, as in the app.
      } finally {
        vi.unstubAllGlobals()
      }
      return service
    }

    it('unknown fence: boundary data not loaded → GENERIC', () => {
      setShapeFallbackArea(fenceArea(new AerodromeService(), 'KSFO'))
      expect(shapeClass({ ...FAR, ...HOUSE_SIZED }, M2_200)).toBe(FacadeClass.GENERIC)
    })

    it('unknown fence: selected airport without a boundary → GENERIC', async () => {
      setShapeFallbackArea(fenceArea(await fences({ KOAK: KOAK_FENCE }), 'KSFO'))
      expect(shapeClass({ ...FAR, ...HOUSE_SIZED }, M2_200)).toBe(FacadeClass.GENERIC)
    })

    it('unknown fence: boundary load failed → GENERIC', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      setShapeFallbackArea(fenceArea(await fences('fail'), 'KSFO'))
      expect(shapeClass({ ...FAR, ...HOUSE_SIZED }, M2_200)).toBe(FacadeClass.GENERIC)
      vi.restoreAllMocks()
    })

    it('unknown fence: no position (NaN) → GENERIC', async () => {
      setShapeFallbackArea(fenceArea(await fences({ KSFO: KSFO_FENCE, KOAK: KOAK_FENCE }), 'KSFO'))
      expect(shapeClass(HOUSE_SIZED, M2_200)).toBe(FacadeClass.GENERIC)
    })

    it('inside the selected fence → not HOUSE', async () => {
      setShapeFallbackArea(fenceArea(await fences({ KSFO: KSFO_FENCE, KOAK: KOAK_FENCE }), 'KSFO'))
      expect(shapeClass({ ...AT_KSFO, ...HOUSE_SIZED }, M2_200)).toBe(FacadeClass.GENERIC)
    })

    it("inside another airport's fence (KOAK while KSFO is selected) → not HOUSE", async () => {
      setShapeFallbackArea(fenceArea(await fences({ KSFO: KSFO_FENCE, KOAK: KOAK_FENCE }), 'KSFO'))
      expect(shapeClass({ ...AT_KOAK, ...HOUSE_SIZED }, M2_200)).toBe(FacadeClass.GENERIC)
    })

    it('outside every fence → HOUSE', async () => {
      setShapeFallbackArea(fenceArea(await fences({ KSFO: KSFO_FENCE, KOAK: KOAK_FENCE }), 'KSFO'))
      expect(shapeClass({ ...FAR, ...HOUSE_SIZED }, M2_200)).toBe(FacadeClass.HOUSE)
    })

    it('the hangar rule still fires inside the selected fence: untyped, 1,600 m², estimated 10 m → HANGAR', async () => {
      setShapeFallbackArea(fenceArea(await fences({ KSFO: KSFO_FENCE, KOAK: KOAK_FENCE }), 'KSFO'))
      expect(shapeClass({ ...AT_KSFO, building: 'yes', 'cesium#estimatedHeight': 10 }, M2_1600)).toBe(
        FacadeClass.HANGAR,
      )
    })
  })
})

describe('createBuildingStyle evaluation', () => {
  // Cesium evaluates a tileset style's colour with no feature for tile content that has none
  // (Model.applyColorAndShow, @cesium/engine Model.js).
  it('gives tile content without features white, without throwing', () => {
    const expression = style.color as Cesium.StyleExpression
    const noFeature = undefined as unknown as Cesium.Cesium3DTileFeature
    const reused = new Cesium.Color()
    const colour = expression.evaluateColor(noFeature, reused)

    expect(colour).toBe(reused)
    expect([reused.red, reused.green, reused.blue, reused.alpha]).toEqual([1, 1, 1, 1])
    expect(expression.evaluateColor(noFeature)).toEqual(Cesium.Color.WHITE)
  })

  it('reads each tag at most once per feature, by its own property only', () => {
    const reads = new Map<string, number>()
    evaluate({ ...AT_KSFO, building: 'office', 'building:levels': '7', height: '25' }, reads)

    expect(reads.size).toBeGreaterThan(0)
    for (const [name, count] of reads) {
      expect(count, name).toBe(1)
    }
  })
})

describe('createBuildingStyle bounds', () => {
  const cases: Tags[] = [
    {},
    { building: 'terminal', 'building:levels': '60', height: '500', ...AT_KSFO },
    { building: 'carport', 'building:levels': '60', height: '500', ...AT_KSFO },
    { building: 'garage', 'building:levels': '0', height: '0' },
    { building: 'house', 'cesium#latitude': -89.99999, 'cesium#longitude': 179.99999 },
  ]

  it.each(cases)('keeps every channel near white and alpha at 1 for %o', (tags) => {
    const { rgb, alpha } = evaluate(tags)
    for (const channel of rgb) {
      expect(channel).toBeGreaterThanOrEqual(PACK_CHANNEL_MIN)
      expect(channel).toBeLessThanOrEqual(255)
    }
    expect(alpha).toBe(1)
  })
})

const FACADE_CLASS_COUNT = Object.keys(FacadeClass).length

describe('createBuildingStyle packing headroom', () => {
  it(`has a red code for each of ${FACADE_CLASS_COUNT} classes`, () => {
    expect(PACK_CODE_MAX + 1).toBeGreaterThanOrEqual(FACADE_CLASS_COUNT)
  })

  it('round-trips every class code through the packed colour', () => {
    for (let code = 0; code < FACADE_CLASS_COUNT; code++) {
      expect(decodePackedColour([255 - code, 255 - 5, 255 - 10])).toEqual({
        facadeClass: code,
        levels: 5,
        heightM: 10 * PACK_HEIGHT_STEP_M,
      })
    }
  })
})

/** The palette index a building with these tags gets from its lookup hash. */
function hashState(tags: Tags): number {
  return Math.floor(featureHash(stubFeature(tags)) * PACK_HASH_STATES)
}

describe('featureHash palette states', () => {
  it('gives the same hash for the same position, whatever the other tags', () => {
    const a = hashState({ ...AT_KSFO, building: 'office' })
    const b = hashState({ ...AT_KSFO, building: 'office', 'building:levels': '3' })
    expect(a).toBe(b)
  })

  // On the ion tileset every part feature of one OSM building carries the building's own
  // cesium#latitude/longitude: the parts of the KSFO central garage (relation 15730419, features
  // 65..89 of one tile) all sit at 37.61568, -122.38905 whatever their part tags.
  it('gives every part of one building the same hash', () => {
    const parts: Tags[] = [
      { 'part#building:levels': '3', 'part#height': '12' },
      { 'part#building:levels': '6', 'part#building:min_level': '3', 'part#height': '24', 'part#min_height': '12' },
      { 'part#building:part': 'roof', 'part#height': '41' },
    ]
    const hashes = parts.map((part) => hashState({ ...AT_KSFO, type: 'building', ...part }))
    expect(new Set(hashes).size).toBe(1)
  })

  it('is zero without a position', () => {
    expect(hashState({ building: 'office' })).toBe(0)
    expect(hashState({ building: 'office', 'cesium#latitude': null, 'cesium#longitude': '' })).toBe(0)
  })

  it('spreads neighbouring buildings over every hash state', () => {
    const counts = new Array(PACK_HASH_STATES).fill(0)
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 10; j++) {
        const tags = { 'cesium#latitude': 37.615 + i * 1e-4, 'cesium#longitude': -122.389 + j * 1e-4 }
        counts[hashState(tags)]++
      }
    }
    for (const count of counts) {
      expect(count).toBeGreaterThanOrEqual(15)
    }
  })
})

describe('applyBuildingStyle', () => {
  it('sets the packing style and keeps its colour out of the lit result', () => {
    const tileset = {} as Cesium.Cesium3DTileset
    applyBuildingStyle(tileset)

    expect(tileset.style).toBeInstanceOf(Cesium.Cesium3DTileStyle)
    expect(tileset.colorBlendMode).toBe(Cesium.Cesium3DTileColorBlendMode.MIX)
    expect(tileset.colorBlendAmount).toBe(0)
  })
})

describe('decodePackedColour', () => {
  it('reads white as a generic building with nothing known', () => {
    expect(decodePackedColour([255, 255, 255])).toEqual({
      facadeClass: FacadeClass.GENERIC,
      levels: 0,
      heightM: 0,
    })
  })

  it('reads the darkest packed colour as the largest codes', () => {
    expect(decodePackedColour([PACK_CHANNEL_MIN, PACK_CHANNEL_MIN, PACK_CHANNEL_MIN])).toEqual({
      facadeClass: PACK_CODE_MAX,
      levels: PACK_CODE_MAX,
      heightM: PACK_CODE_MAX * PACK_HEIGHT_STEP_M,
    })
  })
})
