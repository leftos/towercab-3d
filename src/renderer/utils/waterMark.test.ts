import * as Cesium from 'cesium'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { drawsSeeThroughApart, markWater, waterMark } from '@/utils/waterMark'

/** The shader of the installed CesiumJS that lays translucent things over what is opaque */
const { _shadersCompositeOITFS: COMPOSITE_FS, VERSION } = Cesium as unknown as {
  _shadersCompositeOITFS: string
  VERSION: string
}
const engine = Cesium as unknown as { ShaderProgram: { fromCache(options: object): object } }

interface FakeProgram {
  vertexShaderSource: object
  fragmentShaderSource: { sources: string[]; defines: string[] }
  _attributeLocations: object
  destroy(): void
}

/** A scene whose composite of translucent things has this shader text */
function sceneWith(source: string) {
  const first = {
    vertexShaderSource: { name: 'vertex' },
    fragmentShaderSource: { sources: [source], defines: ['MRT'] },
    _attributeLocations: { position: 0 },
    destroy: vi.fn(),
  }
  const command: { shaderProgram: FakeProgram } = { shaderProgram: first }
  const scene = { context: { name: 'context' }, _view: { oit: { _compositeCommand: command } } }
  return { first, command, scene: scene as unknown as Cesium.Scene }
}

function fakeCache() {
  return vi.spyOn(engine.ShaderProgram, 'fromCache').mockImplementation((options) => ({ ...options, destroy: vi.fn() }))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('drawsSeeThroughApart', () => {
  it.each([
    ['supports it', { isSupported: () => true }, true],
    ['lacks it', { isSupported: () => false }, false],
    ['has it off', undefined, false],
  ])('tells whether the graphics %s', (_case, oit, expected) => {
    expect(drawsSeeThroughApart({ context: {}, _view: { oit } } as unknown as Cesium.Scene)).toBe(expected)
  })
})

describe('markWater', () => {
  it('is off until it is wanted, and for one scene alone', () => {
    const [marked, other] = [{} as Cesium.Scene, {} as Cesium.Scene]
    expect(waterMark(marked)).toBe(0)
    markWater(marked, true)
    expect([waterMark(marked), waterMark(other)]).toEqual([1, 0])
    markWater(marked, false)
    expect(waterMark(marked)).toBe(0)
  })

  it("lets the alpha through CesiumJS's composite, once", () => {
    const fromCache = fakeCache()
    const { first, command, scene } = sceneWith(COMPOSITE_FS)
    markWater(scene, true)
    markWater(scene, true)
    expect(fromCache).toHaveBeenCalledTimes(1)
    expect(first.destroy).toHaveBeenCalledTimes(1)
    const { sources, defines } = command.shaderProgram.fragmentShaderSource
    expect(defines).toEqual(['MRT'])
    expect(sources[0]).toContain('out_FragColor.a=opaque.a*transparent.a;')
    expect(sources[0]).not.toMatch(/out_FragColor\.a\s*=\s*1\.0/)
  })

  it('takes what the see-through things let through from the shader that lays them over', () => {
    fakeCache()
    const { command, scene } = sceneWith(COMPOSITE_FS)
    markWater(scene, true)
    const [text] = command.shaderProgram.fragmentShaderSource.sources
    // The share of the opaque picture that is left is the alpha CesiumJS mixes by.
    expect(text).toMatch(/\(1\.0 - transparent\.a\) \* transparent \+ transparent\.a \* opaque;/)
    expect(text.indexOf('vec4 transparent =')).toBeLessThan(text.indexOf('opaque.a*transparent.a'))
  })

  it("leaves CesiumJS's composite alone while the mark is not wanted", () => {
    const fromCache = fakeCache()
    const { first, command, scene } = sceneWith(COMPOSITE_FS)
    markWater(scene, false)
    expect(fromCache).not.toHaveBeenCalled()
    expect(command.shaderProgram).toBe(first)
  })

  it.each([
    ['does not reset the alpha', 'void main() {}'],
    ['names the see-through part otherwise', 'void main() { vec4 opaque; out_FragColor.a = 1.0; }'],
  ])('logs one error with the version and changes nothing where the text %s', (_case, text) => {
    const fromCache = fakeCache()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { first, command, scene } = sceneWith(text)
    markWater(scene, true)
    markWater(scene, true)
    expect(fromCache).not.toHaveBeenCalled()
    expect(command.shaderProgram).toBe(first)
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0][0]).toContain(VERSION)
  })
})
