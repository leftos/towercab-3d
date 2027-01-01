import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ACCEPTED_CONVERTER_VERSION, exportModels } from '../scripts/dev/film/exportModels'

let dir = ''

/** A GLB holding only its JSON chunk, naming its model as the converter does. */
function glb(liveryTitle: string, converterVersion: number): Buffer {
  const extras = { towercab3d: { liveryTitle, converterVersion, source: 'fsltl' } }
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

const run = (also: string[], out = join(dir, 'out')) =>
  exportModels({ replays: [join(dir, 'replay.json')], also, out, dataDir: join(dir, 'data') })

describe('exportModels', () => {
  it('copies the current models of the pairs and the named extras, with their manifest', () => {
    const report = run(['Extra'])
    expect(report.found).toEqual(['DAL B738'])
    expect(report.missing).toEqual(['ASA B738'])
    expect(report.files).toBe(2)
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
