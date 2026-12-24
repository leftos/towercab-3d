import { describe, expect, it } from 'vitest'
import { DEFAULT_INSET_GRAPHICS_SETTINGS } from '@/types/settings'
import { resolveViewportGraphics } from '@/utils/viewportGraphics'

type ResolverSettings = Parameters<typeof resolveViewportGraphics>[0]

const baseInset = {
  ...DEFAULT_INSET_GRAPHICS_SETTINGS,
  silhouettes: false,
  msaa: 'low' as const,
  preloadTiles: false,
}

function settings(overrides: Partial<ResolverSettings> = {}): ResolverSettings {
  return {
    msaaSamples: 4,
    enableFxaa: true,
    enableHdr: false,
    enableAmbientOcclusion: false,
    enableAircraftSilhouettes: false,
    insetGraphics: baseInset,
    ...overrides,
  }
}

describe('resolveViewportGraphics', () => {
  it('takes the main view settings as they are when every flag is on', () => {
    const resolved = resolveViewportGraphics(
      settings({
        msaaSamples: 8,
        enableFxaa: true,
        enableHdr: true,
        enableAmbientOcclusion: true,
        enableAircraftSilhouettes: true,
      }),
      false,
    )
    expect(resolved).toEqual({
      msaaSamples: 8,
      fxaa: true,
      hdr: true,
      ambientOcclusion: true,
      preloadTiles: true,
      outlines: true,
    })
  })

  it('takes the main view settings as they are when every flag is off', () => {
    const resolved = resolveViewportGraphics(
      settings({
        msaaSamples: 1,
        enableFxaa: false,
        enableHdr: false,
        enableAmbientOcclusion: false,
        enableAircraftSilhouettes: false,
      }),
      false,
    )
    expect(resolved).toEqual({
      msaaSamples: 1,
      fxaa: false,
      hdr: false,
      ambientOcclusion: false,
      preloadTiles: true,
      outlines: false,
    })
  })

  it.each([
    ['low', 2],
    ['medium', 4],
    ['match', 8],
  ] as const)('maps an inset msaa preset of %s to %i samples when the main view uses 8', (msaa, expected) => {
    const resolved = resolveViewportGraphics(settings({ msaaSamples: 8, insetGraphics: { ...baseInset, msaa } }), true)
    expect(resolved).toEqual({
      msaaSamples: expected,
      fxaa: true,
      hdr: false,
      ambientOcclusion: false,
      preloadTiles: false,
      outlines: false,
    })
  })

  it.each([true, false])('uses the inset preload setting when preload is %s', (preloadTiles) => {
    const resolved = resolveViewportGraphics(settings({ insetGraphics: { ...baseInset, preloadTiles } }), true)
    expect(resolved).toEqual({
      msaaSamples: 2,
      fxaa: true,
      hdr: false,
      ambientOcclusion: false,
      preloadTiles,
      outlines: false,
    })
  })

  it('enables outlines in the main view when aircraft silhouettes are on', () => {
    const resolved = resolveViewportGraphics(settings({ enableAircraftSilhouettes: true }), false)
    expect(resolved.outlines).toBe(true)
    expect(resolved.preloadTiles).toBe(true)
  })

  it('disables outlines in the main view when aircraft silhouettes are off', () => {
    const resolved = resolveViewportGraphics(settings({ enableAircraftSilhouettes: false }), false)
    expect(resolved.outlines).toBe(false)
  })

  it.each([
    ['both on', true, true, true],
    ['the inset flag off', true, false, false],
    ['the main flag off', false, true, false],
  ] as const)('resolves inset outlines with %s', (_label, main, inset, expected) => {
    const resolved = resolveViewportGraphics(
      settings({
        enableAircraftSilhouettes: main,
        insetGraphics: { ...baseInset, silhouettes: inset },
      }),
      true,
    )
    expect(resolved.outlines).toBe(expected)
  })
})
