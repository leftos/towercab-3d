import { describe, expect, it, vi } from 'vitest'
import {
  LIGHTNING_CLOUD_HEIGHT_FRACTION,
  LIGHTNING_SKY_GLOW_PEAK,
  STATUTE_MILES_TO_METERS,
  WEATHER_STAGE_FOG_EASE_MS,
  WEATHER_STAGE_FOG_GLOW,
  WEATHER_STAGE_GROUND_BLEND_MS,
  WEATHER_STAGE_NOISE_ORIGIN_RESET_M,
  WEATHER_STAGE_PRESETS,
} from '@/constants'
import type { CloudForm } from '@/constants/weather'
import { CLOUD_STAGE_FS, CLOUD_STAGE_MAX_STEPS, WEATHER_COMPOSITE_FS } from '@/hooks/weather/cloudStage.glsl'
import type { CloudLayer, Convective, Obscuration, WeatherQualityPreset } from '@/types'
import { insetAreaShare } from '@/utils/insetAreaShare'
import { flashSetting } from '@/utils/lightning'
import {
  anchorGround,
  buildCloudLayerUniforms,
  easedFogDensity,
  easedFogGlow,
  easedFogHeightM,
  easedFogTint,
  effectiveObscuration,
  effectiveVisibilitySM,
  type FogEase,
  type FogEaseInput,
  type FogTint,
  type FogValues,
  type FrameGround,
  groundBlendShift,
  groundShiftStart,
  horizontalNoiseOffset,
  insetStageQuality,
  layerSunShade,
  NO_FOG_EASE,
  NO_FORM_MEMORY,
  nextFogEase,
  nextWeatherAnchor,
  noiseOriginNeedsReset,
  sceneFogValues,
  stageClouds,
  stageDrawsFog,
  stageFogDensity,
  stageFogExtinction,
  stageFogFade,
  stageFogGlow,
  stageFogHeightM,
  stageFogTint,
  stageHeldClouds,
  stagePresetForViewport,
  startFogEase,
  type WeatherStageGateInput,
  weatherStageGates,
  weatherStageHasWork,
  weatherStageQuality,
} from '@/utils/weatherStage'

const PRESETS: WeatherQualityPreset[] = ['low', 'medium', 'high']

describe('weatherStageQuality', () => {
  it.each(PRESETS)('gives the %s preset all eight knobs', (preset) => {
    expect(Object.keys(weatherStageQuality(preset)).sort()).toEqual([
      'densityScale',
      'depthAwareUpsample',
      'fogExtinction',
      'fogHeightScale',
      'precipitationShare',
      'radius',
      'resolutionScale',
      'steps',
    ])
  })

  it.each(PRESETS)('keeps the %s preset steps an integer within the shader maximum', (preset) => {
    const { steps } = weatherStageQuality(preset)
    expect(Number.isInteger(steps)).toBe(true)
    expect(steps).toBeGreaterThanOrEqual(4)
    expect(steps).toBeLessThanOrEqual(CLOUD_STAGE_MAX_STEPS)
  })

  it.each(PRESETS)('keeps the %s preset cloud pass scale within 0.25..1', (preset) => {
    const { resolutionScale } = weatherStageQuality(preset)
    expect(resolutionScale).toBeGreaterThanOrEqual(0.25)
    expect(resolutionScale).toBeLessThanOrEqual(1)
  })

  it('keeps High at the stage values the deck was tuned with', () => {
    expect(weatherStageQuality('high')).toEqual({
      steps: 120,
      resolutionScale: 0.5,
      densityScale: 0.04,
      fogExtinction: 1.0,
      fogHeightScale: 400,
      radius: 100000,
      precipitationShare: 1,
      depthAwareUpsample: true,
    })
  })

  it('gives Medium and Low lower cost knobs and the same look knobs as High', () => {
    expect(weatherStageQuality('medium')).toMatchObject({
      steps: 72,
      resolutionScale: 0.375,
      radius: 60000,
      precipitationShare: 0.75,
      depthAwareUpsample: false,
    })
    expect(weatherStageQuality('low')).toMatchObject({
      steps: 48,
      resolutionScale: 0.25,
      radius: 40000,
      precipitationShare: 0.45,
      depthAwareUpsample: false,
    })
    const look = ({ densityScale, fogExtinction, fogHeightScale }: (typeof WEATHER_STAGE_PRESETS)['high']) => ({
      densityScale,
      fogExtinction,
      fogHeightScale,
    })
    expect(look(WEATHER_STAGE_PRESETS.medium)).toEqual(look(WEATHER_STAGE_PRESETS.high))
    expect(look(WEATHER_STAGE_PRESETS.low)).toEqual(look(WEATHER_STAGE_PRESETS.high))
  })

  it('falls back to High for a stored value that is no preset', () => {
    expect(weatherStageQuality('ultra' as WeatherQualityPreset)).toBe(WEATHER_STAGE_PRESETS.high)
  })

  it.each(['constructor', 'toString', '__proto__'] as const)(
    'reads inherited object property %s as High with one warning',
    (name) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const invalid = name as WeatherQualityPreset
        expect(weatherStageQuality(invalid)).toBe(WEATHER_STAGE_PRESETS.high)
        expect(weatherStageQuality(invalid)).toBe(WEATHER_STAGE_PRESETS.high)
        expect(warn).toHaveBeenCalledTimes(1)
      } finally {
        warn.mockRestore()
      }
    },
  )
})

describe('insetStageQuality', () => {
  it.each(PRESETS)('keeps the main %s preset for an inset of half the main viewport or more', (preset) => {
    expect(insetStageQuality(preset, 0.5)).toBe(preset)
    expect(insetStageQuality(preset, 1)).toBe(preset)
  })

  it.each([
    ['high', 'medium'],
    ['medium', 'low'],
    ['low', 'low'],
  ] as const)('steps %s down to %s from exactly 15% to just under 50%', (main, expected) => {
    expect(insetStageQuality(main, 0.15)).toBe(expected)
    expect(insetStageQuality(main, 0.4999)).toBe(expected)
  })

  it.each(PRESETS)('drops the main %s preset to Low under 15% of the main viewport', (preset) => {
    expect(insetStageQuality(preset, 0.1499)).toBe('low')
  })

  it('steps a 200 x 210 px inset in a 390 x 700 px main viewport down from high to medium', () => {
    const share = insetAreaShare({ width: 200, height: 210 }, { width: 390, height: 700 })
    expect(share).toBeCloseTo(0.1538, 4)
    expect(insetStageQuality('high', share ?? Number.NaN)).toBe('medium')
  })

  it('drops a 0.24 x 0.30 layout in a 1920 x 1000 px main viewport from high to low', () => {
    const share = insetAreaShare({ width: 460.8, height: 300 }, { width: 1920, height: 1000 })
    expect(share).toBeCloseTo(0.072, 6)
    expect(insetStageQuality('high', share ?? Number.NaN)).toBe('low')
  })

  it.each([0, -0.2, Number.NaN])('keeps the main preset for an area share of %s', (areaShare) => {
    expect(insetStageQuality('medium', areaShare)).toBe('medium')
  })

  it('warns once per page that an area share is not positive', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.resetModules()
      const fresh = await import('@/utils/weatherStage')
      expect(fresh.insetStageQuality('medium', 0)).toBe('medium')
      expect(fresh.insetStageQuality('medium', 0)).toBe('medium')
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('stagePresetForViewport', () => {
  it.each(PRESETS)('keeps the stored %s preset in the main view whatever the share', (preset) => {
    expect(stagePresetForViewport({ stageQuality: preset, isInset: false, insetAreaShare: 0.1 })).toBe(preset)
    expect(stagePresetForViewport({ stageQuality: preset, isInset: false, insetAreaShare: null })).toBe(preset)
  })

  it('keeps the stored preset for an inset at 60% of the main viewport', () => {
    expect(stagePresetForViewport({ stageQuality: 'high', isInset: true, insetAreaShare: 0.6 })).toBe('high')
  })

  it('steps an inset at 30% of the main viewport one preset down', () => {
    expect(stagePresetForViewport({ stageQuality: 'high', isInset: true, insetAreaShare: 0.3 })).toBe('medium')
  })

  it('drops an inset at 10% of the main viewport to Low', () => {
    expect(stagePresetForViewport({ stageQuality: 'high', isInset: true, insetAreaShare: 0.1 })).toBe('low')
  })

  it('keeps the stored preset for an inset that has not been told its share yet', () => {
    expect(stagePresetForViewport({ stageQuality: 'medium', isInset: true, insetAreaShare: null })).toBe('medium')
  })

  it('warns once for an invalid stored value and falls back to High', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const invalid = 'insane' as WeatherQualityPreset
      expect(stagePresetForViewport({ stageQuality: invalid, isInset: false, insetAreaShare: null })).toBe('high')
      expect(stagePresetForViewport({ stageQuality: invalid, isInset: true, insetAreaShare: 0.3 })).toBe('medium')
      expect(weatherStageQuality(invalid)).toBe(WEATHER_STAGE_PRESETS.high)
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })
})

function layer(altitude: number, coverage: number, type: string, convective: Convective | null = null): CloudLayer {
  return { altitude, coverage, type, convective }
}

describe('buildCloudLayerUniforms', () => {
  it('returns nothing for no layers', () => {
    expect(buildCloudLayerUniforms([], [])).toEqual([])
  })

  it('drops clear layers and sorts the rest lowest first, each with its form', () => {
    const uniforms = buildCloudLayerUniforms([layer(1500, 1, 'OVC'), layer(300, 0, 'CLR'), layer(760, 0.75, 'BKN')], [])
    expect(uniforms).toEqual([
      { base: 760, thickness: 450, coverage: 0.75, form: 'stratocumulus', capped: false },
      { base: 1500, thickness: 600, coverage: 1, form: 'stratocumulus', capped: false },
    ])
  })

  it('caps a cumulonimbus by the next cloudy layer, not by a clear one', () => {
    const uniforms = buildCloudLayerUniforms(
      [layer(4000, 0.6875, 'BKN'), layer(1500, 0, 'CLR'), layer(1000, 0.1875, 'FEW', 'CB')],
      [],
    )
    expect(uniforms[0]).toMatchObject({ base: 1000, form: 'cumulonimbus', capped: true })
    expect(uniforms[0].thickness).toBeCloseTo(2850, 6)
  })

  it('keeps every layer when more than four are reported', () => {
    const uniforms = buildCloudLayerUniforms(
      [1800, 300, 1200, 600, 900].map((altitude) => layer(altitude, 0.5, 'SCT')),
      [],
    )
    expect(uniforms.map((u) => u.base)).toEqual([300, 600, 900, 1200, 1800])
  })

  it('gives an unknown cover code the default thickness', () => {
    expect(buildCloudLayerUniforms([layer(500, 0.5, 'VV')], [])[0].thickness).toBe(400)
  })

  it('leaves the input order untouched', () => {
    const input = [layer(900, 0.5, 'SCT'), layer(300, 0.5, 'SCT')]
    buildCloudLayerUniforms(input, [])
    expect(input.map((l) => l.altitude)).toEqual([900, 300])
  })
})

describe('stageHeldClouds under a layer that drifts around the least thickness of a storm', () => {
  it('keeps the storm cut off, its thickness following the room', () => {
    let memory = NO_FORM_MEMORY
    const storms = [2010, 1997, 2010, 1997].map((roomM) => {
      const cloudLayers = [layer(762, 0.1875, 'FEW', 'CB'), layer(762 + roomM / 0.95, 0.6875, 'BKN')]
      const next = stageHeldClouds(memory, { airportIcao: 'KOAK', overridden: false, cloudsOn: true, cloudLayers })
      memory = next.memory
      return next.staged.drawn[0]
    })
    expect(storms.map(({ capped }) => capped)).toEqual([true, true, true, true])
    expect(storms.map(({ thickness }) => Math.round(thickness))).toEqual([2010, 1997, 2010, 1997])
  })
})

describe('buildCloudLayerUniforms pairs a layer only with a held entry of its kind', () => {
  const FT = 0.3048
  const held = (base: number, form: CloudForm, thickness = 450, capped = false) => ({ base, form, thickness, capped })
  const forms = (layers: CloudLayer[], last: ReturnType<typeof held>[]) =>
    buildCloudLayerUniforms(layers, last).map(({ form }) => form)
  const sheet = layer(2050 * FT, 0.6875, 'BKN')

  it('draws a plain layer by its report alone against a held cumulonimbus', () => {
    expect(forms([sheet], [held(2050 * FT, 'cumulonimbus', 8000)])).toEqual(['stratocumulus'])
  })

  it('pairs a plain layer with a held stratus over a nearer held cumulonimbus', () => {
    expect(
      forms([sheet], [held(sheet.altitude + 20, 'cumulonimbus', 8000), held(sheet.altitude - 100, 'stratus', 300)]),
    ).toEqual(['stratus'])
  })

  it('leaves a held stratocumulus to the plain layer, not to a nearer CB', () => {
    const layers = [layer(1950 * FT, 0.6875, 'BKN'), layer(2000 * FT, 0.1875, 'FEW', 'CB')]
    expect(forms(layers, [held(2000 * FT, 'stratocumulus')])).toEqual(['stratocumulus', 'cumulonimbus'])
  })

  const stormUnderDeck = (stormBaseM: number) => [
    layer(stormBaseM, 0.1875, 'FEW', 'CB'),
    layer(stormBaseM + 1980 / 0.95, 0.6875, 'BKN'),
  ]

  it('pairs a CB with a held cumulonimbus', () => {
    const storm = buildCloudLayerUniforms(stormUnderDeck(762), [held(762, 'cumulonimbus', 2010, true)])[0]
    expect(storm.capped).toBe(true)
    expect(storm.thickness).toBeCloseTo(1980, 6)
  })

  it('leaves a held cumulonimbus to the CB, not to a nearer TCU', () => {
    const layers = [layer(762, 0.1875, 'FEW', 'TCU'), ...stormUnderDeck(862)]
    const storm = buildCloudLayerUniforms(layers, [held(762, 'cumulonimbus', 2010, true)])[1]
    expect(storm).toMatchObject({ form: 'cumulonimbus', capped: true })
    expect(storm.thickness).toBeCloseTo(1980, 6)
  })
})

describe('stageHeldClouds after a storm is gone', () => {
  it('keeps the form of the layer that stays, not the one of the storm', () => {
    const PLACE = { airportIcao: 'KOAK', overridden: false, cloudsOn: true }
    const deck = (feet: number) => layer(feet * 0.3048, 0.6875, 'BKN')
    const storm = layer(1990 * 0.3048, 0.1875, 'FEW', 'CB')
    const first = stageHeldClouds(NO_FORM_MEMORY, { ...PLACE, cloudLayers: [storm, deck(1990)] })
    const next = stageHeldClouds(first.memory, { ...PLACE, cloudLayers: [deck(2050)] })
    expect(next.staged.drawn.map(({ form }) => form)).toEqual(['stratus'])
  })
})

describe('layerSunShade', () => {
  const slab = (base: number, coverage: number) => ({
    base,
    thickness: 450,
    coverage,
    form: 'stratocumulus' as const,
    capped: false,
  })
  const FEW = 0.1875
  const SCT = 0.4375
  const BKN = 0.6875
  const OVC = 1

  it('shades a BKN layer under an OVC layer', () => {
    expect(layerSunShade([slab(300, BKN), slab(600, OVC)])).toEqual([1, 0])
  })

  it('shades a BKN layer under another BKN layer', () => {
    expect(layerSunShade([slab(300, BKN), slab(900, BKN)])).toEqual([1, 0])
  })

  it('leaves a BKN layer lit when only FEW or SCT layers are above it', () => {
    expect(layerSunShade([slab(300, BKN), slab(900, SCT), slab(1500, FEW)])).toEqual([0, 0, 0])
  })

  it('shades every layer under a BKN or OVC one, through a lit layer between them', () => {
    expect(layerSunShade([slab(300, BKN), slab(600, SCT), slab(900, OVC)])).toEqual([1, 1, 0])
  })

  it('never shades the top layer or a single layer', () => {
    expect(layerSunShade([slab(300, OVC), slab(600, BKN)])).toEqual([1, 0])
    expect(layerSunShade([slab(300, BKN)])).toEqual([0])
    expect(layerSunShade([])).toEqual([])
  })
})

describe('layerSunShade by the form of a layer', () => {
  const sheet = { base: 900, thickness: 600, coverage: 1, form: 'stratocumulus' as const, capped: false }
  const cb = { base: 762, thickness: 8000, coverage: 0.1875, form: 'cumulonimbus' as const, capped: false }
  const above = (base: number, coverage: number) => ({ ...sheet, base, coverage })

  it.each([
    ['an OVC at the middle of a sheet', sheet, above(1200, 1), 1],
    ['an OVC 1 m under the middle of a sheet', sheet, above(1199, 1), 1],
    ['a BKN 20 m above the base of a cumulonimbus', cb, above(782, 0.6875), 0],
    [
      'an OVC above the top of a cumulonimbus cut off by it',
      { ...cb, thickness: 3800, capped: true },
      above(4762, 1),
      1,
    ],
    ['a FEW above the top', sheet, above(3000, 0.1875), 0],
  ])('judges %s', (_case, layerUnder, higher, shade) => {
    expect(layerSunShade([layerUnder, higher])[0]).toBe(shade)
  })

  it('lights a cumulonimbus that rises through a deck, and shades one cut off under it', () => {
    const deckAt = (baseM: number) => [layer(762, 0.1875, 'FEW', 'CB'), layer(baseM, 1, 'OVC')]
    expect(stageClouds(deckAt(914), []).shade).toEqual([0, 0])
    expect(stageClouds(deckAt(4762), []).shade).toEqual([1, 0])
  })
})

describe('layerSunShade of a layer under another', () => {
  const lower = (form: CloudForm, base: number, thickness: number) => ({
    base,
    thickness,
    coverage: 0.6875,
    form,
    capped: false,
  })
  const stratocumulus = lower('stratocumulus', 914, 450)
  const cumulonimbus = lower('cumulonimbus', 762, 8000)
  const toweringCumulus = lower('toweringCumulus', 762, 3000)
  it.each([
    [stratocumulus, 1067, 1, 1],
    [stratocumulus, 914, 1, 0],
    [lower('cumulus', 900, 475), 1000, 1, 1],
    [stratocumulus, 1067, 0.4375, 0],
    [lower('stratocumulus', 905, 450), 911, 1, 0],
    [lower('stratocumulus', 905, 450), 934, 1, 0],
    [lower('stratocumulus', 905, 450), 935, 1, 1],
    [cumulonimbus, 914, 1, 0],
    [cumulonimbus, 4762, 1, 1],
    [toweringCumulus, 2261, 1, 0],
    [toweringCumulus, 2262, 1, 1],
  ])('judges %o under a base of %i m at coverage %d', (under, base, coverage, shade) => {
    expect(layerSunShade([under, { ...stratocumulus, base, coverage }])[0]).toBe(shade)
  })
})

describe('stageClouds caps', () => {
  it.each([300, 4000])('leaves a cumulonimbus uncut by a fifth layer %i m above it, which is not drawn', (gapM) => {
    const layers = [
      ...[300, 450, 600].map((altitude) => layer(altitude, 0.1875, 'FEW')),
      layer(762, 0.1875, 'FEW', 'CB'),
      layer(762 + gapM, 1, 'OVC'),
    ]
    expect(stageClouds(layers, []).drawn[3]).toMatchObject({ thickness: 8000, capped: false })
    expect(stageClouds(layers.slice(1), []).drawn[2].capped).toBe(gapM === 4000)
  })
})

describe('stageHeldClouds', () => {
  const PLACE = { airportIcao: 'KOAK', overridden: false, cloudsOn: true }
  const at = (feet: number, coverage: number) => layer(feet * 0.3048, coverage, coverage >= 0.625 ? 'BKN' : 'SCT')
  /** Stages each input in turn and gives the forms drawn */
  function formsInTurn(inputs: Parameters<typeof stageHeldClouds>[1][]): string[][] {
    let memory = NO_FORM_MEMORY
    return inputs.map((input) => {
      const next = stageHeldClouds(memory, input)
      memory = next.memory
      return next.staged.drawn.map(({ form }) => form)
    })
  }
  const cumulusThen = (...rest: Partial<Parameters<typeof stageHeldClouds>[1]>[]) =>
    formsInTurn([
      { ...PLACE, cloudLayers: [at(3000, 0.62)] },
      ...rest.map((input) => ({ ...PLACE, cloudLayers: [], ...input })),
    ])

  it('holds the form of a layer whose base moved by less than 500 ft', () => {
    expect(cumulusThen({ cloudLayers: [at(3499, 0.63)] })[1]).toEqual(['cumulus'])
    expect(cumulusThen({ cloudLayers: [at(3501, 0.63)] })[1]).toEqual(['stratocumulus'])
  })

  it('starts a layer afresh that disappeared and came back', () => {
    const back = { cloudLayers: [at(3000, 0.63)] }
    expect(cumulusThen({ cloudLayers: [] }, back)[2]).toEqual(['stratocumulus'])
    expect(cumulusThen({ cloudLayers: [at(3000, 0.62)], cloudsOn: false }, back)[2]).toEqual(['stratocumulus'])
  })

  it('gives each held form to one layer, the nearest', () => {
    const layers = [at(2800, 0.63), at(3010, 0.63)]
    expect(cumulusThen({ cloudLayers: layers })[1]).toEqual(['stratocumulus', 'cumulus'])
  })

  it('keeps the forms of two layers at one base apart', () => {
    const both = (coverage: number) => [layer(900, 0.1875, 'FEW', 'CB'), { ...at(3000, coverage), altitude: 900 }]
    const forms = formsInTurn([0.62, 0.63].map((coverage) => ({ ...PLACE, cloudLayers: both(coverage) })))
    expect(forms[1]).toEqual(['cumulonimbus', 'cumulus'])
  })

  it.each([
    ['the debug override is set', { overridden: true }],
    ['the airport changes', { airportIcao: 'KSFO' }],
  ])('drops the held forms when %s, with the new weather or before it', (_case, change) => {
    const crossed = { ...change, cloudLayers: [at(3000, 0.63)] }
    expect(cumulusThen(crossed)[1]).toEqual(['stratocumulus'])
    expect(cumulusThen({ ...change, cloudLayers: [at(3000, 0.62)] }, crossed)[2]).toEqual(['stratocumulus'])
    const again = { ...change, cloudLayers: [at(3000, 0.6)] }
    expect(cumulusThen(crossed, again)[2]).toEqual(['stratocumulus'])
  })

  it('drops the held forms when the debug override is cleared', () => {
    const forms = formsInTurn([
      { ...PLACE, overridden: true, cloudLayers: [at(3000, 0.62)] },
      { ...PLACE, cloudLayers: [at(3000, 0.63)] },
    ])
    expect(forms[1]).toEqual(['stratocumulus'])
  })
})

describe('stageClouds', () => {
  const SCT = 0.4375
  const OVC = 1

  it('shades the four drawn layers under an overcast fifth', () => {
    const layers = [
      layer(300, SCT, 'SCT'),
      layer(600, SCT, 'SCT'),
      layer(900, SCT, 'SCT'),
      layer(1200, SCT, 'SCT'),
      layer(1600, OVC, 'OVC'),
    ]

    const staged = stageClouds(layers, [])

    expect(staged.drawn).toHaveLength(4)
    expect(staged.shade).toEqual([1, 1, 1, 1])
  })

  it('draws the four lowest layers when more are reported', () => {
    const staged = stageClouds(
      [1800, 300, 1200, 600, 900].map((altitude) => layer(altitude, 0.5, 'SCT')),
      [],
    )
    expect(staged.drawn.map((u) => u.base)).toEqual([300, 600, 900, 1200])
  })

  it('stages four or fewer layers as buildCloudLayerUniforms and layerSunShade do', () => {
    const input = [layer(900, SCT, 'SCT'), layer(300, 0.6875, 'BKN'), layer(600, OVC, 'OVC')]

    const staged = stageClouds(input, [])

    expect(staged.drawn).toEqual(buildCloudLayerUniforms(input, []))
    expect(staged.shade).toEqual(layerSunShade(staged.drawn))
  })
})

describe('stageClouds with flashSetting', () => {
  it('places the flash among the drawn layers under an overcast fifth', () => {
    const layers = [
      layer(457, 0.4375, 'SCT'),
      layer(914, 0.4375, 'SCT'),
      layer(1524, 0.4375, 'SCT'),
      layer(2438, 0.4375, 'SCT'),
      layer(7620, 1, 'OVC'),
    ]

    const staged = stageClouds(layers, [])

    expect(flashSetting(staged.drawn)).toEqual({
      flashHeightM: 2438 + LIGHTNING_CLOUD_HEIGHT_FRACTION * 350,
      skyGlowPeak: LIGHTNING_SKY_GLOW_PEAK,
    })
  })
})

describe('stageFogFade', () => {
  it('is 0 (no fog) at 10 SM and above', () => {
    expect(stageFogFade(10)).toBe(0)
    expect(stageFogFade(12)).toBe(0)
  })

  it('fades in linearly between 10 and 8 SM', () => {
    expect(stageFogFade(9)).toBeCloseTo(0.5, 12)
  })

  it('is 1 (full METAR fog) at 8 SM and below', () => {
    expect(stageFogFade(8)).toBe(1)
    expect(stageFogFade(3)).toBe(1)
  })
})

describe('stageFogDensity', () => {
  /** Relative difference, for densities of order 1e-4 per meter */
  const relative = (actual: number, expected: number) => Math.abs(actual - expected) / expected

  it('is 0 (no fog) without a METAR', () => {
    expect(stageFogDensity(undefined, 1)).toBe(0)
  })

  it('is 0 (no fog) at 10 SM and above', () => {
    expect(stageFogDensity(10, 1)).toBe(0)
    expect(stageFogDensity(15, 2)).toBe(0)
  })

  it('is one over the visibility in meters, with visibilityScale applied, at full strength', () => {
    expect(relative(stageFogDensity(0.5, 1), 1 / (0.5 * STATUTE_MILES_TO_METERS))).toBeLessThan(1e-12)
    expect(relative(stageFogDensity(3, 2), 1 / (6 * STATUTE_MILES_TO_METERS))).toBeLessThan(1e-12)
  })

  it('scales the density by the fade between 10 and 8 SM', () => {
    expect(relative(stageFogDensity(9, 1), 0.5 / (9 * STATUTE_MILES_TO_METERS))).toBeLessThan(1e-12)
  })

  it('floors visibility at 0.05 SM so zero visibility still draws finite fog', () => {
    expect(relative(stageFogDensity(0, 1), 1 / (0.05 * STATUTE_MILES_TO_METERS))).toBeLessThan(1e-12)
  })
})

describe('stageFogHeightM', () => {
  const height = (skyObscured: boolean, visibilitySM: number | undefined, visibilityScale = 1) =>
    stageFogHeightM({ baseM: 400, skyObscured, visibilitySM, visibilityScale })

  it.each<[string, boolean, number | undefined, number, number]>([
    ['not obscured', false, 0.5, 1, 400],
    ['obscured with visibility below the base', true, 0.125, 1, 400],
    ['obscured at 0.25 SM', true, 0.25, 1, 402.3],
    ['obscured at 0.5 SM', true, 0.5, 1, 804.7],
    ['obscured at 1 SM', true, 1, 1, 1609.3],
    ['obscured without visibility', true, undefined, 1, 400],
    ['obscured 0.5 SM at scale 2', true, 0.5, 2, 1609.3],
    ['obscured 0.5 SM at scale 0.5', true, 0.5, 0.5, 402.3],
    ['obscured 1 SM at scale 0.5', true, 1, 0.5, 804.7],
    ['obscured 0.25 SM at scale 0.5', true, 0.25, 0.5, 400],
    ['not obscured 0.5 SM at scale 2', false, 0.5, 2, 400],
  ])('is %s: %s, %s SM at scale %s -> %s m', (_case, skyObscured, visibilitySM, visibilityScale, expected) => {
    expect(height(skyObscured, visibilitySM, visibilityScale)).toBeCloseTo(expected, 0)
  })

  it.each([
    [0.5, 0.5],
    [1, 0.5],
    [3, 0.5],
    [0.5, 1],
    [1, 1],
    [3, 1],
    [0.5, 2],
    [1, 2],
    [3, 2],
  ])('keeps height times density at least 1 when obscured at %s SM and scale %s', (visibilitySM, scale) => {
    const product = height(true, visibilitySM, scale) * stageFogDensity(visibilitySM, scale)
    expect(product).toBeGreaterThanOrEqual(1 - 1e-12)
  })
})

describe('fog ease', () => {
  const density = (visibSM: number) => stageFogDensity(visibSM, 1)
  const values = (densityNow: number, heightM = 400): FogValues => ({
    density: densityNow,
    heightM,
    tint: stageFogTint(null),
    glow: 0,
  })

  it('eases a METAR step from 10 SM to 6 SM with a smoothstep, reaching the target exactly at the ease time', () => {
    const target = density(6)
    const ease = startFogEase(values(density(10)), values(target), 0)
    const fraction = (ms: number) => easedFogDensity(ease, target, ms) / target
    expect(fraction(0)).toBe(0)
    expect(fraction(1000)).toBeLessThan(0.1)
    expect(fraction(4800)).toBeLessThan(0.9)
    expect(fraction(4900)).toBeGreaterThanOrEqual(0.9)
    expect(easedFogDensity(ease, target, WEATHER_STAGE_FOG_EASE_MS)).toBe(target)
    expect(easedFogDensity(ease, target, WEATHER_STAGE_FOG_EASE_MS * 3)).toBe(target)
  })

  it('never overshoots, rising or falling', () => {
    for (const [fromSM, toSM] of [
      [10, 6],
      [2, 9],
    ]) {
      const from = density(fromSM)
      const target = density(toSM)
      const ease = startFogEase(values(from), values(target), 0)
      let previous = from
      for (let ms = 0; ms <= WEATHER_STAGE_FOG_EASE_MS + 2000; ms += 100) {
        const value = easedFogDensity(ease, target, ms)
        expect(value).toBeGreaterThanOrEqual(Math.min(from, target))
        expect(value).toBeLessThanOrEqual(Math.max(from, target))
        expect(Math.sign(value - previous) * Math.sign(target - from)).toBeGreaterThanOrEqual(0)
        previous = value
      }
    }
  })

  it('starts a new METAR step mid-ease from the current value, without a jump', () => {
    const first = startFogEase(values(density(10)), values(density(6)), 0)
    const current = easedFogDensity(first, density(6), 3000)
    const second = startFogEase(values(current), values(density(2)), 3000)
    expect(Math.abs(easedFogDensity(second, density(2), 3000) - current) / current).toBeLessThan(1e-9)
    expect(easedFogDensity(second, density(2), 3100)).toBeGreaterThan(current)
    expect(easedFogDensity(second, density(2), 3000 + WEATHER_STAGE_FOG_EASE_MS)).toBe(density(2))
  })

  it('tracks a target gliding 0.01 SM per frame for 10 s after a METAR step, without stalling', () => {
    const ease = startFogEase(values(density(10)), values(density(7)), 0)
    let visibSM = 7
    let value = 0
    for (let frame = 0; frame <= 600; frame++) {
      visibSM = 7 - 0.01 * frame
      value = easedFogDensity(ease, density(visibSM), (frame * 1000) / 60)
    }
    expect(Math.abs(value - density(visibSM)) / density(visibSM)).toBeLessThan(0.02)
  })
})

describe('stageFogTint', () => {
  it.each<[Obscuration | null, FogTint]>([
    ['fog', [0.62, 0.66, 0.7]],
    ['mist', [0.67, 0.7, 0.73]],
    ['haze', [0.7, 0.66, 0.58]],
    ['smoke', [0.5, 0.43, 0.36]],
    [null, [0.62, 0.66, 0.7]],
  ])('gives %s the daylight colour %s', (obscuration, tint) => {
    expect(stageFogTint(obscuration)).toEqual(tint)
  })
})

describe('stageFogGlow', () => {
  const glow = (cloudLayers: CloudLayer[], cloudsOn = true, skyObscured = false) =>
    stageFogGlow({ cloudLayers, cloudsOn, skyObscured })

  it.each<[string, CloudLayer[], number]>([
    ['none', [], WEATHER_STAGE_FOG_GLOW],
    ['FEW', [layer(300, 0.1875, 'FEW')], WEATHER_STAGE_FOG_GLOW],
    ['SCT', [layer(300, 0.4375, 'SCT')], WEATHER_STAGE_FOG_GLOW],
    ['BKN', [layer(300, 0.6875, 'BKN')], 0],
    ['OVC', [layer(300, 1, 'OVC')], 0],
    [
      'a BKN or OVC layer the cloud pass leaves out',
      [
        layer(300, 0.4375, 'SCT'),
        layer(600, 0.4375, 'SCT'),
        layer(900, 0.4375, 'SCT'),
        layer(1200, 0.4375, 'SCT'),
        layer(1500, 1, 'OVC'),
      ],
      WEATHER_STAGE_FOG_GLOW,
    ],
  ])('is %s under %s', (_case, cloudLayers, expected) => {
    expect(glow(cloudLayers)).toBe(expected)
  })

  it('is 0 when the sky is obscured, whatever the layers', () => {
    expect(glow([], true, true)).toBe(0)
    expect(glow([layer(300, 0.1875, 'FEW')], true, true)).toBe(0)
  })

  it('shows with the clouds switched off and a BKN layer reported', () => {
    expect(glow([layer(300, 0.6875, 'BKN')], false)).toBe(WEATHER_STAGE_FOG_GLOW)
  })
})

describe('effectiveObscuration', () => {
  it('takes the interpolated value while interpolation is on, null included', () => {
    expect(
      effectiveObscuration({ metarObscuration: 'haze', useInterpolation: true, interpolatedObscuration: null }),
    ).toBeNull()
    expect(
      effectiveObscuration({ metarObscuration: 'haze', useInterpolation: true, interpolatedObscuration: 'smoke' }),
    ).toBe('smoke')
  })

  it('falls back to the METAR value while interpolation has no result', () => {
    expect(
      effectiveObscuration({ metarObscuration: 'haze', useInterpolation: true, interpolatedObscuration: undefined }),
    ).toBe('haze')
    expect(
      effectiveObscuration({ metarObscuration: undefined, useInterpolation: false, interpolatedObscuration: 'smoke' }),
    ).toBeUndefined()
  })
})

describe('nextFogEase', () => {
  const density = (visibSM: number | undefined, scale = 1) => stageFogDensity(visibSM, scale)
  const input = (
    visibilitySM: number | undefined,
    targetDensity = density(visibilitySM),
    gateOpen = true,
    skyObscured = false,
    baseM = 400,
  ): FogEaseInput => ({
    visibilitySM,
    skyObscured,
    gateOpen,
    targetDensity,
    targetHeightM: stageFogHeightM({ baseM, skyObscured, visibilitySM, visibilityScale: 1 }),
    targetTint: stageFogTint(null),
    targetGlow: WEATHER_STAGE_FOG_GLOW,
    cloudsOn: true,
  })
  const draw = (ease: FogEase, targetDensity: number, nowMs: number) => easedFogDensity(ease, targetDensity, nowMs)

  it('eases a METAR step from 10 SM to 6 SM with the gate open', () => {
    const target = density(6)
    const ease = nextFogEase(NO_FOG_EASE, input(10), input(6), 0)
    expect(draw(ease, target, 2000)).toBeGreaterThan(0)
    expect(draw(ease, target, 2000)).toBeLessThan(target)
    expect(draw(ease, target, WEATHER_STAGE_FOG_EASE_MS)).toBe(target)
  })

  it('eases an interpolated step the same way, the function cannot tell the two apart', () => {
    const target = density(3)
    const ease = nextFogEase(NO_FOG_EASE, input(5), input(3), 0)
    expect(draw(ease, target, 2000)).toBeGreaterThan(0)
    expect(draw(ease, target, 2000)).toBeLessThan(target)
    expect(draw(ease, target, WEATHER_STAGE_FOG_EASE_MS)).toBe(target)
  })

  it('restarts a step mid-ease from the value drawn at that instant', () => {
    const first = nextFogEase(NO_FOG_EASE, input(10), input(6), 0)
    const drawn = draw(first, density(6), 3000)
    const second = nextFogEase(first, input(6), input(2), 3000)
    expect(Math.abs(draw(second, density(2), 3000) - drawn) / drawn).toBeLessThan(1e-12)
    expect(draw(second, density(2), 3000 + WEATHER_STAGE_FOG_EASE_MS)).toBe(density(2))
  })

  it('applies a visibilityScale change at once, with or without an ease in flight', () => {
    const scaled = density(6, 2)
    const settled = nextFogEase(NO_FOG_EASE, input(6), input(6, scaled), 1000)
    expect(draw(settled, scaled, 1001)).toBe(scaled)
    const easing = nextFogEase(NO_FOG_EASE, input(10), input(6), 0)
    const changed = nextFogEase(easing, input(6), input(6, scaled), 2000)
    expect(draw(changed, scaled, 2001)).toBe(scaled)
  })

  it('applies the gate closing at once, also with an ease in flight', () => {
    const easing = nextFogEase(NO_FOG_EASE, input(10), input(6), 0)
    const closed = nextFogEase(easing, input(6), input(6, 0, false), 2000)
    expect(draw(closed, 0, 2000)).toBe(0)
    expect(draw(closed, 0, 2001)).toBe(0)
  })

  it('applies the gate opening at once, without an ease from 0, after the input changed while it was closed', () => {
    const opened = nextFogEase(NO_FOG_EASE, input(6, 0, false), input(4), 5000)
    expect(draw(opened, density(4), 5000)).toBe(density(4))
    expect(draw(opened, density(4), 5001)).toBe(density(4))
  })

  it('eases the first input in from no fog', () => {
    const target = density(5)
    const ease = nextFogEase(NO_FOG_EASE, input(undefined, 0), input(5), 0)
    expect(draw(ease, target, 0)).toBe(0)
    expect(draw(ease, target, 1000)).toBeGreaterThan(0)
    expect(draw(ease, target, 1000)).toBeLessThan(target)
    expect(draw(ease, target, WEATHER_STAGE_FOG_EASE_MS)).toBe(target)
  })

  it('leaves an ease in flight alone when nothing changed', () => {
    const first = nextFogEase(NO_FOG_EASE, input(10), input(6), 0)
    expect(nextFogEase(first, input(6), input(6), 3000)).toBe(first)
    const closed = input(undefined, 0, false)
    expect(nextFogEase(NO_FOG_EASE, closed, closed, 0)).toBe(NO_FOG_EASE)
  })

  it('eases the height when the sky is obscured at an unchanged visibility', () => {
    const clear = input(0.5)
    const obscured = input(0.5, density(0.5), true, true)
    const ease = nextFogEase(NO_FOG_EASE, clear, obscured, 0)
    expect(easedFogHeightM(ease, obscured.targetHeightM, 0)).toBeCloseTo(400, 9)
    expect(easedFogHeightM(ease, obscured.targetHeightM, 3000)).toBeCloseTo((400 + obscured.targetHeightM) / 2, 9)
    expect(easedFogHeightM(ease, obscured.targetHeightM, WEATHER_STAGE_FOG_EASE_MS)).toBeCloseTo(
      obscured.targetHeightM,
      9,
    )
  })

  it('eases the height back from what is drawn when the sky clears mid-ease', () => {
    const clear = input(0.5)
    const obscured = input(0.5, density(0.5), true, true)
    const first = nextFogEase(NO_FOG_EASE, clear, obscured, 0)
    const drawnAtMs = easedFogHeightM(first, obscured.targetHeightM, 3000)
    const second = nextFogEase(first, obscured, clear, 3000)
    expect(easedFogHeightM(second, clear.targetHeightM, 3000)).toBeCloseTo(drawnAtMs, 9)
    expect(easedFogHeightM(second, clear.targetHeightM, 3000 + WEATHER_STAGE_FOG_EASE_MS)).toBeCloseTo(
      clear.targetHeightM,
      9,
    )
  })

  it('applies the height change at once while the gate is closed or opens', () => {
    const closedClear = input(0.5, 0, false, false)
    const closedObscured = input(0.5, 0, false, true)
    const stillClosed = nextFogEase(NO_FOG_EASE, closedClear, closedObscured, 0)
    expect(easedFogHeightM(stillClosed, closedObscured.targetHeightM, 0)).toBe(closedObscured.targetHeightM)

    const openObscured = input(0.5, density(0.5), true, true)
    const opened = nextFogEase(NO_FOG_EASE, closedObscured, openObscured, 0)
    expect(easedFogHeightM(opened, openObscured.targetHeightM, 0)).toBe(openObscured.targetHeightM)
  })

  it('applies a preset height change at once, with or without an ease in flight', () => {
    const low = input(0.5, density(0.5), true, true, 400)
    const high = input(0.5, density(0.5), true, true, 1000)
    const settled = nextFogEase(NO_FOG_EASE, low, high, 1000)
    expect(easedFogHeightM(settled, high.targetHeightM, 1001)).toBe(1000)
    const easing = nextFogEase(NO_FOG_EASE, input(0.5), low, 0)
    const changed = nextFogEase(easing, low, high, 2000)
    expect(easedFogHeightM(changed, high.targetHeightM, 2001)).toBe(1000)
  })

  it('applies every frame of a visibilityScale drag at once, without restarting the ease', () => {
    const visibSM = 6
    let ease = nextFogEase(NO_FOG_EASE, input(10), input(visibSM, density(visibSM, 1)), 0)
    let previous = input(visibSM, density(visibSM, 1))
    for (let frame = 1; frame <= 188; frame++) {
      const nowMs = frame * 16
      const targetDensity = density(visibSM, 1 + frame * 0.01)
      const current = input(visibSM, targetDensity)
      ease = nextFogEase(ease, previous, current, nowMs)
      expect(draw(ease, targetDensity, nowMs)).toBe(targetDensity)
      previous = current
    }
  })
})

describe('fog tint and glow ease', () => {
  const fog = (obscuration: Obscuration | null, targetGlow: number): FogEaseInput => ({
    visibilitySM: 2,
    skyObscured: false,
    gateOpen: true,
    targetDensity: stageFogDensity(2, 1),
    targetHeightM: 400,
    targetTint: stageFogTint(obscuration),
    targetGlow,
    cloudsOn: true,
  })
  const half = WEATHER_STAGE_FOG_EASE_MS / 2

  it('eases the tint and glow half way at half the ease time', () => {
    const from = fog(null, WEATHER_STAGE_FOG_GLOW)
    const to = fog('haze', 0)
    const ease = nextFogEase(NO_FOG_EASE, from, to, 0)
    expect(easedFogTint(ease, to.targetTint, 0)).toEqual(stageFogTint(null))
    expect(easedFogTint(ease, to.targetTint, half)[0]).toBeCloseTo((0.62 + 0.7) / 2, 12)
    expect(easedFogTint(ease, to.targetTint, half)[1]).toBeCloseTo(0.66, 12)
    expect(easedFogTint(ease, to.targetTint, half)[2]).toBeCloseTo((0.7 + 0.58) / 2, 12)
    expect(easedFogGlow(ease, to.targetGlow, half)).toBeCloseTo(WEATHER_STAGE_FOG_GLOW / 2, 12)
    expect(easedFogTint(ease, to.targetTint, WEATHER_STAGE_FOG_EASE_MS)).toEqual(to.targetTint)
    expect(easedFogGlow(ease, to.targetGlow, WEATHER_STAGE_FOG_EASE_MS)).toBe(0)
  })

  it('eases a change of obscuration alone as a weather step', () => {
    const ease = nextFogEase(NO_FOG_EASE, fog(null, WEATHER_STAGE_FOG_GLOW), fog('haze', WEATHER_STAGE_FOG_GLOW), 0)
    expect(easedFogTint(ease, stageFogTint('haze'), half)[0]).toBeCloseTo(0.66, 12)
  })

  it('eases a change of glow alone as a weather step', () => {
    const ease = nextFogEase(NO_FOG_EASE, fog('haze', WEATHER_STAGE_FOG_GLOW), fog('haze', 0), 0)
    expect(easedFogGlow(ease, 0, half)).toBeCloseTo(WEATHER_STAGE_FOG_GLOW / 2, 12)
  })

  it('applies the glow at once when the clouds are switched, and leaves an ease in flight alone', () => {
    const [none, haze] = [fog(null, 0), fog('haze', 0)]
    const switched = { ...fog('haze', WEATHER_STAGE_FOG_GLOW), cloudsOn: false }
    expect(easedFogGlow(nextFogEase(NO_FOG_EASE, haze, switched, 0), switched.targetGlow, 0)).toBe(
      WEATHER_STAGE_FOG_GLOW,
    )

    const easing = nextFogEase(NO_FOG_EASE, none, haze, 0)
    const after = nextFogEase(easing, haze, switched, half)
    expect(after).toEqual(easing)
  })

  it('applies the tint and glow at once when no density is shown now', () => {
    const from: FogEaseInput = {
      ...fog(null, 0),
      visibilitySM: undefined,
      targetDensity: 0,
    }
    const to = fog('smoke', WEATHER_STAGE_FOG_GLOW)
    const ease = nextFogEase(NO_FOG_EASE, from, to, 0)
    expect(easedFogTint(ease, to.targetTint, 0)).toEqual(to.targetTint)
    expect(easedFogGlow(ease, to.targetGlow, 0)).toBe(WEATHER_STAGE_FOG_GLOW)
    expect(easedFogDensity(ease, to.targetDensity, 0)).toBe(0)
  })

  it('goes on from the colour and glow shown when a step interrupts an ease', () => {
    const first = nextFogEase(NO_FOG_EASE, fog(null, WEATHER_STAGE_FOG_GLOW), fog('haze', 0), 0)
    const shownTint = easedFogTint(first, stageFogTint('haze'), 3000)
    const shownGlow = easedFogGlow(first, 0, 3000)
    const second = nextFogEase(first, fog('haze', 0), fog('smoke', WEATHER_STAGE_FOG_GLOW), 3000)
    const atStep = easedFogTint(second, stageFogTint('smoke'), 3000)
    for (const channel of [0, 1, 2]) {
      expect(atStep[channel]).toBeCloseTo(shownTint[channel], 9)
    }
    expect(easedFogGlow(second, WEATHER_STAGE_FOG_GLOW, 3000)).toBeCloseTo(shownGlow, 9)
    expect(easedFogTint(second, stageFogTint('smoke'), 3000 + WEATHER_STAGE_FOG_EASE_MS)).toEqual(stageFogTint('smoke'))
    expect(easedFogGlow(second, WEATHER_STAGE_FOG_GLOW, 3000 + WEATHER_STAGE_FOG_EASE_MS)).toBe(WEATHER_STAGE_FOG_GLOW)
  })

  it('applies the gate closing at once, also with an ease in flight', () => {
    const easing = nextFogEase(NO_FOG_EASE, fog(null, WEATHER_STAGE_FOG_GLOW), fog('haze', 0), 0)
    const closed: FogEaseInput = { ...fog('smoke', WEATHER_STAGE_FOG_GLOW), gateOpen: false, targetDensity: 0 }
    const ended = nextFogEase(easing, fog('haze', 0), closed, 2000)
    expect(easedFogTint(ended, closed.targetTint, 2000)).toEqual(closed.targetTint)
    expect(easedFogGlow(ended, closed.targetGlow, 2000)).toBe(WEATHER_STAGE_FOG_GLOW)
  })

  it('applies the gate opening at once with the new tint and glow', () => {
    const closed: FogEaseInput = { ...fog('haze', 0), gateOpen: false, targetDensity: 0 }
    const opened = nextFogEase(NO_FOG_EASE, closed, fog('smoke', WEATHER_STAGE_FOG_GLOW), 5000)
    expect(easedFogTint(opened, stageFogTint('smoke'), 5000)).toEqual(stageFogTint('smoke'))
    expect(easedFogGlow(opened, WEATHER_STAGE_FOG_GLOW, 5000)).toBe(WEATHER_STAGE_FOG_GLOW)
  })
})

describe('stageFogExtinction', () => {
  it('is ln 20 at fogIntensity 1', () => {
    expect(stageFogExtinction(1, 1)).toBeCloseTo(Math.log(20), 12)
  })

  it('doubles the optical depth at fogIntensity 2', () => {
    expect(stageFogExtinction(1, 2)).toBeCloseTo(2 * Math.log(20), 12)
  })

  it('is 0 at fogIntensity 0', () => {
    expect(stageFogExtinction(1, 0)).toBe(0)
  })

  it('clamps a negative fogIntensity to 0', () => {
    expect(stageFogExtinction(1, -1)).toBe(0)
  })

  it.each([0.25, 0.5, 1, 3, 6, 8])('leaves 5 percent of the contrast at the reported visibility (%d SM)', (visibSM) => {
    const opticalDepth = stageFogExtinction(1, 1) * stageFogDensity(visibSM, 1) * visibSM * STATUTE_MILES_TO_METERS
    expect(Math.abs(Math.exp(-opticalDepth) - 0.05)).toBeLessThan(1e-9)
  })
})

describe('sceneFogValues', () => {
  // What Cesium's scene.fog holds when the hook does not tune it from METAR visibility.
  const noWeather = {
    density: 0.0006,
    visualDensityScalar: 0.15,
    screenSpaceErrorFactor: 2.0,
    minimumBrightness: 0.03,
  }

  it('tunes scene.fog from fogDensity while the Cesium stage draws no fog', () => {
    expect(sceneFogValues({ fogEnabled: true, fogDensity: 0.0083, stageDrawsFog: false })).toEqual({
      enabled: true,
      density: 0.0083,
      visualDensityScalar: 0.15 + (0.0083 / 0.015) * 0.85,
      screenSpaceErrorFactor: 2.0,
      minimumBrightness: 0.1,
    })
  })

  it('applies the no-weather values while the Cesium stage draws the fog', () => {
    expect(sceneFogValues({ fogEnabled: true, fogDensity: 0.0083, stageDrawsFog: true })).toEqual({
      enabled: true,
      ...noWeather,
    })
  })

  it('applies the no-weather values at fogDensity 0 either way', () => {
    expect(sceneFogValues({ fogEnabled: true, fogDensity: 0, stageDrawsFog: false })).toEqual({
      enabled: true,
      ...noWeather,
    })
    expect(sceneFogValues({ fogEnabled: true, fogDensity: 0, stageDrawsFog: true })).toEqual({
      enabled: true,
      ...noWeather,
    })
  })

  it('leaves scene.fog off when the fog is toggled off, whatever the density or the stage', () => {
    expect(sceneFogValues({ fogEnabled: false, fogDensity: 0.0083, stageDrawsFog: false })).toEqual({
      enabled: false,
      ...noWeather,
    })
    expect(sceneFogValues({ fogEnabled: false, fogDensity: 0.0083, stageDrawsFog: true })).toEqual({
      enabled: false,
      ...noWeather,
    })
  })
})

describe('stageDrawsFog', () => {
  it('is true only with the fog gate on and an anchor frame', () => {
    expect(stageDrawsFog(true, true)).toBe(true)
    expect(stageDrawsFog(true, false)).toBe(false)
    expect(stageDrawsFog(false, true)).toBe(false)
    expect(stageDrawsFog(false, false)).toBe(false)
  })
})

describe('weatherStageGates', () => {
  const allOn: WeatherStageGateInput = {
    showWeatherEffects: true,
    showClouds: true,
    showBabylonFog: true,
    viewMode: '3d',
    logDepth: true,
    showLightning: true,
    stormActive: false,
    isInset: false,
    showPrecipitation: true,
    groundWet: false,
    preset: 'high',
  }

  it('draws clouds and fog with everything on', () => {
    expect(weatherStageGates(allOn)).toEqual({
      stage: true,
      clouds: true,
      fog: true,
      lightning: false,
      wetGround: false,
      missingLogDepth: false,
    })
  })

  it('maps showClouds to clouds and showBabylonFog to fog', () => {
    expect(weatherStageGates({ ...allOn, showClouds: false })).toMatchObject({ stage: true, clouds: false, fog: true })
    expect(weatherStageGates({ ...allOn, showBabylonFog: false })).toMatchObject({
      stage: true,
      clouds: true,
      fog: false,
    })
  })

  it('drops the stage when neither clouds nor fog are wanted', () => {
    expect(weatherStageGates({ ...allOn, showClouds: false, showBabylonFog: false }).stage).toBe(false)
  })

  it.each([
    ['the master weather switch is off', { showWeatherEffects: false }],
    ['the view is top-down', { viewMode: 'topdown' as const }],
  ])('draws nothing when %s', (_reason, change) => {
    expect(weatherStageGates({ ...allOn, ...change })).toEqual({
      stage: false,
      clouds: false,
      fog: false,
      lightning: false,
      wetGround: false,
      missingLogDepth: false,
    })
  })

  it('hides the stage and flags it when the logarithmic depth buffer is off', () => {
    expect(weatherStageGates({ ...allOn, logDepth: false })).toEqual({
      stage: false,
      clouds: false,
      fog: false,
      lightning: false,
      wetGround: false,
      missingLogDepth: true,
    })
  })

  it('does not flag missing log depth when the stage is not wanted anyway', () => {
    expect(weatherStageGates({ ...allOn, logDepth: false, showWeatherEffects: false }).missingLogDepth).toBe(false)
  })

  const storm = { ...allOn, stormActive: true }
  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])('draws flashes in a storm with clouds %s and fog %s', (showClouds, showBabylonFog) => {
    expect(weatherStageGates({ ...storm, showClouds, showBabylonFog })).toEqual({
      stage: true,
      clouds: showClouds,
      fog: showBabylonFog,
      lightning: true,
      wetGround: false,
      missingLogDepth: false,
    })
  })

  const noClouds = { showClouds: false, showBabylonFog: false }
  it.each([
    ['without a storm', { stormActive: false }],
    ['with lightning off', { showLightning: false }],
  ])('draws as without a storm %s', (_reason, change) => {
    expect(weatherStageGates({ ...storm, ...change })).toEqual(weatherStageGates(allOn))
    expect(weatherStageGates({ ...storm, ...noClouds, ...change }).stage).toBe(false)
  })

  it("draws a storm's flashes in an inset", () => {
    expect(weatherStageGates({ ...storm, ...noClouds, isInset: true })).toMatchObject({ stage: true, lightning: true })
  })

  it.each([
    ['the master weather switch is off', { showWeatherEffects: false }],
    ['the view is top-down', { viewMode: 'topdown' as const }],
    ['the logarithmic depth buffer is off', { logDepth: false }],
  ])('draws no storm at all when %s', (_reason, change) => {
    expect(weatherStageGates({ ...storm, ...change })).toMatchObject({ stage: false, lightning: false })
    expect(weatherStageGates({ ...storm, ...noClouds, ...change })).toMatchObject({ stage: false, lightning: false })
  })

  it('flags missing log depth in a storm only when clouds or fog are wanted', () => {
    expect(weatherStageGates({ ...storm, logDepth: false }).missingLogDepth).toBe(true)
    expect(weatherStageGates({ ...storm, ...noClouds, logDepth: false }).missingLogDepth).toBe(false)
  })

  const wet = { ...allOn, groundWet: true }
  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])('draws wet ground with clouds %s and fog %s', (showClouds, showBabylonFog) => {
    expect(weatherStageGates({ ...wet, showClouds, showBabylonFog })).toEqual({
      stage: true,
      clouds: showClouds,
      fog: showBabylonFog,
      lightning: false,
      wetGround: true,
      missingLogDepth: false,
    })
  })

  it('draws wet ground at medium quality too', () => {
    expect(weatherStageGates({ ...wet, preset: 'medium' }).wetGround).toBe(true)
  })

  it.each([
    ['the ground is dry', { groundWet: false }],
    ['the master weather switch is off', { showWeatherEffects: false }],
    ['precipitation is off', { showPrecipitation: false }],
    ['the view is top-down', { viewMode: 'topdown' as const }],
    ['the view is an inset', { isInset: true }],
    ['the logarithmic depth buffer is off', { logDepth: false }],
    ['the quality is low', { preset: 'low' as const }],
  ])('draws no wet ground when %s', (_reason, change) => {
    expect(weatherStageGates({ ...wet, ...change }).wetGround).toBe(false)
    expect(weatherStageGates({ ...wet, ...noClouds, ...change })).toMatchObject({ stage: false, wetGround: false })
  })

  it('does not flag missing log depth for wet ground alone', () => {
    expect(weatherStageGates({ ...wet, ...noClouds, logDepth: false }).missingLogDepth).toBe(false)
  })
})

describe('nextWeatherAnchor', () => {
  const oak = { airportIcao: 'KOAK', lat: 37.7213, lon: -122.2208 }

  it('is null without a reference position', () => {
    expect(nextWeatherAnchor(null, { airportIcao: null, lat: null, lon: null })).toBeNull()
  })

  it('anchors on the airport reference the first time, carrying the airport elevation as ground hint', () => {
    expect(nextWeatherAnchor(null, { ...oak, groundHintM: 2.7 })).toEqual({
      key: 'airport:KOAK',
      lat: oak.lat,
      lon: oak.lon,
      groundHintM: 2.7,
    })
  })

  it('keeps the same anchor object under small reference moves at the same airport', () => {
    const first = nextWeatherAnchor(null, oak)
    // About 22 m north: inside the airport re-anchor distance.
    expect(nextWeatherAnchor(first, { ...oak, lat: oak.lat + 0.0002 })).toBe(first)
  })

  it('re-anchors within the same airport once the reference moves past the airport re-anchor distance', () => {
    const first = nextWeatherAnchor(null, oak)
    // About 330 m north, e.g. a custom tower position arriving after the first render.
    const moved = nextWeatherAnchor(first, { ...oak, lat: oak.lat + 0.003 })
    expect(moved).not.toBe(first)
    expect(moved).toEqual({ key: 'airport:KOAK', lat: oak.lat + 0.003, lon: oak.lon, groundHintM: null })
  })

  it('re-anchors on an airport switch', () => {
    const first = nextWeatherAnchor(null, oak)
    const sfo = { airportIcao: 'KSFO', lat: 37.6188, lon: -122.375 }
    expect(nextWeatherAnchor(first, sfo)).toEqual({
      key: 'airport:KSFO',
      lat: sfo.lat,
      lon: sfo.lon,
      groundHintM: null,
    })
  })

  it('keeps the anchor under orbit-follow jitter without an airport', () => {
    const first = nextWeatherAnchor(null, { airportIcao: null, lat: 40, lon: -100 })
    // About 1.1 km north: well inside the free re-anchor distance.
    expect(nextWeatherAnchor(first, { airportIcao: null, lat: 40.01, lon: -100 })).toBe(first)
  })

  it('re-anchors a followed aircraft once it has moved past the re-anchor distance', () => {
    const first = nextWeatherAnchor(null, { airportIcao: null, lat: 40, lon: -100 })
    // About 5.6 km north.
    const moved = nextWeatherAnchor(first, { airportIcao: null, lat: 40.05, lon: -100 })
    expect(moved).not.toBe(first)
    expect(moved).toEqual({ key: 'free', lat: 40.05, lon: -100, groundHintM: null })
  })

  it('re-anchors when the airport is left for orbit-follow', () => {
    const first = nextWeatherAnchor(null, oak)
    expect(nextWeatherAnchor(first, { airportIcao: null, lat: oak.lat, lon: oak.lon })?.key).toBe('free')
  })
})

describe('anchorGround', () => {
  const den = 'airport:KDEN'
  const base = { key: den, previous: null, moved: true }
  const noSample = { sampledM: undefined, ellipsoidProvider: false }

  it('uses the sampled terrain height from a real terrain provider', () => {
    expect(anchorGround({ ...base, sampledM: -28.5, ellipsoidProvider: false, hintM: 2.7 })).toEqual({
      key: den,
      groundM: -28.5,
      sampled: true,
    })
  })

  it('keeps the airport elevation hint, as a placeholder, while the provider is still the bare ellipsoid', () => {
    expect(anchorGround({ ...base, sampledM: 0, ellipsoidProvider: true, hintM: 1656 })).toEqual({
      key: den,
      groundM: 1656,
      sampled: false,
    })
  })

  it('falls back to the hint when the sample has no height', () => {
    expect(anchorGround({ ...base, ...noSample, hintM: 1656 })).toEqual({ key: den, groundM: 1656, sampled: false })
  })

  it('is a 0 placeholder with neither a usable sample, a hint nor a previous ground', () => {
    expect(anchorGround({ ...base, sampledM: undefined, ellipsoidProvider: true, hintM: null })).toEqual({
      key: den,
      groundM: 0,
      sampled: false,
    })
  })

  it('carries the previous sampled ground of the same key to a new location as a placeholder, ahead of the hint', () => {
    const previous: FrameGround = { key: den, groundM: 1634.2, sampled: true }
    expect(anchorGround({ ...base, ...noSample, hintM: 1656, previous })).toEqual({
      key: den,
      groundM: 1634.2,
      sampled: false,
    })
  })

  it('keeps the previous sampled ground at the same location when a new sample has no height', () => {
    const previous: FrameGround = { key: den, groundM: 1634.2, sampled: true }
    expect(anchorGround({ ...base, ...noSample, moved: false, hintM: 1656, previous })).toEqual(previous)
  })

  it('takes the hint over the previous ground of another key', () => {
    const previous: FrameGround = { key: 'airport:KOAK', groundM: -28.5, sampled: true }
    expect(anchorGround({ ...base, ...noSample, hintM: 1656, previous })).toEqual({
      key: den,
      groundM: 1656,
      sampled: false,
    })
  })

  it('carries the previous ground of another key as a placeholder when there is no hint (airport to orbit-follow)', () => {
    const previous: FrameGround = { key: den, groundM: 1634.2, sampled: true }
    expect(anchorGround({ ...base, ...noSample, key: 'free', hintM: null, previous })).toEqual({
      key: 'free',
      groundM: 1634.2,
      sampled: false,
    })
  })

  it('keeps the previous placeholder of the same key when there is no hint', () => {
    const previous: FrameGround = { key: den, groundM: 1656, sampled: false }
    expect(anchorGround({ ...base, ...noSample, hintM: null, previous })).toEqual(previous)
  })

  it('takes a new sample over the previous sampled ground', () => {
    const previous: FrameGround = { key: den, groundM: 1634.2, sampled: true }
    expect(anchorGround({ ...base, sampledM: 1640, ellipsoidProvider: false, hintM: 1656, previous }).groundM).toBe(
      1640,
    )
  })
})

describe('noiseOriginNeedsReset', () => {
  const origin = { key: 'free', lat: 40, lon: -100 }

  it('resets without an origin', () => {
    expect(noiseOriginNeedsReset(null, origin)).toBe(true)
  })

  it('resets when the anchor key changes', () => {
    expect(noiseOriginNeedsReset(origin, { ...origin, key: 'airport:KDEN' })).toBe(true)
  })

  it('keeps the origin while the anchor is within the reset distance', () => {
    // About 44 km north.
    expect(noiseOriginNeedsReset(origin, { ...origin, lat: 40.4 })).toBe(false)
  })

  it('resets once the anchor is beyond the reset distance', () => {
    expect(WEATHER_STAGE_NOISE_ORIGIN_RESET_M).toBe(50000)
    // About 56 km north.
    expect(noiseOriginNeedsReset(origin, { ...origin, lat: 40.5 })).toBe(true)
  })
})

describe('groundShiftStart', () => {
  const key = 'airport:KDEN'
  const sampled = (groundM: number): FrameGround => ({ key, groundM, sampled: true })
  const placeholder = (groundM: number): FrameGround => ({ key, groundM, sampled: false })

  it('is 0 for the first frame', () => {
    expect(groundShiftStart(null, sampled(1634), 0)).toBe(0)
  })

  it('replaces a placeholder ground at once instead of blending from it', () => {
    const previous = { ground: placeholder(0), shiftStartM: 0, shiftStartMs: 0 }
    expect(groundShiftStart(previous, sampled(1634), 100)).toBe(0)
  })

  it('does not blend to a placeholder ground', () => {
    const previous = { ground: sampled(1634), shiftStartM: 0, shiftStartMs: 0 }
    expect(groundShiftStart(previous, placeholder(1656), 100)).toBe(0)
  })

  it('does not blend across an anchor key change', () => {
    const previous = { ground: { key: 'airport:KOAK', groundM: -28, sampled: true }, shiftStartM: 0, shiftStartMs: 0 }
    expect(groundShiftStart(previous, sampled(1634), 100)).toBe(0)
  })

  it('blends between two sampled grounds of the same key, carrying the shift still blending', () => {
    const previous = { ground: sampled(1634), shiftStartM: 10, shiftStartMs: 0 }
    expect(groundShiftStart(previous, sampled(1640), WEATHER_STAGE_GROUND_BLEND_MS / 2)).toBeCloseTo(6 + 5)
  })
})

describe('horizontalNoiseOffset', () => {
  it('drops the vertical component, which grows with the distance from the noise origin', () => {
    expect(horizontalNoiseOffset({ x: 1200, y: -500000, z: -19600 })).toEqual({ x: 1200, y: -500000, z: 0 })
  })
})

describe('fog shader', () => {
  it.each([
    ['cloud', CLOUD_STAGE_FS],
    ['composite', WEATHER_COMPOSITE_FS],
  ])('caps the fog density at its ground value below the anchor ground in the %s pass', (_pass, source) => {
    // Clamping only the camera height let points below the ground grow exponentially denser fog.
    expect(source).not.toContain('float h0 = max(ro.z, 0.0);')
    expect(source).toContain('fogBelowGroundLength(')
  })
})

describe('groundBlendShift', () => {
  it('starts at the full ground change', () => {
    expect(groundBlendShift(30, 0)).toBe(30)
  })

  it('falls linearly to 0 over the blend time', () => {
    expect(groundBlendShift(30, WEATHER_STAGE_GROUND_BLEND_MS / 2)).toBeCloseTo(15)
  })

  it('stays 0 after the blend time', () => {
    expect(groundBlendShift(-30, WEATHER_STAGE_GROUND_BLEND_MS * 2)).toBe(0)
  })
})

describe('effectiveVisibilitySM', () => {
  it('uses the METAR visibility without interpolation', () => {
    expect(effectiveVisibilitySM({ metarSM: 3, useInterpolation: false, interpolatedSM: 7 })).toBe(3)
  })

  it('uses the interpolated visibility while weather interpolation is active', () => {
    expect(effectiveVisibilitySM({ metarSM: 3, useInterpolation: true, interpolatedSM: 7 })).toBe(7)
  })

  it('falls back to the METAR while interpolation has no result yet', () => {
    expect(effectiveVisibilitySM({ metarSM: 3, useInterpolation: true, interpolatedSM: undefined })).toBe(3)
  })
})

describe('weatherStageHasWork', () => {
  const nothing = { layerCount: 0, fogDensity: 0, lightning: false, wetGround: false, hasFrame: true }

  it('is false with no cloud layers, no fog and no lightning', () => {
    expect(weatherStageHasWork(nothing)).toBe(false)
  })

  it('is true with clouds, with fog or through a storm with lightning, lit or not', () => {
    expect(weatherStageHasWork({ ...nothing, layerCount: 1 })).toBe(true)
    expect(weatherStageHasWork({ ...nothing, fogDensity: 800 })).toBe(true)
    expect(weatherStageHasWork({ ...nothing, lightning: true })).toBe(true)
  })

  it('is true with wet ground alone', () => {
    expect(weatherStageHasWork({ ...nothing, wetGround: true })).toBe(true)
  })

  it('is false without a frame to draw in, whatever the weather', () => {
    expect(
      weatherStageHasWork({ layerCount: 1, fogDensity: 800, lightning: true, wetGround: true, hasFrame: false }),
    ).toBe(false)
  })
})
