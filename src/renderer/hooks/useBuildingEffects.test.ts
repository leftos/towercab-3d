/**
 * Drives `useBuildingEffects` without a DOM: react's hooks are replaced by a minimal renderer
 * that keeps effect deps by call order and runs the queued effects after each render.
 */
import type * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BuildingEffects } from '@/types'

const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  return {
    begin() {
      index = 0
      effects = []
    },
    runEffects() {
      const queued = effects.splice(0)
      for (const run of queued) run()
    },
    reset() {
      slots.length = 0
      index = 0
      effects = []
    },
    unmount() {
      for (const target of slots) {
        target.cleanup?.()
        target.cleanup = undefined
      }
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(() => {
        target.cleanup?.()
        target.cleanup = fn() ?? undefined
      })
    },
  }
})

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

import { useBuildingEffects } from '@/hooks/useBuildingEffects'

function fakeTileset(options: { destroyed?: boolean; shader?: boolean } = {}) {
  const setUniform = vi.fn()
  const tileset = {
    isDestroyed: () => options.destroyed ?? false,
    customShader: options.shader === false ? null : { setUniform },
  } as unknown as Cesium.Cesium3DTileset
  return { tileset, setUniform }
}

function render(tileset: Cesium.Cesium3DTileset | null, effects: BuildingEffects): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useBuildingEffects(tileset, effects)
  hookState.runEffects()
}

beforeEach(() => {
  hookState.unmount()
  hookState.reset()
})

afterEach(() => {
  hookState.unmount()
})

describe('useBuildingEffects', () => {
  it('sets the fade on a tileset that arrives later', () => {
    const { tileset, setUniform } = fakeTileset()

    render(null, 'reduced')
    expect(setUniform).not.toHaveBeenCalled()

    render(tileset, 'reduced')

    expect(setUniform).toHaveBeenCalledTimes(1)
    expect(setUniform).toHaveBeenCalledWith('u_fade', 1)
  })

  it('changes the fade live both ways', () => {
    const { tileset, setUniform } = fakeTileset()

    render(tileset, 'full')
    expect(setUniform).toHaveBeenLastCalledWith('u_fade', 0)

    render(tileset, 'reduced')
    expect(setUniform).toHaveBeenLastCalledWith('u_fade', 1)

    render(tileset, 'full')
    expect(setUniform).toHaveBeenLastCalledWith('u_fade', 0)
    expect(setUniform).toHaveBeenCalledTimes(3)
  })

  it('does nothing for a missing, destroyed or shaderless tileset', () => {
    const destroyed = fakeTileset({ destroyed: true })
    const shaderless = fakeTileset({ shader: false })

    render(null, 'reduced')
    render(destroyed.tileset, 'reduced')
    render(shaderless.tileset, 'reduced')

    expect(destroyed.setUniform).not.toHaveBeenCalled()
    expect(shaderless.setUniform).not.toHaveBeenCalled()
  })
})
