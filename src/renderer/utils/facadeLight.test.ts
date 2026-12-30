import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { CARAVAN_DAY_FILL, createFacadeShader } from '@/utils/facadeShader'

describe('the light of the facade shader', () => {
  it('starts in the full light of day, on a scene with no night', () => {
    const { uniforms } = createFacadeShader()

    expect(uniforms.u_dayShare).toEqual({ type: Cesium.UniformType.FLOAT, value: 1 })
    expect(uniforms.u_nightOn).toEqual({ type: Cesium.UniformType.FLOAT, value: 0 })
  })

  it('gives each shader light uniforms of its own', () => {
    expect(createFacadeShader().uniforms.u_dayShare).not.toBe(createFacadeShader().uniforms.u_dayShare)
  })

  it('takes the night from u_nightOn alone, and scales the day terms of the emissive light by u_dayShare', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text.match(/facadeNight\(fsInput/g)).toHaveLength(1)
    expect(text).toContain('look.refl = mix(u_dayShare * near.sky, ')
    expect(text).toContain('* d.col * (1.0 - c.night) * u_dayShare;')
    expect(text).toContain('d.emi += (1.0 - c.night) * u_dayShare * under * (1.0 - post) * seenThrough;')
  })

  it('lights the caravan siding by day with its own drawn colour, and no other look', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const caravan = text.slice(text.indexOf('void facadeCaravan('), text.indexOf('void facadeGarage('))
    const fill = `d.emi += ${CARAVAN_DAY_FILL} * d.col * (1.0 - c.night) * u_dayShare;`
    expect(caravan).toContain(fill)
    expect(text.split(fill)).toHaveLength(2)
  })

  it('takes the low sun’s tint out of the reflected sky while the scene has no night', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain('float lowSun = u_nightOn * (1.0 - smoothstep(0.0, 0.14, dot(sunWC, upWC)))')
  })
})
