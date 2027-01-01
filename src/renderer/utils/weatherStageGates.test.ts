import { describe, expect, it } from 'vitest'
import { type WeatherStageGateInput, weatherStageGates, weatherStageHasWork } from '@/utils/weatherStageGates'

describe('weatherStageGates', () => {
  const allOn: WeatherStageGateInput = {
    showWeatherEffects: true,
    showClouds: true,
    showFog: true,
    viewMode: '3d',
    logDepth: true,
    showLightning: true,
    stormActive: false,
    isInset: false,
    showPrecipitation: true,
    groundWet: false,
    snowLies: false,
    blowingSnow: null,
    preset: 'high',
  }

  it('draws clouds and fog with everything on', () => {
    expect(weatherStageGates(allOn)).toEqual({
      stage: true,
      clouds: true,
      fog: true,
      lightning: false,
      wetGround: false,
      snow: false,
      blowingSnow: null,
      missingLogDepth: false,
    })
  })

  it('maps showClouds to clouds and showFog to fog', () => {
    expect(weatherStageGates({ ...allOn, showClouds: false })).toMatchObject({ stage: true, clouds: false, fog: true })
    expect(weatherStageGates({ ...allOn, showFog: false })).toMatchObject({
      stage: true,
      clouds: true,
      fog: false,
    })
  })

  it('drops the stage when neither clouds nor fog are wanted', () => {
    expect(weatherStageGates({ ...allOn, showClouds: false, showFog: false }).stage).toBe(false)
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
      snow: false,
      blowingSnow: null,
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
      snow: false,
      blowingSnow: null,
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
  ])('draws flashes in a storm with clouds %s and fog %s', (showClouds, showFog) => {
    expect(weatherStageGates({ ...storm, showClouds, showFog })).toEqual({
      stage: true,
      clouds: showClouds,
      fog: showFog,
      lightning: true,
      wetGround: false,
      snow: false,
      blowingSnow: null,
      missingLogDepth: false,
    })
  })

  const noClouds = { showClouds: false, showFog: false }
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
  ])('draws wet ground with clouds %s and fog %s', (showClouds, showFog) => {
    expect(weatherStageGates({ ...wet, showClouds, showFog })).toEqual({
      stage: true,
      clouds: showClouds,
      fog: showFog,
      lightning: false,
      wetGround: true,
      snow: false,
      blowingSnow: null,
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

  const snowy = { ...allOn, ...noClouds, snowLies: true }
  const snowAlone = {
    stage: true,
    clouds: false,
    fog: false,
    lightning: false,
    wetGround: false,
    snow: true,
    blowingSnow: null,
    missingLogDepth: false,
  }
  it.each([
    ['the 3D view', {}],
    ['the top-down view', { viewMode: 'topdown' as const }],
    ['an inset', { isInset: true }],
    ['a top-down inset', { isInset: true, viewMode: 'topdown' as const }],
    ['low quality', { preset: 'low' as const }],
  ])('brings the stage in for lying snow alone in %s', (_where, change) => {
    expect(weatherStageGates({ ...snowy, ...change })).toEqual(snowAlone)
  })

  it.each([
    ['no snow lies', { snowLies: false }],
    ['precipitation is off', { showPrecipitation: false }],
    ['the master weather switch is off', { showWeatherEffects: false }],
    ['the logarithmic depth buffer is off', { logDepth: false }],
  ])('draws no snow when %s', (_reason, change) => {
    expect(weatherStageGates({ ...snowy, ...change })).toEqual({ ...snowAlone, stage: false, snow: false })
  })

  it('draws the snow alone in the top-down view, whatever the weather', () => {
    const all = { ...allOn, stormActive: true, groundWet: true, snowLies: true, viewMode: 'topdown' as const }
    expect(weatherStageGates(all)).toEqual(snowAlone)
  })

  const KINDS = ['drifting', 'blowing'] as const
  const blown = { ...allOn, ...noClouds }
  const blownAlone = { ...snowAlone, snow: false }
  const views = [
    ['the 3D view', {}],
    ['an inset', { isInset: true }],
    ['the top-down view', { viewMode: 'topdown' as const }],
    ['low quality', { preset: 'low' as const }],
  ] as const
  it.each(KINDS.flatMap((blowingSnow) => views.map(([where, change]) => [blowingSnow, where, change] as const)))(
    'brings the stage in for %s snow alone in %s',
    (blowingSnow, _where, change) => {
      expect(weatherStageGates({ ...blown, ...change, blowingSnow })).toEqual({ ...blownAlone, blowingSnow })
    },
  )

  it.each(
    KINDS.flatMap((blowingSnow) =>
      [
        { showPrecipitation: false },
        { showWeatherEffects: false },
        { showPrecipitation: false, showWeatherEffects: false },
        { logDepth: false },
        { isInset: true, showPrecipitation: false },
        { isInset: true, showWeatherEffects: false },
      ].map((change) => [blowingSnow, change] as const),
    ),
  )('draws no %s snow with %o', (blowingSnow, change) => {
    expect(weatherStageGates({ ...blown, ...change, blowingSnow })).toEqual({ ...blownAlone, stage: false })
  })

  it.each([
    ['fog', { showFog: true }, { fog: true }],
    ['clouds', { showClouds: true }, { clouds: true }],
    ['lying snow', { snowLies: true }, { snow: true }],
  ])('draws it beside %s, which goes on alone when the report ends', (_what, change, part) => {
    const beside = { ...blown, ...change }
    expect(weatherStageGates({ ...beside, blowingSnow: 'blowing' })).toMatchObject({ ...part, blowingSnow: 'blowing' })
    expect(weatherStageGates(beside)).toMatchObject({ ...part, stage: true, blowingSnow: null })
  })
})

describe('weatherStageHasWork', () => {
  const nothing = {
    layerCount: 0,
    fogDensity: 0,
    lightning: false,
    wetGround: false,
    snow: false,
    blowingSnow: false,
    hasFrame: true,
  }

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

  it('is true with lying snow alone', () => {
    expect(weatherStageHasWork({ ...nothing, snow: true })).toBe(true)
  })

  it('is true with blowing snow alone', () => {
    expect(weatherStageHasWork({ ...nothing, blowingSnow: true })).toBe(true)
  })

  it('is false without a frame to draw in, whatever the weather', () => {
    expect(
      weatherStageHasWork({
        layerCount: 1,
        fogDensity: 800,
        lightning: true,
        wetGround: true,
        snow: true,
        blowingSnow: true,
        hasFrame: false,
      }),
    ).toBe(false)
  })
})
