import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CAB_SHADOW_DARKNESS_UNIFORM, CAB_SHADOW_MARKER, wrapShadowReceiveShader } from '@/utils/cabShadow'

const SUN_LINE = 'vec3 directColor = lightColorHdr * directLighting;'
const BODY = `vec3 light() { ${SUN_LINE} return directColor; }`
const DARKNESS_LINE = 'shadowParameters.darkness = shadowMap_normalOffsetScaleDistanceMaxDistanceAndDarkness.w;'
const WRAPPER = `void main() 
{ 
    czm_shadow_receive_main(); 
    ${DARKNESS_LINE} 
    if (depth > maxDepth) 
    { 
        return; 
    } 
    if (depth < 0.0) 
    { 
        return; 
    } 
    out_FragColor.rgb *= visibility; 
} 
`

/** CesiumJS's shader maker, giving these sources for every shader. */
function makerOf(sources: string[]) {
  return { createShadowReceiveFragmentShader: vi.fn((..._args: unknown[]) => ({ sources: [...sources] })) }
}

/** What the wrapped maker gives for a shader with this text. */
function receive(maker: ReturnType<typeof makerOf>, text: string): string[] {
  return maker.createShadowReceiveFragmentShader({ sources: [text] }, {}, true, false, false).sources
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('wrapShadowReceiveShader', () => {
  it('hands on every argument, and returns an unmarked shader as CesiumJS made it', () => {
    const maker = makerOf([BODY, WRAPPER])
    const original = maker.createShadowReceiveFragmentShader
    wrapShadowReceiveShader(maker)
    expect(receive(maker, 'void main() {}')).toEqual([BODY, WRAPPER])
    expect(original).toHaveBeenCalledWith({ sources: ['void main() {}'] }, {}, true, false, false)
    expect(console.error).not.toHaveBeenCalled()
  })

  it('takes the visibility from the sun alone in a marked shader, at each of its early returns', () => {
    const maker = makerOf(['// first', BODY, WRAPPER])
    wrapShadowReceiveShader(maker)
    const [first, body, wrapper] = receive(maker, CAB_SHADOW_MARKER)
    expect(first).toBe('float cab_sun = 1.0;\n// first')
    expect(body).toBe(BODY.replace(SUN_LINE, 'lightColorHdr *= cab_sun; vec3 directColor = lightColorHdr * directLighting;'))
    expect(wrapper.match(/return 1\.0; /g)).toHaveLength(2)
    expect(wrapper).not.toMatch(/return; |out_FragColor/)
    expect(wrapper).toMatch(/^float cab_visibility\(\)/)
    expect(wrapper).toContain('return visibility;')
    expect(wrapper).toContain(`shadowParameters.darkness = ${CAB_SHADOW_DARKNESS_UNIFORM};`)
    expect(wrapper).not.toContain(DARKNESS_LINE)
    expect(wrapper).toMatch(/void main\(\) \{ cab_sun = cab_visibility\(\); czm_shadow_receive_main\(\); \}\n$/)
    expect(console.error).not.toHaveBeenCalled()
  })

  it('replaces an early return that a line break follows as well as one followed by a space', () => {
    const maker = makerOf([BODY, WRAPPER.replace(/return; \n {4}\} \n {4}out_/, 'return;\n    } \n    out_')])
    wrapShadowReceiveShader(maker)
    const [, wrapper] = receive(maker, CAB_SHADOW_MARKER)
    expect(wrapper.match(/return 1\.0;/g)).toHaveLength(2)
    expect(wrapper).not.toMatch(/\breturn\s*;/)
    expect(console.error).not.toHaveBeenCalled()
  })

  it.each([
    SUN_LINE,
    'czm_shadow_receive_main();',
    'void main()',
    'return; ',
    'out_FragColor.rgb *= visibility;',
    DARKNESS_LINE,
  ])('leaves a marked shader without "%s" as CesiumJS made it, and logs that once', (text) => {
    const sources = [BODY, WRAPPER].map((source) => source.replaceAll(text, ''))
    const maker = makerOf(sources)
    wrapShadowReceiveShader(maker)
    expect(receive(maker, CAB_SHADOW_MARKER)).toEqual(sources)
    expect(receive(maker, CAB_SHADOW_MARKER)).toEqual(sources)
    expect(console.error).toHaveBeenCalledTimes(1)
    const [message] = vi.mocked(console.error).mock.calls[0]
    expect(message).toContain('createShadowReceiveFragmentShader')
    expect(message).toContain((Cesium as unknown as { VERSION: string }).VERSION)
  })

  it('leaves a marked shader with the sun’s line twice as CesiumJS made it', () => {
    const maker = makerOf([BODY, BODY, WRAPPER])
    wrapShadowReceiveShader(maker)
    expect(receive(maker, CAB_SHADOW_MARKER)).toEqual([BODY, BODY, WRAPPER])
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('logs a CesiumJS without the function', () => {
    wrapShadowReceiveShader(undefined)
    expect(console.error).toHaveBeenCalledTimes(1)
  })
})

describe('importing cabShadow', () => {
  it('wraps CesiumJS’s own function, and a second import does not wrap it again', async () => {
    const { ShadowMapShader } = Cesium as unknown as { ShadowMapShader: ReturnType<typeof makerOf> }
    const wrapped = ShadowMapShader.createShadowReceiveFragmentShader
    vi.resetModules()
    await import('@/utils/cabShadow')
    expect(ShadowMapShader.createShadowReceiveFragmentShader).toBe(wrapped)
    const maker = { createShadowReceiveFragmentShader: wrapped }
    wrapShadowReceiveShader(maker)
    expect(maker.createShadowReceiveFragmentShader).toBe(wrapped)
  })
})
