/** Where the lights of an airport stand, from its runways and the lit lines of its taxiways. */

import { LAMP_RULE, type LampLook, type LampRule } from '@/utils/lamps/lampMath'

export interface RunwayEndData {
  id: string
  lat: number
  lon: number
  displacedM: number
  /** X-Plane's code of the approach lights, 0 for none */
  als: number
  tdz: boolean
  /** X-Plane's code of the end identifier lights */
  reil: number
}

export interface AirfieldData {
  elevationM: number
  runways: { widthM: number; centre: boolean; edge: number; ends: [RunwayEndData, RunwayEndData] }[]
  /** Lit lines (codes over 100) and the painted hold lines of runways (code 4), each point latitude and longitude */
  lines: { code: number; points: [number, number][] }[]
  objects: { lat: number; lon: number; kind: number; heading: number; slope: number }[]
}

const WHITE = [1, 0.9, 0.72] as const
const YELLOW = [1, 0.66, 0.16] as const
const RED = [1, 0.1, 0.05] as const
const GREEN = [0.1, 1, 0.45] as const
const BLUE = [0.16, 0.32, 1] as const
const FLASH = [0.85, 0.92, 1] as const

/** Blue and amber lamps keep their colour in the middle */
const isPure = (colour: LampLook['colour']) => colour === BLUE || colour === YELLOW

const edge = (colour: LampLook['colour'], bothWays = false): LampLook => ({
  colour,
  candela: 10_000,
  innerDeg: 8,
  outerDeg: 45,
  side: 0.05,
  bothWays,
  isPure: isPure(colour),
  isHelpedByDay: true,
})
const inset = (colour: LampLook['colour'], bothWays = false): LampLook => ({
  colour,
  candela: 5000,
  innerDeg: 8,
  outerDeg: 40,
  side: 0.003,
  bothWays,
})
const taxi = (colour: LampLook['colour']): LampLook => ({
  colour,
  candela: 200,
  innerDeg: 20,
  outerDeg: 80,
  side: 0.1,
  bothWays: true,
  isPure: isPure(colour),
})
const bar = (colour: LampLook['colour'], candela: number): LampLook => ({
  colour,
  candela,
  innerDeg: 20,
  outerDeg: 80,
  side: 0.05,
  isPure: isPure(colour),
})
const allRound = (colour: LampLook['colour'], candela: number): LampLook => ({
  colour,
  candela,
  innerDeg: 180,
  outerDeg: 180,
  side: 1,
  isPure: isPure(colour),
})
const ahead = (colour: LampLook['colour'], candela: number, side: number): LampLook => ({
  colour,
  candela,
  innerDeg: 12,
  outerDeg: 50,
  side,
})

/** How each kind of airport light looks */
export const AIRPORT_LOOKS = {
  edgeWhite: edge(WHITE),
  edgeWhiteBoth: edge(WHITE, true),
  edgeYellow: edge(YELLOW),
  edgeRed: edge(RED),
  threshold: edge(GREEN),
  runwayEnd: { ...edge(RED), candela: 2500 },
  centreWhite: inset(WHITE),
  centreWhiteBoth: inset(WHITE, true),
  centreRed: inset(RED),
  touchdown: inset(WHITE),
  endFlash: { ...ahead(FLASH, 15_000, 0.03), flash: { periodS: 0.5, litS: 0.1 } },
  approach: ahead(WHITE, 15_000, 0.01),
  approachRed: ahead(RED, 5000, 0.01),
  approachFlash: { ...ahead(FLASH, 25_000, 0.03), flash: { periodS: 0.5, litS: 0.1 } },
  papiWhite: ahead(WHITE, 15_000, 0.002),
  papiRed: ahead(RED, 15_000, 0.002),
  taxiGreen: taxi(GREEN),
  taxiAmber: taxi(YELLOW),
  taxiEdge: allRound(BLUE, 5),
  hazardRed: allRound(RED, 10),
  hold: bar(YELLOW, 25),
  guard: { ...bar(YELLOW, 300), flash: { periodS: 1.2, litS: 0.6 } },
  stopBar: bar(RED, 300),
} satisfies Record<string, LampLook>

export type AirportLampKind = keyof typeof AIRPORT_LOOKS

/** An airport light at its place */
export interface AirportLamp {
  kind: AirportLampKind
  lat: number
  lon: number
  /** Height over the ground, metres */
  upM: number
  /** Level direction its beam points in, east and north; 0, 0 all round */
  facing: readonly [number, number]
  /** How far the beam points up, degrees */
  riseDeg: number
  shiftS: number
  rule: LampRule
  /** The threshold whose height it has where the ground falls away, as latitude and longitude */
  levelWith?: readonly [number, number]
}

type Point = readonly [number, number]

const FT = 0.3048
const M_PER_DEG_LAT = 110_990
const EDGE_SPACING_M = 200 * FT
const CENTRE_SPACING_M = 50 * FT
const CAUTION_M = 2000 * FT

/** Level metres round a place, east and north */
class Ground {
  private readonly perDegLon: number
  constructor(
    private readonly lat0: number,
    private readonly lon0: number,
  ) {
    this.perDegLon = 111_320 * Math.cos((lat0 * Math.PI) / 180) * 1.0012
  }
  toMetres(lat: number, lon: number): Point {
    return [(lon - this.lon0) * this.perDegLon, (lat - this.lat0) * M_PER_DEG_LAT]
  }
  toDegrees([east, north]: Point): Point {
    return [this.lat0 + north / M_PER_DEG_LAT, this.lon0 + east / this.perDegLon]
  }
}

interface LampOptions {
  facing?: Point
  riseDeg?: number
  upM?: number
  shiftS?: number
  rule?: LampRule
  levelWith?: Point
}

/** Collects the lamps of an airport */
class Layout {
  readonly lamps: AirportLamp[] = []
  private readonly taken = new Set<string>()
  constructor(readonly ground: Ground) {}

  add(kind: AirportLampKind, at: Point, options: LampOptions = {}): void {
    const [lat, lon] = this.ground.toDegrees(at)
    const { facing = [0, 0], riseDeg = 0, upM = 0.1, shiftS = 0, rule = LAMP_RULE.plain, levelWith } = options
    this.lamps.push({ kind, lat, lon, upM, facing, riseDeg, shiftS, rule, levelWith })
  }

  /** Whether no lamp of a kind was yet put within some metres; the place is taken from then on */
  take(kind: string, [east, north]: Point, gapM: number): boolean {
    const x = Math.round(east / gapM)
    const y = Math.round(north / gapM)
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) if (this.taken.has(`${kind} ${x + i} ${y + j}`)) return false
    }
    this.taken.add(`${kind} ${x} ${y}`)
    return true
  }
}

/** One end of a runway seen by an aircraft that lands over it */
interface Approach {
  data: RunwayEndData
  widthM: number
  /** A place some metres past the runway's end, and some to the left of its line */
  at: (pastM: number, leftM: number) => Point
  /** Where the light of its lamps goes: toward the aircraft */
  facing: Point
  threshold: Point
}

function approachOf(data: RunwayEndData, from: Point, inward: Point, widthM: number): Approach {
  const at = (pastM: number, leftM: number): Point => [
    from[0] + inward[0] * pastM - inward[1] * leftM,
    from[1] + inward[1] * pastM + inward[0] * leftM,
  ]
  return { data, widthM, at, facing: [-inward[0], -inward[1]], threshold: at(data.displacedM, 0) }
}

const RUNWAY: LampOptions = { rule: LAMP_RULE.stepped, upM: 0.35, riseDeg: 4 }

/** The colour an aircraft sees an edge light in, by how far along its run the light is */
function edgeKind(pastM: number, lengthM: number, displacedM: number): AirportLampKind {
  if (pastM < displacedM - 1) return 'edgeRed'
  return lengthM - pastM < Math.min(CAUTION_M, lengthM / 2) ? 'edgeYellow' : 'edgeWhite'
}

function centreKind(pastM: number, lengthM: number, index: number): AirportLampKind {
  const leftM = lengthM - pastM
  if (leftM <= 1000 * FT) return 'centreRed'
  return leftM <= 3000 * FT && Math.floor(index / 2) % 2 === 0 ? 'centreRed' : 'centreWhite'
}

function addRun(layout: Layout, a: Approach, b: Approach, lengthM: number, hasCentre: boolean): void {
  const count = Math.ceil(lengthM / EDGE_SPACING_M)
  for (let i = 0; i <= count; i++) {
    const s = (i * lengthM) / count
    for (const side of [-1, 1]) {
      const place = a.at(s, side * (a.widthM / 2 + 1.5))
      layout.add(edgeKind(s, lengthM, a.data.displacedM), place, { ...RUNWAY, facing: a.facing })
      layout.add(edgeKind(lengthM - s, lengthM, b.data.displacedM), place, { ...RUNWAY, facing: b.facing })
    }
  }
  if (!hasCentre) return
  const flush = { ...RUNWAY, upM: 0.05 }
  for (let i = 1, s = 75 * FT; s < lengthM - 20; i++, s += CENTRE_SPACING_M) {
    const place = a.at(s, 0.6)
    layout.add(centreKind(s, lengthM, i), place, { ...flush, facing: a.facing })
    layout.add(centreKind(lengthM - s, lengthM, i), place, { ...flush, facing: b.facing })
  }
}

function addEnd(layout: Layout, end: Approach): void {
  const { data, widthM, at, facing } = end
  const away: Point = [-facing[0], -facing[1]]
  const isDisplaced = data.displacedM > 1
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const place = at(-0.9, side * (widthM / 2 - k * 10 * FT))
      layout.add('runwayEnd', place, { ...RUNWAY, facing: away })
      if (!isDisplaced) layout.add('threshold', place, { ...RUNWAY, facing })
    }
    for (let k = 0; isDisplaced && k < 5; k++) {
      layout.add('threshold', at(data.displacedM, side * (widthM / 2 + 3 + k * 10 * FT)), { ...RUNWAY, facing })
    }
    if (data.reil === 1 || data.reil === 2) {
      layout.add('endFlash', at(data.displacedM, side * (widthM / 2 + 40 * FT)), { ...RUNWAY, upM: 0.9, facing })
    }
  }
}

function addTouchdown(layout: Layout, { data, at, facing }: Approach): void {
  for (let s = 100 * FT; s <= 3000 * FT; s += 100 * FT) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const place = at(data.displacedM + s, side * (36 + k * 5) * FT)
        layout.add('touchdown', place, { ...RUNWAY, upM: 0.05, facing })
      }
    }
  }
}

/** The approach lights X-Plane's codes stand for; those left out are drawn as none */
const APPROACH_SYSTEMS: Readonly<Record<number, { bars: 'alsf1' | 'alsf2' | 'short'; flashFt: readonly number[] }>> = {
  1: { bars: 'alsf1', flashFt: stations(1000, 2400, 100) },
  2: { bars: 'alsf2', flashFt: stations(1000, 2400, 100) },
  5: { bars: 'short', flashFt: stations(1600, 2400, 200) },
  6: { bars: 'short', flashFt: stations(1000, 1400, 200) },
  8: { bars: 'short', flashFt: stations(1600, 2400, 200) },
  9: { bars: 'short', flashFt: stations(1000, 1400, 200) },
  10: { bars: 'short', flashFt: [] },
}

function stations(from: number, to: number, step: number): number[] {
  return Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step)
}

function addApproach(layout: Layout, end: Approach): void {
  const system = APPROACH_SYSTEMS[end.data.als]
  if (!system) return
  const { data, at, facing, threshold, widthM } = end
  const shared = { rule: LAMP_RULE.stepped, facing, riseDeg: 5, levelWith: layout.ground.toDegrees(threshold) }
  const addBar = (
    kind: AirportLampKind,
    stationFt: number,
    offFt: number,
    count: number,
    gapFt: number,
    shiftS = 0,
  ) => {
    const upM = stationFt * FT > data.displacedM ? 1.5 : 0.05
    for (let k = 0; k < count; k++) {
      const leftM = (offFt + (k - (count - 1) / 2) * gapFt) * FT
      layout.add(kind, at(data.displacedM - stationFt * FT, leftM), { ...shared, upM, shiftS })
    }
  }
  const isLong = system.bars !== 'short'
  for (const station of isLong ? stations(100, 2400, 100) : stations(200, 1400, 200)) {
    addBar('approach', station, 0, 5, isLong ? 3.4 : 2.5)
    if (system.bars !== 'alsf2' || station >= 1000) continue
    for (const side of [-1, 1]) addBar('approachRed', station, side * 36, 3, 5)
  }
  for (const side of [-1, 1]) {
    addBar('approach', 1000, side * (isLong ? 30 : 27.5), isLong ? 8 : 5, isLong ? 5 : 2.5)
    if (system.bars === 'alsf2') addBar('approach', 500, side * 20, 4, 5)
  }
  const { flashFt } = system
  // The flash runs toward the runway, twice a second, and is over in half the period.
  for (const [i, station] of flashFt.entries()) addBar('approachFlash', station, 0, 1, 0, (i * 0.25) / flashFt.length)
  for (let k = 0; k <= 20; k++) {
    layout.add('threshold', at(data.displacedM - 1, (k / 20 - 0.5) * widthM), { ...shared, upM: 0.1 })
  }
}

function addRunway(layout: Layout, { widthM, centre, edge: edgeCode, ends }: AirfieldData['runways'][number]): void {
  if (edgeCode === 0) return
  const [a, b] = ends.map(({ lat, lon }) => layout.ground.toMetres(lat, lon))
  const lengthM = Math.hypot(b[0] - a[0], b[1] - a[1])
  const u: Point = [(b[0] - a[0]) / lengthM, (b[1] - a[1]) / lengthM]
  const first = approachOf(ends[0], a, u, widthM)
  const second = approachOf(ends[1], b, [-u[0], -u[1]], widthM)
  addRun(layout, first, second, lengthM, centre)
  for (const end of [first, second]) {
    addEnd(layout, end)
    if (end.data.tdz) addTouchdown(layout, end)
    addApproach(layout, end)
  }
}

/** Calls back at even steps along a line from a place on it on, with the line's direction there */
function walk(
  line: Point[],
  startM: number,
  stepM: number,
  visit: (at: Point, along: Point, index: number) => void,
): void {
  let next = startM
  let index = 0
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1], line[i]]
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    if (length === 0) continue
    const along: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    for (; next < length; next += stepM) visit([from[0] + along[0] * next, from[1] + along[1] * next], along, index++)
    next -= length
  }
}

interface LineLights {
  kinds: readonly AirportLampKind[]
  stepM: number
  /** Least distance to another of its kind, metres: lines of neighbouring pavements run on top of each other */
  gapM: number
  /** Whether its light goes to the right of the line, where the taxiway is, and not along it */
  isBar?: boolean
  /** How many lamps stand in the middle of the line; absent for lamps along all of it */
  middle?: number
  rule?: LampRule
}

const STOP_BAR: LineLights = { kinds: ['stopBar'], stepM: 3, gapM: 1, isBar: true, rule: LAMP_RULE.lowVisibility }
const LINE_LIGHTS: Readonly<Record<number, readonly LineLights[]>> = {
  4: [STOP_BAR],
  101: [{ kinds: ['taxiGreen'], stepM: 15.2, gapM: 3, rule: LAMP_RULE.stepped }],
  102: [{ kinds: ['taxiEdge'], stepM: 30, gapM: 6 }],
  103: [{ kinds: ['hold'], stepM: 1.5, gapM: 0.5, isBar: true, middle: 3, rule: LAMP_RULE.stepped }],
  104: [{ kinds: ['guard'], stepM: 3, gapM: 1, isBar: true, rule: LAMP_RULE.goodVisibility }, STOP_BAR],
  105: [{ kinds: ['taxiGreen', 'taxiAmber'], stepM: 15.2, gapM: 3, rule: LAMP_RULE.stepped }],
  106: [{ kinds: ['hazardRed'], stepM: 15, gapM: 6 }],
  107: [{ kinds: ['taxiGreen'], stepM: 15.2, gapM: 3, rule: LAMP_RULE.stepped }],
  108: [{ kinds: ['taxiGreen', 'taxiAmber'], stepM: 15.2, gapM: 3, rule: LAMP_RULE.stepped }],
}

/** Longest string of hold lights that is a bar across a taxiway; the data also has some along the edge of an apron */
const LONGEST_BAR_M = 150

const lengthOf = (line: Point[]) =>
  line.slice(1).reduce((sum, [e, n], i) => sum + Math.hypot(e - line[i][0], n - line[i][1]), 0)

function addLine(layout: Layout, line: Point[], lights: LineLights): void {
  const { kinds, stepM, gapM, isBar, middle, rule } = lights
  const lengthM = lengthOf(line)
  if (isBar && lengthM > LONGEST_BAR_M) return
  const startM = middle ? Math.max((lengthM - (middle - 1) * stepM) / 2, 0) : 0
  walk(line, startM, stepM, (at, along, index) => {
    if (middle && index >= middle) return
    if (!layout.take(kinds[0], at, gapM)) return
    const kind = kinds[index % kinds.length]
    const isAllRound = AIRPORT_LOOKS[kind].outerDeg === 180
    const facing: Point = isAllRound ? [0, 0] : isBar ? [along[1], -along[0]] : along
    // Neighbours of a guard bar flash by turns.
    layout.add(kind, at, {
      facing,
      rule,
      upM: isAllRound ? 0.35 : 0.05,
      shiftS: kind === 'guard' ? (index % 2) * 0.6 : 0,
    })
  })
}

/** Height and heading of the four units of a PAPI beside the runway: the two nearer the runway show red on the path */
function addPapi(layout: Layout, { lat, lon, heading, kind }: AirfieldData['objects'][number]): void {
  if (kind !== 2 && kind !== 3) return
  const middle = layout.ground.toMetres(lat, lon)
  const toward = (heading * Math.PI) / 180
  const facing: Point = [-Math.sin(toward), -Math.cos(toward)]
  const nearer = kind === 2 ? 1 : -1
  for (let k = 0; k < 4; k++) {
    const right = (k - 1.5) * 9
    const at: Point = [middle[0] - facing[1] * right, middle[1] + facing[0] * right]
    layout.add(right * nearer > 0 ? 'papiRed' : 'papiWhite', at, { ...RUNWAY, upM: 0.9, riseDeg: 3, facing })
  }
}

/** How near a stop bar a steady hold bar marks the same place, metres */
const SAME_HOLD_M = 8

/** Has the stop bars take the place of the hold bars beside them */
function yieldToStopBars(lamps: AirportLamp[], ground: Ground): void {
  const at = ({ lat, lon }: AirportLamp) => ground.toMetres(lat, lon)
  const stops = lamps.filter(({ kind }) => kind === 'stopBar').map(at)
  for (const lamp of lamps) {
    if (lamp.kind !== 'hold') continue
    const [x, y] = at(lamp)
    if (stops.some(([e, n]) => Math.hypot(e - x, n - y) < SAME_HOLD_M)) lamp.rule = LAMP_RULE.steppedGoodVisibility
  }
}

/** Merges the two lamps of one housing that show the same white both ways */
function mergeBothWays(lamps: AirportLamp[]): AirportLamp[] {
  const merged: AirportLamp[] = []
  for (let i = 0; i < lamps.length; i++) {
    const lamp = lamps[i]
    const other = lamps[i + 1]
    const isPair = other?.kind === lamp.kind && other.lat === lamp.lat && other.lon === lamp.lon
    if (isPair && (lamp.kind === 'edgeWhite' || lamp.kind === 'centreWhite')) {
      merged.push({ ...lamp, kind: `${lamp.kind}Both`, riseDeg: 0 })
      i++
    } else merged.push(lamp)
  }
  return merged
}

/**
 * The lights of an airport. Only runways the data marks as lit have any.
 *
 * @param airfield - Its runways, lit lines and light objects
 */
export function airportLamps(airfield: AirfieldData): AirportLamp[] {
  const first = airfield.runways[0]?.ends[0]
  if (!first) return []
  const layout = new Layout(new Ground(first.lat, first.lon))
  for (const runway of airfield.runways) addRunway(layout, runway)
  for (const { code, points } of airfield.lines) {
    const line = points.map(([lat, lon]) => layout.ground.toMetres(lat, lon))
    for (const lights of LINE_LIGHTS[code] ?? []) addLine(layout, line, lights)
  }
  for (const object of airfield.objects) addPapi(layout, object)
  yieldToStopBars(layout.lamps, layout.ground)
  return mergeBothWays(layout.lamps)
}
