import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readTowerPositions } from '../scripts/dev/mods'

const PLACE = { lat: 37.5, lon: -122.25, heading: 160.5 }
const BUNDLED = {
  view3d: { ...PLACE, aglHeight: 68.5 },
  view2d: { lat: 37.75, lon: -122.5, vNasRange: 150, heading: 0 },
}
const OWN_2D = { lat: 4, lon: 5, altitude: 2500, viewOrigin: { lat: 4.5, lon: 5.5 } }

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tc3d-dev-tower-positions-'))
  put('bundled/KOAK.json', BUNDLED)
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

function put(path: string, content: unknown): void {
  const file = join(dir, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
}

const served = () => readTowerPositions(join(dir, 'bundled'), join(dir, 'mods'))

describe('the tower positions of the dev server', () => {
  it.each(['height', 'aglHeight'])('takes the user 3D view with its %s and keeps the bundled 2D view', (name) => {
    put('mods/tower-positions/koak.json', { view3d: { ...PLACE, [name]: 20 } })

    expect(served()).toEqual({ KOAK: { ...BUNDLED, view3d: { ...PLACE, aglHeight: 20 } } })
  })

  it('takes the user 2D view and keeps the bundled 3D view, marked as not the user own', () => {
    put('mods/tower-positions/KOAK.json', { view2d: OWN_2D })

    expect(served()).toEqual({ KOAK: { view3d: BUNDLED.view3d, view2d: OWN_2D, view3dInherited: true } })
  })

  it('takes a position without views of its own as the 3D view', () => {
    put('mods/tower-positions.json', { koak: { ...PLACE, height: 20 } })

    expect(served()).toEqual({ KOAK: { ...BUNDLED, view3d: { ...PLACE, aglHeight: 20 } } })
  })

  it('serves the bundled view origin beside a user view with its own', () => {
    const viewOrigin = { lat: 1, lon: 2, aglHeight: 3 }
    put('bundled/KBIL.json', { view3d: { ...BUNDLED.view3d, viewOrigin } })
    const own = { ...PLACE, aglHeight: 20, viewOrigin: { lat: 7, lon: 8, aglHeight: 9 } }
    put('mods/tower-positions/KBIL.json', { view3d: own })

    expect(served()).toEqual({ KOAK: BUNDLED, KBIL: { view3d: own, bundledViewOrigin: viewOrigin } })
  })

  it('keeps the bundled position under a file that does not parse', () => {
    put('mods/tower-positions/KOAK.json', '{ "view3d": {')

    expect(served()).toEqual({ KOAK: BUNDLED })
  })
})
