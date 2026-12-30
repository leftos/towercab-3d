import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadStarCatalogue, parseStarCatalogue, STAR_FILE } from '@/utils/starCatalogue'

// The web project has no Node types, so the module is typed here.
const fs = (await import(`node:${'fs'}`)) as {
  existsSync(path: URL): boolean
  readFileSync(path: URL, encoding: 'utf8'): string
}

const shipped = (name: string) => new URL(`../public/stars/${name}`, import.meta.url)
const readShipped = () => JSON.parse(fs.readFileSync(shipped('bright-stars.json'), 'utf8')) as Record<string, unknown>

describe('the shipped table of bright stars', () => {
  const stars = parseStarCatalogue(readShipped())

  it('holds the 172 stars brighter than magnitude 3, brightest first', () => {
    expect(stars).toHaveLength(172)
    const magnitudes = stars.map((star) => star.magnitude)
    expect(magnitudes).toEqual([...magnitudes].sort((a, b) => a - b))
    expect(magnitudes[0]).toBe(-1.44)
    expect(magnitudes.at(-1)).toBeLessThan(3)
  })

  it('starts with Sirius and holds Polaris', () => {
    expect(stars[0].rightAscensionDeg).toBeCloseTo(101.28, 1)
    expect(stars[0].declinationDeg).toBeCloseTo(-16.73, 1)
    expect(stars.filter((star) => star.declinationDeg > 89.2)).toHaveLength(1)
  })

  it('gives every star a place in degrees and a colour index', () => {
    for (const star of stars) {
      expect(star.rightAscensionDeg).toBeGreaterThanOrEqual(0)
      expect(star.rightAscensionDeg).toBeLessThan(360)
      expect(Math.abs(star.declinationDeg)).toBeLessThanOrEqual(90)
      expect(Math.abs(star.colourIndex)).toBeLessThan(2.5)
    }
    expect(Math.max(...stars.map((star) => star.rightAscensionDeg))).toBeGreaterThan(300)
  })

  it('carries its credit, and its licence text stands beside it', () => {
    const { notice } = readShipped()
    for (const name of ['David Nash', 'CC BY-SA 4.0', 'ESA']) expect(notice).toContain(name)
    expect(fs.existsSync(shipped('LICENSE-CC-BY-SA-4.0.txt'))).toBe(true)
  })
})

describe('loadStarCatalogue', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the stars of the served file', async () => {
    const fetched = vi.fn(async (_path: string) => Response.json({ stars: [[10, 20, 1.5, 0.2]] }))
    vi.stubGlobal('fetch', fetched)
    await expect(loadStarCatalogue()).resolves.toEqual([
      { rightAscensionDeg: 10, declinationDeg: 20, magnitude: 1.5, colourIndex: 0.2 },
    ])
    expect(fetched.mock.calls[0][0]).toBe(STAR_FILE)
  })

  it.each([
    ['a missing file', () => new Response('', { status: 404 })],
    ['a body that is not JSON', () => new Response('<html>')],
    ['a file without stars', () => Response.json({ stars: [] })],
    ['a short row', () => Response.json({ stars: [[1, 2, 3]] })],
    ['a row with a text', () => Response.json({ stars: [[1, 2, 3, 'x']] })],
  ])('fails on %s and names the file', async (_name, respond) => {
    vi.stubGlobal('fetch', async () => respond())
    await expect(loadStarCatalogue()).rejects.toThrow(STAR_FILE)
  })
})
