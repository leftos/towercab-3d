import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RepairPanel, RepairPanelView } from '@/components/UI/settings/panels/RepairPanel'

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

const view = (running: boolean, result: Parameters<typeof RepairPanelView>[0]['result'], onRepair = vi.fn()) =>
  createElement(RepairPanelView, { running, result, onRepair })

const button = (running: boolean, onRepair = vi.fn()) =>
  elementsOf(view(running, null, onRepair)).find((element) => element.type === 'button')

describe('the repair settings panel', () => {
  it('offers the repair and says what it does', () => {
    const markup = renderToStaticMarkup(view(false, null))
    expect(markup).toMatch(/<button[^>]*>Repair settings</)
    expect(markup).toMatch(/class="drawer-hint">[^<]+</)
    expect(markup).not.toContain('aria-disabled')
    expect(markup).not.toMatch(/<button[^>]*disabled=""/)
    expect(markup).not.toContain('Recovered:')
  })

  it('says it is repairing and marks the button unavailable while it runs, without disabling it', () => {
    const markup = renderToStaticMarkup(view(true, null))
    expect(markup).toContain('Repairing...')
    expect(markup).toMatch(/<button[^>]*aria-disabled="true"/)
    expect(markup).not.toMatch(/<button[^>]*disabled=""/)
  })

  it('ignores a press while the repair runs', () => {
    const onRepair = vi.fn()
    button(true, onRepair)?.props.onClick?.()
    expect(onRepair).not.toHaveBeenCalled()
  })

  it('lists the settings it recovered and reloads to apply them', () => {
    const markup = renderToStaticMarkup(view(false, { recovered: ['Cesium Ion token', 'FSLTL folders'], errors: [] }))
    expect(markup).toContain('Recovered: Cesium Ion token, FSLTL folders')
    expect(markup).toContain('Reloading to apply changes...')
  })

  it('says when there was nothing to recover', () => {
    expect(renderToStaticMarkup(view(false, { recovered: [], errors: [] }))).toMatch(
      /class="drawer-foot"><span>[^<]+<\/span><\/div>/,
    )
  })

  it('lists what failed', () => {
    const markup = renderToStaticMarkup(view(false, { recovered: [], errors: ['unreadable', 'oops'] }))
    expect(markup).toMatch(/drawer-error">[^<]*unreadable, oops</)
    expect(markup).not.toContain('Recovered:')
  })

  it('calls for a repair when the button is pressed', () => {
    const onRepair = vi.fn()
    button(false, onRepair)?.props.onClick?.()
    expect(onRepair).toHaveBeenCalledOnce()
  })
})

describe('the repair settings panel with its store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows on the desktop', () => {
    expect(renderToStaticMarkup(createElement(RepairPanel))).toContain('Repair settings')
  })
})
