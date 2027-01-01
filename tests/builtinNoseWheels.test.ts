// @vitest-environment node
/** The table of the built-in models' nose wheels, held to the model files themselves. */
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUILTIN_NOSE_WHEELS } from '@/constants/builtinNoseWheels'
import { documentOf } from '@/utils/gltf/glbBuilder.test-support'
import { gltf1BodyParts } from '@/utils/gltf/gltf1Parts'
import type { ModelPart } from '@/utils/gltf/modelParts'
import { boundsOfParts, noseWheelAt, TIP_TO_WHEEL_SHARE } from '@/utils/gltf/noseWheel'
import { readNoseWheel } from '@/utils/gltf/noseWheelReader'
import { builtinNoseWheelsSource } from '../scripts/dev/builtin-nose-wheels'

const PUBLIC = resolve(import.meta.dirname, '../src/renderer/public')
const WITHOUT_ROW = ['ask21.glb', 'citation.glb', 'heli.glb', 'pa28.glb']
const NO_AIRCRAFT = ['tug-towbar.glb', 'tug-towbarless.glb']

function partsOf(file: string): { parts: ModelPart[]; document: ReturnType<typeof documentOf> } {
  const document = documentOf(new Uint8Array(readFileSync(join(PUBLIC, file))).buffer)
  if (document.version !== 1) throw new Error(`${file} is no glTF 1.0 file`)
  return { parts: gltf1BodyParts(document.json), document }
}

describe('the built-in models', () => {
  const rows = Object.keys(BUILTIN_NOSE_WHEELS)

  it('all have a row but the four without a figure', () => {
    const files = readdirSync(PUBLIC).filter((file) => file.endsWith('.glb') && !NO_AIRCRAFT.includes(file))
    expect(files.filter((file) => !rows.includes(file)).sort()).toEqual(WITHOUT_ROW)
    expect(rows.filter((file) => !files.includes(file))).toEqual([])
  })

  it.each(rows)('%s has its wheel between its middle and its tip, on the centreline', (file) => {
    const { parts, document } = partsOf(file)
    const nose = noseWheelAt(readNoseWheel(`./${file}?v=1`, document) ?? expect.fail('nothing read'), 0)
    const bounds = boundsOfParts(parts)
    expect(nose.rule).toBe('table')
    expect(nose.tip).toBeCloseTo(bounds.min[2], 2)
    expect(nose.wheel.along).toBeGreaterThan(nose.tip)
    expect(nose.wheel.along).toBeLessThan((bounds.min[2] + bounds.max[2]) / 2)
    // The fuselage is the longest part, or the longest two where it is cut into a left and a right half
    const lengthOf = (part: ModelPart): number => part.max[2] - part.min[2]
    const longest = Math.max(...parts.map(lengthOf))
    const fuselage = boundsOfParts(parts.filter((part) => lengthOf(part) > 0.99 * longest))
    expect(Math.abs(nose.wheel.across - (fuselage.min[0] + fuselage.max[0]) / 2)).toBeLessThan(0.3)
  })

  it.each(WITHOUT_ROW)('%s goes by the share of its length', (file) => {
    const data = readNoseWheel(`./${file}`, partsOf(file).document)
    expect(data?.z.negative.rule).toBe(3)
  })

  it('give the same table when the script runs again', () => {
    const source = builtinNoseWheelsSource({
      bodyBounds: (json) => boundsOfParts(gltf1BodyParts(json as Parameters<typeof gltf1BodyParts>[0])),
      tipToWheelShare: TIP_TO_WHEEL_SHARE,
    })
    expect(source).toBe(readFileSync(join(import.meta.dirname, '../src/renderer/constants/builtinNoseWheels.ts'), 'utf8'))
  })
})
