import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdatesPanel, UpdatesPanelView } from '@/components/UI/settings/panels/UpdatesPanel'
import { useUpdateStore } from '@/stores/updateStore'

interface ElementProps {
  children?: ReactNode
  disabled?: boolean
  onClick?: () => void
}

function elementsOf(root: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(root)) return root.flatMap(elementsOf)
  if (!isValidElement(root)) return []
  const element = root as ReactElement<ElementProps>
  if (typeof element.type === 'function') {
    return elementsOf((element.type as (props: ElementProps) => ReactNode)(element.props))
  }
  return [element, ...elementsOf(element.props.children)]
}

const view = (status: Parameters<typeof UpdatesPanelView>[0]['status'], onCheck = vi.fn()) =>
  createElement(UpdatesPanelView, { status, version: '1.2.3', onCheck })

const button = (status: Parameters<typeof UpdatesPanelView>[0]['status'], onCheck = vi.fn()) =>
  elementsOf(view(status, onCheck)).find((element) => element.type === 'button')

describe('the updates panel', () => {
  it('checks for updates and names the current version', () => {
    const markup = renderToStaticMarkup(view('idle'))
    expect(markup).toContain('Check for updates')
    expect(markup).toContain('Looks for a newer version of TowerCab 3D.')
    expect(markup).toContain('Current version: v1.2.3')
    expect(markup).not.toContain('aria-disabled')
    expect(markup).not.toMatch(/<button[^>]*disabled=""/)
  })

  it('says it is checking and marks the button unavailable while a check runs, without disabling it', () => {
    const markup = renderToStaticMarkup(view('checking'))
    expect(markup).toContain('Checking...')
    expect(markup).toMatch(/<button[^>]*aria-disabled="true"/)
    expect(markup).not.toMatch(/<button[^>]*disabled=""/)
    expect(markup).toContain('Current version: v1.2.3')
  })

  it('marks the button unavailable while an update downloads, without disabling it', () => {
    const markup = renderToStaticMarkup(view('downloading'))
    expect(markup).toContain('Check for updates')
    expect(markup).toMatch(/<button[^>]*aria-disabled="true"/)
    expect(markup).not.toMatch(/<button[^>]*disabled=""/)
  })

  it('says in a status line that a check ended without a newer version, and nothing otherwise', () => {
    const line = (status: Parameters<typeof view>[0]) =>
      renderToStaticMarkup(view(status)).match(/<p class="drawer-status" role="status">([^<]*)<\/p>/)?.[1]
    expect(line('up-to-date')).toMatch(/./)
    const others = ['idle', 'checking', 'available', 'downloading', 'ready', 'error'] as const
    expect(others.map(line)).toEqual(others.map(() => ''))
  })

  it('ignores a press while a check runs', () => {
    const onCheck = vi.fn()
    button('checking', onCheck)?.props.onClick?.()
    expect(onCheck).not.toHaveBeenCalled()
  })

  it('ignores a press while an update downloads', () => {
    const onCheck = vi.fn()
    button('downloading', onCheck)?.props.onClick?.()
    expect(onCheck).not.toHaveBeenCalled()
  })

  it('calls for a check when the button is pressed', () => {
    const onCheck = vi.fn()
    button('idle', onCheck)?.props.onClick?.()
    expect(onCheck).toHaveBeenCalledOnce()
  })
})

describe('the updates panel with its store', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('APP_VERSION', '9.9.9')
    useUpdateStore.getState().reset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows the version and status on the desktop', () => {
    const markup = renderToStaticMarkup(createElement(UpdatesPanel))
    expect(markup).toContain('Current version: v9.9.9')
    expect(markup).toContain('Check for updates')
  })
})
