import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ACCEPTED_CONVERTER_VERSION, exportModels, withoutLightsLine } from '../scripts/dev/film/exportModels'

let dir = ''

/** A GLB holding only its JSON chunk, naming its model as the converter does. */
function glb(liveryTitle: string, converterVersion: number): Buffer {
  const extras = { towercab3d: { liveryTitle, converterVersion, source: 'fsltl', folderName: `FSLTL_${liveryTitle}` } }
  let json = JSON.stringify({ asset: { version: '2.0', extras } })
  json = json.padEnd(Math.ceil(json.length / 4) * 4, ' ')
  const header = Buffer.alloc(20)
  header.write('glTF', 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(20 + json.length, 8)
  header.writeUInt32LE(json.length, 12)
  header.write('JSON', 16)
  return Buffer.concat([header, Buffer.from(json)])
}

function entry(modelName: string, aircraftType: string, airlineCode: string) {
  return { source: 'fsltl', modelName, aircraftType, airlineCode, atcId: null, gltfPath: 'C:/private' }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tc3d-export-'))
  const cache = join(dir, 'data', 'msfs_cache')
  mkdirSync(cache, { recursive: true })
  const models = [entry('Delta', 'B738', 'DAL'), entry('Old', 'B738', 'ASA'), entry('Extra', 'E170', 'SKW'), entry('Other', 'A320', 'UAL')]
  writeFileSync(join(dir, 'data', 'fsltl_model_cache.json'), JSON.stringify({ models }))
  writeFileSync(join(cache, 'fsltl_delta.glb'), glb('Delta', ACCEPTED_CONVERTER_VERSION))
  writeFileSync(join(cache, 'fsltl_old.glb'), glb('Old', 8))
  writeFileSync(join(cache, 'fsltl_extra.glb'), glb('Extra', ACCEPTED_CONVERTER_VERSION))
  writeFileSync(join(cache, 'fsltl_other.glb'), glb('Other', ACCEPTED_CONVERTER_VERSION))
  writeFileSync(join(cache, 'aig_x.glb'), glb('Delta', ACCEPTED_CONVERTER_VERSION))
  const timeline = (callsign: string, aircraftType: string | null) => ({ callsign, metadata: { aircraftType }, observations: [] })
  const replay = { version: 2, timelines: [timeline('DAL123', 'B738'), timeline('ASA4', 'B738'), timeline('UAL1', null)] }
  writeFileSync(join(dir, 'replay.json'), JSON.stringify(replay))
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

const run = (also: string[], out = join(dir, 'out'), communityPath: string | null = null) =>
  exportModels({ replays: [join(dir, 'replay.json')], also, out, dataDir: join(dir, 'data'), communityPath })

const airplanes = () => join(dir, 'Community', 'fsltl-traffic-base', 'SimObjects', 'Airplanes')

/** Puts an aircraft folder with those files in the package. */
function aircraft(name: string, files: Record<string, string | Buffer>): void {
  mkdirSync(join(airplanes(), name), { recursive: true })
  for (const [file, text] of Object.entries(files)) writeFileSync(join(airplanes(), name, file), text)
}

/** Exports Delta and Extra and gives the lights in the manifest and the models the report names without. */
function exportedLights() {
  const { withoutLights, lightsError } = run(['Extra'], join(dir, 'out'), join(dir, 'Community'))
  const entries = JSON.parse(readFileSync(join(dir, 'out', 'manifest.json'), 'utf8'))
  return { lights: entries.map((written: { lights?: unknown }) => written.lights), withoutLights, lightsError }
}

describe('exportModels', () => {
  it('copies the current models of the pairs and the named extras, with their manifest', () => {
    const report = run(['Extra'])
    expect(report.found).toEqual(['DAL B738'])
    expect(report.missing).toEqual(['ASA B738'])
    expect(report.files).toBe(2)
    expect(report.withoutLights).toEqual(['Delta', 'Extra'])
    expect(report.bytes).toBe(glb('Delta', ACCEPTED_CONVERTER_VERSION).length + glb('Extra', ACCEPTED_CONVERTER_VERSION).length)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['fsltl_delta.glb', 'fsltl_extra.glb', 'manifest.json'])
    expect(JSON.parse(readFileSync(join(dir, 'out', 'manifest.json'), 'utf8'))).toEqual([
      {
        modelName: 'Delta',
        aircraftType: 'B738',
        airlineCode: 'DAL',
        atcId: null,
        file: 'fsltl_delta.glb',
        converterVersion: ACCEPTED_CONVERTER_VERSION,
      },
      {
        modelName: 'Extra',
        aircraftType: 'E170',
        airlineCode: 'SKW',
        atcId: null,
        file: 'fsltl_extra.glb',
        converterVersion: ACCEPTED_CONVERTER_VERSION,
      },
    ])
  })

  it("writes each model's lights as the package has them, in the order of their numbers", () => {
    const systems = 'LightDef.10=Type:3\r\n lightdef.2 = Type:2#Node: ; Beam L\r\n;lightdef.1 = Type:9\r\nlightdef.3=\r\n'
    aircraft('fsltl_delta', { 'systems.cfg': systems, 'flight_model.cfg': 'reference_datum_position = 83.5, 0, 0 ; 1/4 chord' })
    aircraft('FSLTL_Extra', { 'systems.cfg': Buffer.from('lightdef.0=Node:f\xe9u', 'latin1') })
    expect(exportedLights()).toEqual({
      lights: [
        { lights: ['Type:2#Node:', 'Type:3'], datum: '83.5, 0, 0' },
        { lights: ['Node:féu'], datum: null },
      ],
      withoutLights: [],
      lightsError: null,
    })
  })

  it('leaves out what the host would not send', () => {
    const many = Array.from({ length: 130 }, (_, n) => `lightdef.${n}=Type:${n}`).join('\n')
    const refused = ['C:/a', String.raw`\\srv\a`, 'x'.repeat(513)].map((text, n) => `lightdef.${n}=${text}`)
    aircraft('FSLTL_Delta', { 'systems.cfg': many })
    aircraft('FSLTL_Extra', { 'systems.cfg': refused.join('\n'), 'flight_model.cfg': 'reference_datum_position=/a' })
    const [delta, extra] = exportedLights().lights
    expect(delta.lights).toHaveLength(128)
    expect(extra).toEqual({ lights: [], datum: null })
  })

  it('names the models whose package files cannot be read or lie outside it', () => {
    aircraft('FSLTL_Delta', { 'systems.cfg': ' '.repeat(1024 * 1024 + 1) })
    const outside = join(dir, 'outside')
    mkdirSync(outside)
    writeFileSync(join(outside, 'systems.cfg'), 'lightdef.0=Type:1')
    symlinkSync(outside, join(airplanes(), 'FSLTL_Extra'), 'junction')
    expect(exportedLights()).toEqual({
      lights: [undefined, undefined],
      withoutLights: ['Delta', 'Extra'],
      lightsError: 'systems.cfg is too long',
    })
  })

  it('says the first error once, beside the models without lights', () => {
    aircraft('FSLTL_Delta', { 'systems.cfg': ' '.repeat(1024 * 1024 + 1) })
    mkdirSync(join(airplanes(), 'FSLTL_Extra', 'systems.cfg'), { recursive: true })
    const { withoutLights, lightsError } = exportedLights()
    expect(withoutLightsLine({ withoutLights, lightsError })).toBe(
      'models whose lights could not be read (2): Delta, Extra; first error: systems.cfg is too long',
    )
    expect(withoutLightsLine({ withoutLights: ['Extra'], lightsError: null })).toBe('models whose lights could not be read (1): Extra')
    expect(withoutLightsLine({ withoutLights: [], lightsError: null })).toBeNull()
  })

  it.each(['Nothing', 'Old'])('refuses --also %s, which has no converted model, before copying', (name) => {
    expect(() => run([name])).toThrow(name)
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('refuses an output folder that is not empty', () => {
    const out = join(dir, 'out')
    mkdirSync(out)
    writeFileSync(join(out, 'keep.txt'), 'keep')
    expect(() => run([], out)).toThrow('not empty')
    expect(readdirSync(out)).toEqual(['keep.txt'])
  })

  it('accepts the converter version the page accepts', () => {
    const service = readFileSync(resolve('src/renderer/services/MSFSModelConversionService.ts'), 'utf8')
    expect(Number(/^const CONVERTER_VERSION = (\d+)$/m.exec(service)?.[1])).toBe(ACCEPTED_CONVERTER_VERSION)
  })
})
