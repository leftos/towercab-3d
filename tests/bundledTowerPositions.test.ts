import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '..')
const MEASURED = resolve(ROOT, 'scripts/shipping/data-generation/measured_tower_eyes.csv')

/** The airports whose tower eye is measured, from the first column of the table */
function measuredAirports(): string[] {
  const rows = readFileSync(MEASURED, 'utf8').trim().split('\n').slice(1)
  return rows.map((row) => row.split(',')[0])
}

function hasViewOrigin(icao: string): boolean {
  const path = resolve(ROOT, `src-tauri/resources/tower-positions/${icao}.json`)
  if (!existsSync(path)) return false
  const origin = JSON.parse(readFileSync(path, 'utf8')).view3d?.viewOrigin
  return [origin?.lat, origin?.lon, origin?.aglHeight].every((value) => typeof value === 'number')
}

describe('the bundled position files of airports with a measured tower eye', () => {
  it('keep the view origin that saved views count from', () => {
    const airports = measuredAirports()
    expect(airports.length).toBeGreaterThan(0)

    const lacking = airports.filter((icao) => !hasViewOrigin(icao))

    expect(lacking, `no view3d.viewOrigin with lat, lon and aglHeight: ${lacking.join(', ')}`).toEqual([])
  })
})
