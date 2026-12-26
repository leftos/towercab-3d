import { describe, expect, it } from 'vitest'
import { insetAreaShare, insetIframeUrl, readAreaShare, readAreaShareParam } from '@/utils/insetAreaShare'

describe('insetAreaShare', () => {
  it('measures a 200 x 210 px inset in a 390 x 700 px main viewport as 0.1538', () => {
    const share = insetAreaShare({ width: 200, height: 210 }, { width: 390, height: 700 })
    expect(share).toBeCloseTo(0.1538, 4)
  })

  it('measures a 0.24 x 0.30 layout in a 1920 x 1000 px main viewport as 0.072', () => {
    const share = insetAreaShare({ width: 460.8, height: 300 }, { width: 1920, height: 1000 })
    expect(share).toBeCloseTo(0.072, 6)
  })

  it('gives 1 for an inset the size of the main viewport', () => {
    expect(insetAreaShare({ width: 1920, height: 1000 }, { width: 1920, height: 1000 })).toBe(1)
  })

  it('never goes above 1 for an inset larger than the main viewport', () => {
    expect(insetAreaShare({ width: 3840, height: 2000 }, { width: 1920, height: 1000 })).toBe(1)
  })

  it.each([
    ['inset width zero', { width: 0, height: 100 }, { width: 1000, height: 1000 }],
    ['inset height zero', { width: 100, height: 0 }, { width: 1000, height: 1000 }],
    ['inset width NaN', { width: Number.NaN, height: 100 }, { width: 1000, height: 1000 }],
    ['inset height NaN', { width: 100, height: Number.NaN }, { width: 1000, height: 1000 }],
    ['main width zero', { width: 100, height: 100 }, { width: 0, height: 1000 }],
    ['main height zero', { width: 100, height: 100 }, { width: 1000, height: 0 }],
    ['main width NaN', { width: 100, height: 100 }, { width: Number.NaN, height: 1000 }],
    ['main height NaN', { width: 100, height: 100 }, { width: 1000, height: Number.NaN }],
  ])('returns null when %s', (_name, inset, main) => {
    expect(insetAreaShare(inset, main)).toBeNull()
  })
})

describe('readAreaShare', () => {
  it('reads a finite positive share from the payload', () => {
    expect(readAreaShare({ areaShare: 0.25 })).toBe(0.25)
  })

  it.each([
    ['zero', { areaShare: 0 }],
    ['negative', { areaShare: -0.1 }],
    ['NaN', { areaShare: Number.NaN }],
    ['infinite', { areaShare: Number.POSITIVE_INFINITY }],
    ['a string', { areaShare: '0.25' }],
    ['a string payload', '0.25'],
    ['no areaShare key', {}],
    ['a null payload', null],
    ['a missing payload', undefined],
  ] as const)('returns null for %s', (_name, payload) => {
    expect(readAreaShare(payload)).toBeNull()
  })
})

describe('readAreaShareParam', () => {
  it('reads a share from the URL parameter', () => {
    expect(readAreaShareParam('0.072')).toBe(0.072)
  })

  it.each([
    ['missing', null],
    ['empty', ''],
    ['not a number', 'abc'],
    ['zero', '0'],
    ['negative', '-1'],
    ['infinite', 'Infinity'],
  ] as const)('returns null when %s', (_name, value) => {
    expect(readAreaShareParam(value)).toBeNull()
  })
})

describe('insetIframeUrl', () => {
  const BASE = '/inset.html'
  const VIEWPORT_ID = 'vp-1'
  const ORIGIN = 'http://localhost:1420'

  it('holds the viewport id, parent origin and share', () => {
    const url = new URL(insetIframeUrl(null, BASE, VIEWPORT_ID, ORIGIN, 0.072), 'http://localhost')
    expect(url.pathname).toBe(BASE)
    expect(url.searchParams.get('viewportId')).toBe(VIEWPORT_ID)
    expect(url.searchParams.get('parentOrigin')).toBe(ORIGIN)
    expect(url.searchParams.get('areaShare')).toBe('0.072')
    expect(readAreaShareParam(url.searchParams.get('areaShare'))).toBe(0.072)
  })

  it('leaves the share out when it is null', () => {
    const url = new URL(insetIframeUrl(null, BASE, VIEWPORT_ID, ORIGIN, null), 'http://localhost')
    expect(url.searchParams.has('areaShare')).toBe(false)
    expect(url.searchParams.get('viewportId')).toBe(VIEWPORT_ID)
    expect(url.searchParams.get('parentOrigin')).toBe(ORIGIN)
  })

  it('stays equal after the share has changed', () => {
    const url = insetIframeUrl(null, BASE, VIEWPORT_ID, ORIGIN, 0.072)
    expect(insetIframeUrl(url, BASE, VIEWPORT_ID, ORIGIN, 0.5)).toBe(url)
  })
})
