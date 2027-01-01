import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { FOV_MAX, FOV_MIN } from '@/constants'
import {
  cellsRound,
  createGlassRamp,
  createLattice,
  drawsGlass,
  dropScale,
  GLASS_CELLS_MRAD,
  type GlassLattice,
  GlassPattern,
  type GlassRamp,
  glassDensity,
  glassFade,
  leastSteepClimb,
  stepGlassRamp,
  stepLattice,
  streakBearing,
  streakWind,
  viewStreaks,
} from '@/hooks/weather/cabGlass'
import { CAB_GLASS_FS } from '@/hooks/weather/cabGlass.glsl'
import type { Precipitation, PrecipitationType } from '@/types'
import { DROP_FRAME_MAX_S, dropFrameSeconds, dropTargets } from '@/utils/precipitationDrops'

const TURN = 2 * Math.PI

function densityOf(types: Precipitation[], slider = 1): number {
  return glassDensity(
    dropTargets({ active: types.length > 0, types, hasThunderstorm: false, blowingSnow: null }, slider, 1).rain.rateMmH,
  )
}

const report = (type: PrecipitationType, intensity: Precipitation['intensity'] = 'heavy'): Precipitation => ({
  type,
  intensity,
  code: '',
})

describe('the density of the droplets', () => {
  it.each([
    ['rain', 1],
    ['drizzle', 1],
    ['hail', 1],
    ['unknown', 1],
    ['snow', 0],
    ['ice', 0],
  ] as const)('with heavy %s is %s', (type, expected) => {
    expect(densityOf([report(type)])).toBe(expected)
  })

  it('grows with the rain rate, and is 0 without precipitation', () => {
    const [light, moderate] = [densityOf([report('rain', 'light')]), densityOf([report('rain', 'moderate')])]
    expect(densityOf([])).toBe(0)
    expect(light).toBeGreaterThan(0.2)
    expect(moderate).toBeGreaterThan(light)
    expect(moderate).toBeLessThan(1)
  })

  it('is that of the rain when snow falls with it, whatever the Precipitation Intensity', () => {
    const mixed = [report('snow'), report('rain', 'light')]
    expect(densityOf(mixed)).toBe(densityOf([report('rain', 'light')]))
    expect(densityOf(mixed, 2)).toBe(densityOf(mixed, 0.5))
  })
})

describe('drawsGlass', () => {
  const on = {
    showWeatherEffects: true,
    showPrecipitation: true,
    showGlassDroplets: true,
    stageQuality: 'high',
  } as const

  it.each([
    ['high', true],
    ['medium', true],
    ['low', false],
  ] as const)('at %s quality is %s', (stageQuality, expected) => {
    expect(drawsGlass({ ...on, stageQuality })).toBe(expected)
  })

  it.each(['showWeatherEffects', 'showPrecipitation', 'showGlassDroplets'] as const)('is false with %s off', (name) => {
    expect(drawsGlass({ ...on, [name]: false })).toBe(false)
  })
})

describe('stepGlassRamp', () => {
  function run(ramp: GlassRamp, target: number, seconds: number, dtS = 0.25): number {
    for (let i = 0; i < seconds / dtS; i++) stepGlassRamp(ramp, target, dtS)
    return ramp.wetness
  }

  it('wets the glass in 8 seconds', () => {
    const ramp = createGlassRamp()
    expect(run(ramp, 1, 4)).toBeCloseTo(0.5, 10)
    expect(run(ramp, 1, 3.75)).toBeLessThan(1)
    expect(run(ramp, 1, 0.25)).toBe(1)
  })

  it.each([1, 0.3])('dries glass of wetness %s in 30 seconds', (wetness) => {
    const ramp = createGlassRamp()
    run(ramp, wetness, 8)
    expect(run(ramp, 0, 15)).toBeCloseTo(wetness / 2, 10)
    expect(run(ramp, 0, 14.75)).toBeGreaterThan(0)
    expect(run(ramp, 0, 0.25)).toBe(0)
  })

  it('goes from light to heavy rain in 8 seconds', () => {
    const ramp = createGlassRamp()
    run(ramp, 0.3, 8)
    expect(run(ramp, 1, 4)).toBeCloseTo(0.65, 10)
    expect(run(ramp, 1, 4)).toBe(1)
  })

  it('turns half way without a jump', () => {
    const ramp = createGlassRamp()
    run(ramp, 1, 4)
    stepGlassRamp(ramp, 0, 0.25)
    expect(ramp.wetness).toBeLessThan(0.5)
    expect(ramp.wetness).toBeGreaterThan(0.49)
    const before = ramp.wetness
    stepGlassRamp(ramp, 1, 0.25)
    expect(ramp.wetness).toBeGreaterThan(before)
    expect(ramp.wetness - before).toBeLessThan(0.02)
  })

  it('counts one long frame as the drops do', () => {
    const ramp = createGlassRamp()
    stepGlassRamp(ramp, 1, dropFrameSeconds(60_000))
    expect(ramp.wetness).toBeCloseTo(DROP_FRAME_MAX_S / 8, 10)
  })

  it('stops at the target in a step longer than the ramp', () => {
    const ramp = createGlassRamp()
    stepGlassRamp(ramp, 0.6, 100)
    expect(ramp.wetness).toBe(0.6)
    stepGlassRamp(ramp, 0, 100)
    expect(ramp.wetness).toBe(0)
  })
})

describe('the fade by pitch', () => {
  it('leaves level glass whole and steep glass clear, up and down alike', () => {
    expect([0, 1.7, 2.7, 50].map(glassFade)).toEqual([1, 1, 0, 0])
    expect(glassFade(2.2)).toBeCloseTo(0.5, 10)
    expect([-1, -2, -3].map(glassFade)).toEqual([1, 2, 3].map(glassFade))
  })

  it('takes the least steep line of sight in the view', () => {
    const half = Math.tan(Cesium.Math.toRadians(20))
    const climb = (degrees: number) => leastSteepClimb(Cesium.Math.toRadians(degrees), half, 0)
    expect(climb(10)).toBe(0)
    expect(climb(-10)).toBe(0)
    expect(climb(65)).toBeCloseTo(1, 10)
    expect(climb(-65)).toBeCloseTo(1, 10)
  })
})

/** The streaks' turn in a wind of a speed, blowing towards a bearing of 2 radians */
function turningAt(speed: number) {
  return streakWind({ x: speed * Math.sin(2), y: speed * Math.cos(2) }, { towards: 0, turn: 0 })
}

/** A difference of bearings, the short way round */
const apart = (a: number, b: number) => Cesium.Math.negativePiToPi(a - b)

const BEARINGS = Array.from({ length: 721 }, (_, i) => -Math.PI + (i * TURN) / 720)
const LATITUDES = [-1.7, -1, -0.5, -0.01, 0, 0.01, 0.5, 1, 1.7]

describe('the bearing that labels a streak', () => {
  it.each([0, 5, 15, 25])('rises with the bearing and goes once round the glass in %s m/s of wind', (speed) => {
    const { towards, turn } = turningAt(speed)
    for (const latitude of LATITUDES) {
      const labels = BEARINGS.map((bearing) => streakBearing(bearing, latitude, towards, turn))
      const rises = labels.slice(1).map((label, i) => apart(label, labels[i]))
      expect(Math.min(...rises)).toBeGreaterThan(0)
      expect(rises.reduce((sum, rise) => sum + rise, 0)).toBeCloseTo(TURN, 8)
    }
  })

  it.each([0, 5, 15, 25])('is the bearing at the horizon in %s m/s of wind', (speed) => {
    const { towards, turn } = turningAt(speed)
    for (const bearing of BEARINGS) expect(apart(streakBearing(bearing, 0, towards, turn), bearing)).toBeCloseTo(0, 10)
  })

  it('leans with the wind across the view near the horizon', () => {
    const { towards, turn } = turningAt(10)
    for (const bearing of BEARINGS) {
      const leaned = bearing + 0.07 * 10 * Math.sin(towards - bearing) * 0.01
      expect(apart(streakBearing(bearing, 0.01, towards, turn), leaned)).toBeCloseTo(0, 4)
    }
  })

  it('is the bearing without wind', () => {
    const wind = streakWind({ x: -0, y: -0 }, { towards: 1, turn: 1 })
    expect(wind).toEqual({ towards: 0, turn: 0 })
    for (const latitude of LATITUDES) {
      for (const bearing of BEARINGS) expect(apart(streakBearing(bearing, latitude, 0, 0), bearing)).toBeCloseTo(0, 10)
    }
  })

  it('turns no further past the strongest wind that turns it', () => {
    expect(turningAt(25).turn).toBe(0.8)
    expect(turningAt(5).turn).toBeCloseTo(0.35, 10)
    expect(turningAt(5).towards).toBeCloseTo(2, 10)
  })
})

describe('the glass shader', () => {
  const runner = CAB_GLASS_FS.slice(CAB_GLASS_FS.indexOf('Runner runnerAt('), CAB_GLASS_FS.indexOf('bool wiped('))

  it('turns the streaks by the place on the glass, never by the height of the pattern', () => {
    expect(runner).toContain('float grow = exp(-u_wind.y * glass.y);')
    const windLines = CAB_GLASS_FS.split('\n').filter((line) => line.includes('u_wind.'))
    expect(windLines).toHaveLength(2)
    for (const line of windLines) {
      expect(runner).toContain(line)
      expect(line).not.toContain('streakHeight')
    }
  })

  it('beads a trail at one spacing all along its run, whatever caps the width of its drop', () => {
    const streaks = CAB_GLASS_FS.slice(CAB_GLASS_FS.indexOf('void streaks('), CAB_GLASS_FS.indexOf('bool insideCab('))
    expect(runner).toContain('float size = 0.001 * u_streaks.y * u_scale * (0.65 + 0.6 * b.z);')
    expect(runner).toContain('float head = min(size, 0.3 * width / stretch);')
    expect(streaks).toContain('float gap = run.size * 1.9;')
    expect(streaks).toContain('float link = streakHeight(glass) * u_scale / gap;')
    expect(streaks.match(/run\.size/g)).toHaveLength(1)
  })

  it('narrows the wobble of a path with its column, and never widens it', () => {
    expect(runner).toContain(
      'float wobble = 0.13 * sin(y * 23.0 + a.x * 40.0) + 0.08 * sin(y * 61.0 + a.y * 40.0) + 0.03 * sin(y * 140.0 + a.z * 40.0);',
    )
    expect(runner).toContain('float path = 0.5 + min(stretch, 1.0) * wobble;')
  })

  it('keeps a drop its width where the wind stretches its column', () => {
    expect(runner).toContain('(fract(x) - path) * width / stretch')
    expect(runner).toContain('0.3 * width / stretch')
  })
})

/** Tangent of half the vertical view of a 16:9 picture */
const halfViewTan = (fovDeg: number) => Math.tan(Cesium.Math.toRadians(fovDeg / 2)) * (9 / 16)

const VIEWS = Array.from({ length: FOV_MAX - FOV_MIN + 1 }, (_, i) => FOV_MIN + i)

describe('the size of the drops', () => {
  it.each(GLASS_CELLS_MRAD)('keeps its share of the picture at every zoom, for cells of %s mrad', (cellMrad) => {
    const shares = VIEWS.map((fov) => TURN / cellsRound(cellMrad, dropScale(halfViewTan(fov))) / halfViewTan(fov))
    for (let i = 1; i < shares.length; i++) expect(Math.abs(shares[i] / shares[i - 1] - 1)).toBeLessThan(0.02)
    expect(Math.max(...shares) / Math.min(...shares)).toBeLessThan(1.04)
  })

  it('is the look at a view of 60 degrees', () => {
    expect(dropScale(halfViewTan(60))).toBeCloseTo(0.42, 2)
  })
})

/** The cell at a bearing, as the shader finds it, and how far across it the bearing lies */
function cellAt(
  { count, offset, base }: Pick<GlassLattice, 'count' | 'offset' | 'base'>,
  azimuth: number,
): { at: number; key: number } {
  const wrapped = Math.atan2(Math.sin(azimuth), Math.cos(azimuth))
  const at = (wrapped * count) / TURN + offset
  const cell = Math.floor(at)
  const key = ((((cell - base) % count) + count) % count) + base
  return { at: key + at - cell, key }
}

describe('the streaks through a zoom in wind', () => {
  const AZIMUTH = 0.4
  const { towards, turn } = turningAt(15)
  const behindOf = (bearing: number, latitude: number) =>
    streakBearing(bearing, latitude, towards, turn) - streakBearing(bearing - Math.PI, latitude, towards, turn)

  /** Zooms in to a scale of 0.2 and back with the middle of the view at a latitude, calling back at each step */
  function zoom(pattern: GlassPattern, latitude: number, seen: (label: number) => void = () => {}): void {
    const label = streakBearing(AZIMUTH, latitude, towards, turn)
    const down = Array.from({ length: 1609 }, (_, i) => 0.999 ** i)
    for (const scale of [...down, ...down.toReversed()]) {
      pattern.follow(AZIMUTH, label, behindOf(AZIMUTH, latitude), latitude, scale)
      seen(label)
    }
  }

  const columns = ({ uniform }: GlassPattern, bearing: number) => {
    const { x: count, y: offset, w: base } = uniform[GLASS_CELLS_MRAD.length - 1]
    return cellAt({ count, offset, base }, bearing).at
  }

  it('holds the column in the middle of the view', () => {
    const pattern = new GlassPattern()
    pattern.follow(AZIMUTH, streakBearing(AZIMUTH, -0.5, towards, turn), behindOf(AZIMUTH, -0.5), -0.5, 1)
    const middle = columns(pattern, streakBearing(AZIMUTH, -0.5, towards, turn))
    zoom(pattern, -0.5, (label) => expect(columns(pattern, label)).toBeCloseTo(middle, 6))
  })

  it('leaves a point of the glass in its column, whatever the zooms did to the height of the pattern', () => {
    const pattern = new GlassPattern()
    pattern.follow(AZIMUTH, streakBearing(AZIMUTH, -0.5, towards, turn), behindOf(AZIMUTH, -0.5), -0.5, 1)
    const fixed = streakBearing(1.1, -0.3, towards, turn)
    const column = columns(pattern, fixed)
    for (const latitude of [-0.5, 0.2, -1.2]) zoom(pattern, latitude)
    expect(columns(pattern, fixed)).toBeCloseTo(column, 6)
  })
})

describe('the join of the streaks in a strong wind', () => {
  const { towards, turn } = turningAt(20)
  /** A 16:9 view some degrees wide and pitched: the tangents of half of it each way, and the pitch in radians */
  const viewOf = (width: number, pitch: number) => {
    const x = Math.tan(Cesium.Math.toRadians(width / 2))
    return { x, y: (x * 9) / 16, pitch: Cesium.Math.toRadians(pitch) }
  }
  type View = ReturnType<typeof viewOf>
  /** The steepest climb at which there is still a window with drops on it */
  const STEEPEST = 2.7
  const label = (bearing: number, latitude: number) => streakBearing(bearing, latitude, towards, turn)

  /** The point of the glass seen at a point of the picture, -1 to 1 each way */
  function glassAt(view: View, heading: number, x: number, y: number): { bearing: number; latitude: number } {
    const level = Math.cos(view.pitch) - y * view.y * Math.sin(view.pitch)
    const up = Math.sin(view.pitch) + y * view.y * Math.cos(view.pitch)
    return {
      bearing: heading + Math.atan2(x * view.x, level),
      latitude: Math.asinh(up / Math.hypot(level, x * view.x)),
    }
  }

  function isInPicture(
    view: View,
    heading: number,
    { bearing, latitude }: { bearing: number; latitude: number },
  ): boolean {
    const climb = Math.sinh(latitude)
    const along = Math.cos(bearing - heading)
    const ahead = along * Math.cos(view.pitch) + climb * Math.sin(view.pitch)
    const across = Math.sin(bearing - heading) / ahead
    const above = (climb * Math.cos(view.pitch) - along * Math.sin(view.pitch)) / ahead
    return ahead > 0 && Math.abs(across) <= view.x && Math.abs(above) <= view.y && Math.abs(climb) <= STEEPEST
  }

  const spread = (count: number) => Array.from({ length: count }, (_, i) => (2 * i) / (count - 1) - 1)

  // A view 90 degrees wide pitched -85, -88 or +85 is left out: every bearing is in its picture, so a join that turns
  // with the camera has to cross it, wherever it is put.
  const VIEWS_PITCHED = [
    [60, -45],
    [FOV_MAX, -45],
    ...[-80, -85, -88, 80, 85].map((pitch) => [60, pitch]),
    [90, -80],
    [90, 80],
  ]

  // At 60 degrees no point lies half a turn of label from the middle; at the widest view the app offers, some do.
  it.each(
    VIEWS_PITCHED.flatMap(([width, pitch]) => [0, 45, 90, 135, 180, 225, 270, 315].map((off) => [width, pitch, off])),
  )(
    'keeps every cell in a view %s deg wide pitched %s deg while it turns, %s deg off the wind',
    (width, pitch, off) => {
      expect(turn).toBe(0.8)
      const view = viewOf(width, pitch)
      const start = towards + Cesium.Math.toRadians(off)
      const points = [0, 10, 20, 30]
        .flatMap((degrees) =>
          spread(41).flatMap((x) => spread(23).map((y) => glassAt(view, start + Cesium.Math.toRadians(degrees), x, y))),
        )
        .filter(({ latitude }) => Math.abs(Math.sinh(latitude)) <= STEEPEST)
      const pattern = new GlassPattern()
      const first = new Map<number, number>()
      const worst = { cells: 0, degrees: 0, fade: 1 }
      const streaks = { azimuth: 0, behind: 0 }
      const middle = Math.asinh(Math.tan(view.pitch))
      for (let degrees = 0; degrees <= 30; degrees++) {
        const heading = start + Cesium.Math.toRadians(degrees)
        const azimuth = Cesium.Math.negativePiToPi(heading)
        viewStreaks(azimuth, middle, { towards, turn }, streaks)
        pattern.follow(azimuth, streaks.azimuth, streaks.behind, middle, dropScale(view.y))
        const { x: count, y: offset, w: base } = pattern.uniform[GLASS_CELLS_MRAD.length - 1]
        points.forEach((point, i) => {
          if (!isInPicture(view, heading, point)) return
          const { key } = cellAt({ count, offset, base }, label(point.bearing, point.latitude))
          const cells = Math.abs(key - (first.get(i) ?? key))
          if (cells > worst.cells) Object.assign(worst, { cells, degrees, fade: glassFade(Math.sinh(point.latitude)) })
          if (!first.has(i)) first.set(i, key)
        })
      }
      expect(first.size).toBeGreaterThan(points.length / 3)
      expect(worst).toEqual({ cells: 0, degrees: 0, fade: 1 })
    },
  )
})

describe('stepLattice', () => {
  it.each([0, 1.3, Math.PI, -Math.PI + 0.01])('keeps every cell in view as the camera turns past %s', (start) => {
    const lattice = createLattice(10)
    stepLattice(lattice, start, 0.83, Math.PI)
    stepLattice(lattice, start, 0.8, Math.PI)
    const seen = cellAt(lattice, start + 0.2)
    for (let turned = 0; turned <= 0.8; turned += 0.05) {
      stepLattice(lattice, start + turned, 0.8, Math.PI)
      expect(cellAt(lattice, start + 0.2).key).toBe(seen.key)
      expect(cellAt(lattice, start + 0.2).at).toBeCloseTo(seen.at, 6)
    }
  })

  it.each([0, 2, Math.PI, -3])(
    'holds the middle of the view and moves its edge smoothly in a zoom at %s',
    (azimuth) => {
      const lattice = createLattice(10)
      stepLattice(lattice, azimuth, 1, Math.PI)
      const middle = cellAt(lattice, azimuth).at
      let edge = cellAt(lattice, azimuth + 0.4).at
      for (let scale = 1; scale > 0.2; scale *= 0.999) {
        stepLattice(lattice, azimuth, scale, Math.PI)
        expect(cellAt(lattice, azimuth).at).toBeCloseTo(middle, 6)
        const next = cellAt(lattice, azimuth + 0.4).at
        expect(Math.abs(next - edge)).toBeLessThan(0.45)
        edge = next
      }
    },
  )
})
