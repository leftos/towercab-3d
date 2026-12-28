import { describe, expect, it } from 'vitest'
import { deviceInsetValue, deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type { DeviceSetting, DeviceStore, SharedSetting } from '@/components/UI/settings/registry/types'

const INFO = { id: 'test.setting', label: 'Test', fileKeys: 'machine' } as const
const TOGGLE = { kind: 'toggle' } as const
const SLIDER = { kind: 'slider', min: 0, max: 1, step: 1 } as const

function setAnyNumber(store: DeviceStore, value: number): void {
  store.updateMemorySettings({ diskCacheSizeGB: value })
}

describe('deviceSetting', () => {
  it('takes a setter passed by name', () => {
    const def = deviceSetting({
      ...INFO,
      get: (settings) => settings.memory.diskCacheSizeGB,
      set: setAnyNumber,
      control: SLIDER,
    })
    expect(def.set).toBe(setAnyNumber)
  })
})

// The type check is the test: an entry it no longer refuses leaves an unused `@ts-expect-error`, which it reports
describe('the compiler refuses', () => {
  it('a control that does not fit the value', () => {
    const def = deviceSetting({
      ...INFO,
      get: (settings) => settings.graphics.enableHdr,
      set: () => {},
      // @ts-expect-error a slider cannot set a switch
      control: SLIDER,
    })
    expect(def).toBeDefined()
  })

  it('a control that does not fit the inset half of a pair', () => {
    const inset = deviceInsetValue({
      get: (settings) => settings.graphics.insetGraphics.buildings,
      set: () => {},
      // @ts-expect-error a slider cannot set a switch
      control: SLIDER,
    })
    expect(inset).toBeDefined()
  })

  it('an inset half that skips the check', () => {
    const def = deviceSetting({
      ...INFO,
      get: (settings) => settings.cesium.buildings3D === 'all',
      set: () => {},
      control: TOGGLE,
      // @ts-expect-error only deviceInsetValue makes the inset half
      pair: { get: () => true, set: () => {}, control: SLIDER },
    })
    expect(def).toBeDefined()
  })

  it('an option that is no value of the setting, whatever its setter takes', () => {
    const def = deviceSetting({
      ...INFO,
      get: (settings) => settings.graphics.msaaSamples,
      set: setAnyNumber,
      // @ts-expect-error 3 is no MSAA sample count
      control: { kind: 'select', options: [{ value: 3, label: '3x' }] },
    })
    expect(def).toBeDefined()
  })

  it('a setter that takes less than the value', () => {
    const def = deviceSetting({
      ...INFO,
      get: (settings) => settings.graphics.msaaSamples,
      // @ts-expect-error MSAA can also be 1 or 8
      set: (_store, _samples: 2 | 4) => {},
      control: { kind: 'select', options: [{ value: 2, label: '2x' }] },
    })
    expect(def).toBeDefined()
  })

  it('a device setting for a value only the shared store is read for', () => {
    const def = deviceSetting({
      ...INFO,
      // @ts-expect-error the shared display settings hold it
      get: (settings) => settings.aircraft.showGroundTraffic,
      set: () => {},
      control: TOGGLE,
    })
    expect(def.scope).toBe('device')
  })

  it('a pair of shared values', () => {
    const def = sharedSetting({
      ...INFO,
      get: (settings) => settings.display.showGroundTraffic,
      set: () => {},
      control: TOGGLE,
      // @ts-expect-error a shared setting has no inset half
      pair: deviceInsetValue({
        get: (settings) => settings.graphics.insetGraphics.buildings,
        set: () => {},
        control: TOGGLE,
      }),
    })
    expect(def).toBeDefined()
  })

  it('a device setting whose setter comes before a lambda getter', () => {
    // @ts-expect-error a setter read before `get` leaves the value's type as `any`
    const def: DeviceSetting = deviceSetting({
      ...INFO,
      set: (store, enableHdr) => store.updateGraphicsSettings({ enableHdr }),
      get: (settings) => settings.graphics.enableHdr,
      control: TOGGLE,
    })
    expect(def.scope).toBe('device')
  })

  it('an inset half whose setter comes before a lambda getter', () => {
    const def = deviceSetting({
      ...INFO,
      get: (settings) => settings.cesium.buildings3D === 'all',
      set: () => {},
      control: TOGGLE,
      // @ts-expect-error a setter read before `get` leaves the value's type as `any`
      pair: deviceInsetValue({
        set: (store, buildings) =>
          store.updateGraphicsSettings({ insetGraphics: { ...store.graphics.insetGraphics, buildings } }),
        get: (settings) => settings.graphics.insetGraphics.buildings,
        control: TOGGLE,
      }),
    })
    expect(def).toBeDefined()
  })

  it('a shared setting whose setter comes before a lambda getter', () => {
    // @ts-expect-error a setter read before `get` leaves the value's type as `any`
    const def: SharedSetting = sharedSetting({
      ...INFO,
      set: (store, showGroundTraffic) => store.updateDisplay({ showGroundTraffic }),
      get: (settings) => settings.display.showGroundTraffic,
      control: TOGGLE,
    })
    expect(def.scope).toBe('shared')
  })
})
