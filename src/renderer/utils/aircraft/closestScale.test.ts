import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'
import { closestMatchScale } from '@/utils/aircraft/closestScale'

vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => [] }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

// The services read the page origin and dispatch window events; node has neither.
vi.stubGlobal('window', { location: { origin: 'http://localhost:8765' }, dispatchEvent: () => true })

const A332 = { wingspan: 60.3, length: 58.8 }
const A21N = { wingspan: 35.8, length: 44.5 }

describe('closestMatchScale', () => {
  it('reaches the target length along x, its wingspan along y, and takes the average for height', () => {
    const scale = closestMatchScale(A332, A21N)

    expect(scale.x * A21N.length).toBeCloseTo(A332.length, 12)
    expect(scale.y * A21N.wingspan).toBeCloseTo(A332.wingspan, 12)
    expect(scale.z).toBeCloseTo((scale.x + scale.y) / 2, 12)
  })

  it('leaves a model of the same dimensions as it is', () => {
    expect(closestMatchScale(A332, A332)).toEqual({ x: 1, y: 1, z: 1 })
  })
})

describe('the closest search of the MSFS service', () => {
  let msfs: typeof import('@/services/MSFSModelConversionService')['MSFSModelConversionService']

  beforeAll(async () => {
    ;({ MSFSModelConversionService: msfs } = await import('@/services/MSFSModelConversionService'))
    const { aircraftDimensionsService } = await import('@/services/AircraftDimensionsService')
    const { dimensions } = aircraftDimensionsService as unknown as { dimensions: Map<string, typeof A332> }
    dimensions.set('A332', A332)
    dimensions.set('A21N', A21N)
    const model: SourceModelInfo = {
      source: 'fsltl',
      modelName: 'FSLTL_A21N_UAL',
      folderName: '',
      aircraftFolderPath: '',
      gltfPath: '',
      textureDirs: [],
      aircraftType: 'A21N',
      airlineCode: 'UAL',
      atcId: null,
    }
    const internals = msfs as unknown as {
      setSourceModels: (source: 'fsltl', models: Map<string, SourceModelInfo>) => void
    }
    internals.setSourceModels('fsltl', new Map([[model.modelName, model]]))
  })

  function scaleOf(step: 'closestAny' | 'closestAirline', airlineCode: string | null) {
    const candidate = [...msfs.matchCandidates('A332', airlineCode, null, [])].find((c) => c.step === step)
    return candidate && 'scale' in candidate ? candidate.scale : undefined
  }

  it.each([
    ['of any airline', () => scaleOf('closestAny', null)],
    ['of the airline', () => scaleOf('closestAirline', 'UAL')],
  ])('scales a match %s by length along x and by wingspan along y', (_case, search) => {
    const scale = search()

    expect(scale?.x).toBeCloseTo(A332.length / A21N.length, 12)
    expect(scale?.y).toBeCloseTo(A332.wingspan / A21N.wingspan, 12)
  })
})
