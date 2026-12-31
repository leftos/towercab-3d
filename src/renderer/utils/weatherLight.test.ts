import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { WEATHER_STAGE_FOG_TINTS } from '@/constants'
import { groundShare, lightLevel } from '@/utils/naturalLight'
import { glowPowerAt } from '@/utils/naturalSky'
import { createSkyColours, decode, skyColourAt, writeSkyColours } from '@/utils/naturalSkyColours'
import { ViewWeatherLight, type WeatherLightInputs, weatherLevel } from '@/utils/weatherLight'
import type { FogTint } from '@/utils/weatherStage'

const CLEAR: WeatherLightInputs = {
  rotation: Cesium.Matrix3.IDENTITY,
  fog: { density: 0.001, tint: WEATHER_STAGE_FOG_TINTS.fog, cover: 0 },
  cloudCover: 0,
  sheenCover: 0,
  rainMmH: 0,
}
const OVERCAST = { cloudCover: 1 }

const fogOf = (tint: FogTint, cover: number) => ({ density: 0.001, tint, cover })

/** The light of a view with the sun in the west at a height, and what it reads */
function viewAt(sunDeg: number, changes: Partial<WeatherLightInputs> = {}, enableLighting = true) {
  // Unless a test says otherwise, the sky shows and so the fog has the clouds' cover.
  const cover = changes.cloudCover ?? 0
  const inputs = { ...CLEAR, fog: { ...CLEAR.fog, cover }, sheenCover: cover, ...changes }
  const sunDirectionWC = new Cesium.Cartesian3()
  const scene = {
    context: { uniformState: { sunDirectionWC } },
    frameState: { frameNumber: 1 },
    globe: { enableLighting },
  }
  const setSun = (deg: number) => {
    const height = Cesium.Math.toRadians(deg)
    Cesium.Cartesian3.fromElements(-Math.cos(height), 0, Math.sin(height), sunDirectionWC)
  }
  setSun(sunDeg)
  const light = new ViewWeatherLight(scene as unknown as Cesium.Scene, () => inputs)
  return { inputs, scene, setSun, light, current: () => light.current() }
}

function rgb({ x, y, z }: Cesium.Cartesian3): number[] {
  return [x, y, z]
}

function expectNear(seen: Cesium.Cartesian3, expected: readonly number[], within: number): void {
  for (const [i, channel] of rgb(seen).entries()) expect(Math.abs(channel - expected[i])).toBeLessThan(within)
}

describe('the colour of the fog', () => {
  it.each(
    Object.entries(WEATHER_STAGE_FOG_TINTS).flatMap(([kind, tint]) =>
      [0, 0.6875, 1].map((cover) => [kind, cover, tint] as const),
    ),
  )('is by day the tint of %s under a cover of %s', (_kind, cover, tint) => {
    const { fogToward, fogAway } = viewAt(30, { fog: fogOf(tint, cover), cloudCover: cover }).current()
    expectNear(fogToward, tint, 1e-9)
    expectNear(fogAway, tint, 1e-9)
  })

  // The tint's linear light times 0.55 of the sky's at 1 degree up, L*a*b* 69 40.6 52.1 toward the sun and 63 2 -7 away
  // from it, over 0.7 of the day sky's, 92 -3 -6. Toward the sun, light in fog is scattered many times, so both skies
  // are first softened: 0.35 of the toward light and 0.65 of the mean of the two sides, then half way to its own grey.
  it('is with the sun at 0 degrees the tint times what the haze has left of its day', () => {
    const { fogToward, fogAway } = viewAt(0).current()
    expectNear(fogToward, [0.4865, 0.3817, 0.3668], 0.001)
    expectNear(fogAway, [0.3731, 0.3768, 0.4194], 0.001)
  })

  it.each([10, 0, -3, -6, -18])('is grey under an overcast at %s degrees for a grey tint', (sunDeg) => {
    const { fogToward, fogAway } = viewAt(sunDeg, { ...OVERCAST, fog: fogOf([0.66, 0.66, 0.66], 1) }).current()
    for (const fog of [rgb(fogToward), rgb(fogAway)]) expect(Math.max(...fog) - Math.min(...fog)).toBeLessThan(0.02)
  })

  it('has no tint of a fog that is not drawn', () => {
    const { fogToward } = viewAt(30, { fog: { density: 0, tint: WEATHER_STAGE_FOG_TINTS.smoke, cover: 0 } }).current()
    expectNear(fogToward, WEATHER_STAGE_FOG_TINTS.fog, 1e-9)
  })

  it('takes no glow from a sky that is obscured, and leaves the clouds their light', () => {
    const [seen, obscured] = [viewAt(0).current(), viewAt(0, { fog: fogOf(CLEAR.fog.tint, 1) }).current()]
    expect(seen.fogToward.x).toBeGreaterThan(seen.fogToward.z)
    expect(obscured.fogToward.x).toBeLessThan(obscured.fogToward.z)
    expect(obscured.clouds).toEqual(seen.clouds)
  })

  it('takes a new tint, a new cover and a new sun height in the next frame', () => {
    const view = viewAt(0)
    const clear = rgb(view.current().fogToward)
    view.inputs.fog = fogOf(WEATHER_STAGE_FOG_TINTS.smoke, 0)
    expect(rgb(view.current().fogToward)).toEqual(clear)
    view.scene.frameState.frameNumber++
    const smoke = rgb(view.current().fogToward)
    expect(smoke[0]).toBeLessThan(clear[0])
    view.inputs.fog = fogOf(WEATHER_STAGE_FOG_TINTS.smoke, 1)
    view.scene.frameState.frameNumber++
    const covered = rgb(view.current().fogToward)
    expect(covered[0]).toBeLessThan(smoke[0])
    view.setSun(-6)
    view.scene.frameState.frameNumber++
    expect(view.current().fogToward.x).toBeLessThan(covered[0])
  })
})

describe('the sheen on wet ground', () => {
  it('lies halfway from the fog to the clear sky under few clouds without rain', () => {
    const { sheenToward, sheenAway, fogToward, fogAway } = viewAt(30, { cloudCover: 0.1875 }).current()
    const sky = createSkyColours()
    writeSkyColours(30, sky)
    for (const [side, sheen, fog] of [
      ['toward', sheenToward, fogToward],
      ['away', sheenAway, fogAway],
    ] as const) {
      const clear = skyColourAt(sky, side, 10, new Cesium.Cartesian3())
      expectNear(sheen, rgb(Cesium.Cartesian3.midpoint(fog, clear, clear)), 1e-9)
    }
  })

  it.each([
    ['under a broken deck', { cloudCover: 0.6875 }, true],
    ['in rain under few clouds', { cloudCover: 0.1875, rainMmH: 4 }, true],
    ['under an overcast with Day and night light off', OVERCAST, false],
  ])('is the fog %s', (_case, changes, enableLighting) => {
    const { sheenToward, sheenAway, fogToward, fogAway } = viewAt(30, changes, enableLighting).current()
    expectNear(sheenToward, rgb(fogToward), 1e-9)
    expectNear(sheenAway, rgb(fogAway), 1e-9)
  })

  it('follows the rain ramp alone in the next frame', () => {
    const view = viewAt(30, { cloudCover: 0.1875 })
    const dry = rgb(view.current().sheenAway)
    view.inputs.rainMmH = 4
    view.scene.frameState.frameNumber++
    const wet = view.current()
    expect(rgb(wet.sheenAway)).not.toEqual(dry)
    expectNear(wet.sheenAway, rgb(wet.fogAway), 1e-9)
  })
})

describe('the colours of the clouds', () => {
  it('are at 0 degrees the lit edge toward the sun and away from it, and the shadow side', () => {
    const { litToward, litAway, shade } = viewAt(0).current().clouds
    expectNear(litToward, [0.998, 0.775, 0.648], 0.001)
    expectNear(litAway, [0.826, 0.615, 0.494], 0.001)
    expectNear(shade, [0.51, 0.524, 0.587], 0.001)
  })

  it('lose under cover the light the ground loses', () => {
    const [clear, covered] = [viewAt(0).current().clouds, viewAt(0, OVERCAST).current().clouds]
    const day = lightLevel({ sunHeight: 0, cloudCover: 0 })
    const kept = (sunDeg: number) => groundShare(sunDeg, 1, 0.16) / groundShare(sunDeg, 0, 0.16)
    const share = kept(0) / (1 + (kept(25) - 1) * day)
    expect(decode(covered.shade.y) / decode(clear.shade.y)).toBeCloseTo(share, 9)
    expect(decode(covered.litToward.y) / decode(clear.litToward.y)).toBeCloseTo(share, 9)
  })

  it.each([25, 30, 60].flatMap((sunDeg) => [0.6875, 1].map((cover) => [sunDeg, cover] as const)))(
    'are at %s degrees under a cover of %s those of a clear sky',
    (sunDeg, cloudCover) => {
      const [clear, covered] = [viewAt(sunDeg).current().clouds, viewAt(sunDeg, { cloudCover }).current().clouds]
      for (const side of ['litToward', 'litAway', 'shade'] as const) expectNear(covered[side], rgb(clear[side]), 1e-9)
    },
  )
})

describe('the light of a view', () => {
  it.each([30, 0, -6, -18])('has at %s degrees the level of the ground and the glow of the sky', (sunDeg) => {
    const { level, glowPower } = viewAt(sunDeg, OVERCAST).current()
    expect(level).toBeCloseTo(weatherLevel(sunDeg, 1), 9)
    expect(glowPower).toBeCloseTo(glowPowerAt(sunDeg), 9)
  })

  it('knows where the sun is', () => {
    const { sunAround, sunDirection } = viewAt(30).current()
    expect(sunAround.x).toBeCloseTo(-1, 9)
    expect(sunAround.y).toBeCloseTo(0, 9)
    expectNear(sunDirection, [-Math.sqrt(3) / 2, 0, 0.5], 1e-9)
  })

  it.each([
    [0, 'a clear sky', {}],
    [-6, 'a clear sky', {}],
    [-18, 'an overcast', OVERCAST],
  ])('is that of day with Globe Lighting off at %s degrees under %s', (sunDeg, _sky, changes) => {
    const off = viewAt(sunDeg, changes, false).current()
    const day = viewAt(25).current()
    expect(off.level).toBe(1)
    expect(off.glowPower).toBeCloseTo(day.glowPower, 9)
    expect(off.clouds).toEqual(day.clouds)
    expectNear(off.fogToward, CLEAR.fog.tint, 1e-9)
    expectNear(off.fogAway, CLEAR.fog.tint, 1e-9)
    expectNear(off.sunDirection, rgb(day.sunDirection), 1e-9)
  })
})

const SIDES = ['litToward', 'litAway', 'shade'] as const

/** Every whole sun height from 60 degrees down to 20 below the horizon */
const SUN_HEIGHTS = Array.from({ length: 81 }, (_, step) => 60 - step)

/** Linear luminance of a screen colour */
function luminance({ x, y, z }: Cesium.Cartesian3): number {
  return 0.2126 * decode(x) + 0.7152 * decode(y) + 0.0722 * decode(z)
}

describe('a clear sky', () => {
  it.each([
    [
      0,
      0.47421722887597406,
      [0.48648139047475675, 0.38168723409600386, 0.36686232403515007],
      [0.3730804906555662, 0.3768301869255716, 0.41942886731231127],
      {
        litToward: [0.9976495491341265, 0.7748256926469469, 0.6480271839303083],
        litAway: [0.8255034835560427, 0.6151426820688178, 0.4936929446616665],
        shade: [0.5096931471021809, 0.5244535372686626, 0.587090572628913],
      },
    ],
    [
      -6,
      0.12281410982596046,
      [0.40373889913644045, 0.27589670491233015, 0.2709638431922502],
      [0.2208636499316035, 0.23812453135114553, 0.30584936392587886],
      {
        litToward: [0.5931591747470443, 0.45197776980241716, 0.4482632834046562],
        litAway: [0.3093393525932752, 0.3179337241595459, 0.3973221904163908],
        shade: [0.3093393525932752, 0.3179337241595459, 0.3973221904163908],
      },
    ],
    [
      -18,
      0.018196970316766935,
      [0.11367743596545593, 0.10575491884473956, 0.10295596573818006],
      [0.1277840823806332, 0.10271462849807544, 0.08755771050772199],
      {
        litToward: [0.20914416465830632, 0.17427067477475422, 0.1531224345795679],
        litAway: [0.10819329095599972, 0.10644264075360457, 0.1182375070362543],
        shade: [0.10819329095599972, 0.10644264075360457, 0.1182375070362543],
      },
    ],
  ] as const)('has at %s degrees the light it had', (sunDeg, expectedLevel, toward, away, clouds) => {
    const light = viewAt(sunDeg).current()
    expect(light.level).toBeCloseTo(expectedLevel, 9)
    expectNear(light.fogToward, toward, 1e-9)
    expectNear(light.fogAway, away, 1e-9)
    for (const side of SIDES) expectNear(light.clouds[side], clouds[side], 1e-9)
  })
})

describe('a cover', () => {
  it.each([0.6875, 1])('of %s brightens no cloud and no grey fog at any hour', (cover) => {
    const fog = (of: number) => fogOf([0.66, 0.66, 0.66], of)
    for (const sunDeg of SUN_HEIGHTS) {
      const clear = viewAt(sunDeg, { fog: fog(0) }).current()
      const covered = viewAt(sunDeg, { fog: fog(cover), cloudCover: cover }).current()
      for (const side of SIDES) {
        for (const [i, channel] of rgb(covered.clouds[side]).entries()) {
          expect(channel, `${side} at ${sunDeg}`).toBeLessThanOrEqual(rgb(clear.clouds[side])[i] + 1e-9)
        }
      }
      expect(luminance(covered.fogToward), `toward at ${sunDeg}`).toBeLessThanOrEqual(1.01 * luminance(clear.fogToward))
      expect(luminance(covered.fogAway), `away at ${sunDeg}`).toBeLessThanOrEqual(1.01 * luminance(clear.fogAway))
    }
  })

  it('half over the sky gives the fog a colour between those of none and all', () => {
    const red = (cover: number) => viewAt(0, { fog: fogOf(CLEAR.fog.tint, cover) }).current().fogToward.x
    expect(red(0.5)).toBeLessThan(red(0))
    expect(red(0.5)).toBeGreaterThan(red(1))
  })
})

describe('the light on an overcast from thin fog', () => {
  it('has the tint of no fog, beside the fog with its own', () => {
    const { fogToward, fogGreyToward, fogGreyAway } = viewAt(30, {
      fog: fogOf(WEATHER_STAGE_FOG_TINTS.smoke, 1),
    }).current()
    expectNear(fogToward, WEATHER_STAGE_FOG_TINTS.smoke, 1e-9)
    expectNear(fogGreyToward, WEATHER_STAGE_FOG_TINTS.fog, 1e-9)
    expectNear(fogGreyAway, WEATHER_STAGE_FOG_TINTS.fog, 1e-9)
  })
})

describe('the level of the weather', () => {
  it.each([25, 30, 60].flatMap((sunDeg) => [0, 0.6875, 1].map((cover) => [sunDeg, cover] as const)))(
    'is 1 with the sun at %s degrees under a cover of %s',
    (sunDeg, cover) => {
      expect(weatherLevel(sunDeg, cover)).toBeCloseTo(1, 9)
    },
  )

  it('is 1 before the sun is known', () => {
    expect(weatherLevel(null, 1)).toBe(1)
  })

  it.each([0, -18])('is that of the light outside under a clear sky at %s degrees', (sunHeight) => {
    expect(Math.abs(weatherLevel(sunHeight, 0) - lightLevel({ sunHeight, cloudCover: 0 }))).toBeLessThan(0.001)
  })

  it.each([0, 0.6875, 1])('never rises as the sun sinks under a cover of %s', (cover) => {
    const levels = Array.from({ length: 61 }, (_, step) => weatherLevel(40 - step, cover))
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeLessThanOrEqual(levels[i - 1] + 1e-12)
  })
})
