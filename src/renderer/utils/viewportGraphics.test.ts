import { describe, expect, it } from 'vitest'
import { DEFAULT_INSET_GRAPHICS_SETTINGS } from '@/types/settings'
import { resolveViewportGraphics } from '@/utils/viewportGraphics'

type ResolverSettings = Parameters<typeof resolveViewportGraphics>[0]

const baseInset = {
  ...DEFAULT_INSET_GRAPHICS_SETTINGS,
  silhouettes: false,
  msaa: 'low' as const,
  preloadTiles: false,
  terrain: 'low' as const,
  cache: 'minimal' as const,
}

function settings(overrides: Partial<ResolverSettings> = {}): ResolverSettings {
  return {
    msaaSamples: 4,
    enableFxaa: true,
    enableHdr: false,
    enableAmbientOcclusion: false,
    enableAircraftSilhouettes: false,
    insetGraphics: baseInset,
    terrainQuality: 3,
    inMemoryTileCacheSize: 500,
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
      terrainScreenSpaceError: 4,
      tileCacheSize: 500,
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
      terrainScreenSpaceError: 4,
      tileCacheSize: 500,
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
      terrainScreenSpaceError: 16,
      tileCacheSize: 50,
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
      terrainScreenSpaceError: 16,
      tileCacheSize: 50,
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

  it.each([
    [1, 16],
    [2, 8],
    [3, 4],
    [4, 2],
    [5, 1],
  ])('maps main terrain quality %i to a screen space error of %i', (terrainQuality, expected) => {
    const resolved = resolveViewportGraphics(settings({ terrainQuality }), false)
    expect(resolved.terrainScreenSpaceError).toBe(expected)
  })

  it.each([
    ['low', 16],
    ['medium', 12],
    ['match', 2],
  ] as const)('maps an inset terrain preset of %s to an error of %i when the main view uses 2', (terrain, expected) => {
    const resolved = resolveViewportGraphics(
      settings({ terrainQuality: 4, insetGraphics: { ...baseInset, terrain } }),
      true,
    )
    expect(resolved.terrainScreenSpaceError).toBe(expected)
  })

  it.each([
    ['minimal', 50],
    ['standard', 200],
    ['match', 2000],
  ] as const)('maps an inset cache preset of %s to %i tiles when the main view keeps 2000', (cache, expected) => {
    const resolved = resolveViewportGraphics(
      settings({ inMemoryTileCacheSize: 2000, insetGraphics: { ...baseInset, cache } }),
      true,
    )
    expect(resolved.tileCacheSize).toBe(expected)
  })

  it('takes the main view tile cache size as it is', () => {
    expect(resolveViewportGraphics(settings({ inMemoryTileCacheSize: 2000 }), false).tileCacheSize).toBe(2000)
  })
})
