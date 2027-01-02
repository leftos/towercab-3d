import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  ...(await import('@/hooks/hookRenderer.testing')).reactFake,
}))
vi.mock('@/utils/copyText', () => ({ copyText: vi.fn() }))

import { PerformanceMonitor } from '@/components/UI/PerformanceHUD'
import { hookState } from '@/hooks/hookRenderer.testing'
import { copyText } from '@/utils/copyText'
import { performanceMonitor } from '@/utils/performanceMonitor'

interface ElementProps {
  children?: ReactNode
  className?: string
  'aria-expanded'?: boolean
  onClick?: () => void
  onMouseDown?: (event: { preventDefault: () => void }) => void
}

/** Every HTML element of a tree in order, with the function components in it called */
function elementsOf(root: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(root)) return root.flatMap(elementsOf)
  if (!isValidElement(root)) return []
  const element = root as ReactElement<ElementProps>
  if (typeof element.type === 'function') {
    return elementsOf((element.type as (props: ElementProps) => ReactNode)(element.props))
  }
  return [element, ...elementsOf(element.props.children)]
}

/** The monitor as it is drawn now */
function shown() {
  hookState.begin()
  const elements = elementsOf(PerformanceMonitor())
  hookState.runEffects()
  const withClass = (name: string) => elements.filter(({ props }) => props.className?.split(' ').includes(name))
  return {
    details: withClass('performance-details')[0].props,
    copy: withClass('performance-copy')[0].props,
    titles: elements.filter(({ type }) => type === 'dt').map(({ props }) => props.children),
    figures: withClass('performance-value').map(({ props }) => props.children),
  }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('APP_VERSION', '0.0.0')
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  vi.stubGlobal('navigator', { userAgent: '' })
  hookState.reset()
  performanceMonitor.reset()
})

afterEach(() => {
  hookState.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the performance monitor', () => {
  it('opens and closes its details', () => {
    expect(shown()).toMatchObject({ details: { 'aria-expanded': false }, titles: [] })
    shown().details.onClick?.()
    expect(shown()).toMatchObject({ details: { 'aria-expanded': true }, titles: ['Setup', 'Scene', 'Settings'] })
    shown().details.onClick?.()
    expect(shown()).toMatchObject({ details: { 'aria-expanded': false }, titles: [] })
  })

  it('shows no number while there is no frame', () => {
    const timings = shown().figures.slice(0, 30)
    expect(new Set(timings).size).toBe(1)
    expect(timings[0]).not.toMatch(/\d|NaN|Infinity/)
  })

  it.each([
    { isCopied: true, answer: 'done' },
    { isCopied: false, answer: 'failed' },
  ])('answers a press of the copy button for 2 seconds: $answer', async ({ isCopied, answer }) => {
    vi.mocked(copyText).mockResolvedValue(isCopied)
    const before = shown().copy
    before.onClick?.()
    await settle()
    expect(copyText).toHaveBeenLastCalledWith(expect.stringMatching(/^Setup: /m))
    expect(shown().copy.className).toContain(answer)
    expect(shown().copy.children).not.toBe(before.children)
    await vi.advanceTimersByTimeAsync(1999)
    expect(shown().copy.className).toContain(answer)
    await vi.advanceTimersByTimeAsync(1)
    expect(shown().copy).toMatchObject({ className: before.className, children: before.children })
  })

  it.each(['details', 'copy'] as const)('leaves the focus where it is for a mouse press of %s', (button) => {
    // A browser moves the focus as the default action of the mouse going down
    const preventDefault = vi.fn()
    shown()[button].onMouseDown?.({ preventDefault })
    expect(preventDefault).toHaveBeenCalledOnce()
  })
})
