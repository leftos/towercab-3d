import { createElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hooks = vi.hoisted(() => ({
  slots: [] as unknown[],
  next: 0,
  effects: [] as { slot: number; effect: () => unknown; deps?: unknown[] }[],
  deps: new Map<number, unknown[] | undefined>(),
  cleanups: new Map<number, () => void>(),
}))
/** State kept between renders of the window, its effects run and cleaned up as their deps change */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => {
    const slot = hooks.next++
    if (!(slot in hooks.slots)) hooks.slots[slot] = initial
    const set = (value: unknown) => {
      hooks.slots[slot] = typeof value === 'function' ? value(hooks.slots[slot]) : value
    }
    return [hooks.slots[slot], set]
  },
  useCallback: (callback: unknown) => callback,
  useMemo: (compute: () => unknown) => compute(),
  useEffect: (effect: () => unknown, deps?: unknown[]) => hooks.effects.push({ slot: hooks.next++, effect, deps }),
}))

const fakes = vi.hoisted(() => ({
  clearCache: vi.fn(),
  getModelInfo: vi.fn(),
  waitForConversion: vi.fn(),
  isConverting: vi.fn(),
}))
vi.mock('@/services/AircraftModelService', () => ({ aircraftModelService: fakes }))
vi.mock('@/services/MSFSModelConversionService', () => ({ MSFSModelConversionService: fakes }))
vi.mock('@/services/UserVMRService', () => ({ userVMRService: { getAlternatives: () => [] } }))
const fakeStore = vi.hoisted(() => (state: object) => (selector: (snapshot: object) => unknown) => selector(state))
vi.mock('@/stores/aircraftTimelineStore', () => ({ useAircraftTimelineStore: fakeStore({ timelines: new Map() }) }))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore({ currentAirport: null }) }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: fakeStore({ memory: { aircraftDataRadiusNM: 50 } }),
}))
vi.mock('@/components/UI/ModelPreviewModal', () => ({ ModelPreviewModal: () => null }))

import ModelMatchingModal, { FindModelButton } from '@/components/UI/ModelMatchingModal'

type Props = {
  children?: ReactNode
  className?: string
  placeholder?: string
  disabled?: boolean
  isLoading?: boolean
  onClick?: () => unknown
  onChange?: (event: object) => void
}

const SOURCE = { modelName: 'FSLTL_B738', source: 'fsltl' }
const PENDING = { matchType: 'pending', modelUrl: '', pendingMsfsModel: SOURCE }
const EXACT = { matchType: 'exact', modelUrl: './converted.glb' }

function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const element = node as ReactElement<Props>
  return [element, ...elements(element.props.children)]
}

function renderOnce(): ReactElement<Props>[] {
  hooks.next = 0
  hooks.effects = []
  const tree = elements(ModelMatchingModal({ onClose: vi.fn() }))
  for (const { slot, effect, deps } of hooks.effects) {
    const before = hooks.deps.get(slot)
    if (before && deps?.every((dep, i) => Object.is(dep, before[i]))) continue
    hooks.cleanups.get(slot)?.()
    hooks.cleanups.delete(slot)
    hooks.deps.set(slot, deps)
    const cleanup = effect()
    if (typeof cleanup === 'function') hooks.cleanups.set(slot, cleanup as () => void)
  }
  return tree
}

/** The window, rendered again for what its effects changed */
function render(): ReactElement<Props>[] {
  renderOnce()
  return renderOnce()
}

const typeField = () => render().find((e) => e.props.placeholder?.startsWith('Type'))
const enterType = (value: string) => typeField()?.props.onChange?.({ target: { value } })
const findModel = () =>
  render()
    .find((e) => e.type === FindModelButton)
    ?.props.onClick?.()
/** The match shown for the test result: its class, and its label */
function match(): { style?: string; label?: ReactNode } {
  const badge = render().find((e) => e.props.className?.startsWith('match-badge'))
  return { style: badge?.props.className?.split(' ')[1], label: badge?.props.children }
}
const finishConversion = () => window.dispatchEvent(new Event('model-conversion-complete'))

beforeEach(() => {
  hooks.slots = []
  hooks.deps.clear()
  hooks.cleanups.clear()
  vi.resetAllMocks()
  vi.stubGlobal('window', new EventTarget())
  fakes.getModelInfo.mockReturnValue(PENDING)
  fakes.waitForConversion.mockResolvedValue({ success: false })
  fakes.isConverting.mockReturnValue(true)
  enterType('b738')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the match of a looked-up model', () => {
  it('is the model at once, without a wait, when it is ready', async () => {
    fakes.getModelInfo.mockReturnValue(EXACT)
    await findModel()
    expect(match().style).toBe('exact')
    expect(fakes.waitForConversion).not.toHaveBeenCalled()
  })

  it('is the converted model when the wait brings it, and keeps the fields off meanwhile', async () => {
    let end = (_result: object) => {}
    fakes.waitForConversion.mockReturnValue(new Promise((resolve) => (end = resolve)))
    const found = findModel()
    expect(match().style).toBe('pending')
    expect(typeField()?.props.disabled).toBe(true)

    fakes.getModelInfo.mockReturnValue(EXACT)
    end({ success: true, glbPath: EXACT.modelUrl })
    await found

    expect(match().style).toBe('exact')
    expect(typeField()?.props.disabled).toBe(false)
  })

  it.each([
    ['gives up', () => Promise.resolve({ success: false })],
    ['fails', () => Promise.reject(new Error('gone'))],
  ])('is without a model when the wait %s and nothing converts any more', async (_case, wait) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    fakes.waitForConversion.mockImplementation(wait)
    fakes.isConverting.mockReturnValue(false)
    await findModel()
    expect(match().style).toBe('fallback')
    expect(fakes.isConverting).toHaveBeenCalledWith(SOURCE.modelName, SOURCE.source)
  })

  it('stays pending, in words of its own, while the conversion outlasts the wait', async () => {
    let end = (_result: object) => {}
    fakes.waitForConversion.mockReturnValue(new Promise((resolve) => (end = resolve)))
    const found = findModel()
    const waiting = match()
    end({ success: false })
    await found

    expect(match().style).toBe('pending')
    expect(match().label).not.toBe(waiting.label)
    finishConversion()
    expect(match().style).toBe('pending')
  })

  it.each([
    ['the model', () => fakes.getModelInfo.mockReturnValue(EXACT), 'exact'],
    ['no model', () => fakes.isConverting.mockReturnValue(false), 'fallback'],
  ])('ends on %s when the conversion finishes after the wait', async (_case, finish, style) => {
    await findModel()
    expect(match().style).toBe('pending')

    finish()
    finishConversion()

    expect(match().style).toBe(style)
  })

  it('misses no conversion that finished just before the window followed it', async () => {
    await findModel()
    fakes.getModelInfo.mockReturnValue(EXACT)
    expect(match().style).toBe('exact')
  })

  it('is of the type looked up, whatever is typed since', async () => {
    await findModel()
    render()
    enterType('a320')
    fakes.getModelInfo.mockClear()

    finishConversion()

    expect(new Set(fakes.getModelInfo.mock.calls.map(([type]) => type))).toEqual(new Set(['B738']))
  })
})

describe('the button that finds a model', () => {
  const button = (hasType: boolean, isLoading: boolean) =>
    renderToStaticMarkup(createElement(FindModelButton, { hasType, isLoading, onClick: vi.fn() }))

  it('is disabled with a reason while no type is typed', () => {
    expect(button(false, false)).toMatch(/ disabled=""/)
    expect(button(false, false)).toMatch(/ title="[^"]+"/)
  })

  it('gives no such reason once a type is typed', () => {
    expect(button(true, false)).not.toMatch(/ (disabled|title)=/)
    expect(button(true, true)).toMatch(/ disabled=""/)
    expect(button(true, true)).not.toMatch(/ title=/)
  })
})
