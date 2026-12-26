import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  ResetPanelPositionPanelView,
  type ResetPanelPositionPanelViewProps,
} from '@/components/UI/settings/panels/ResetPanelPositionPanel'

interface ElementProps {
  children?: ReactNode
  disabled?: boolean
  onClick?: () => void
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

const view = (position: ResetPanelPositionPanelViewProps['position'], onReset = vi.fn()) =>
  createElement(ResetPanelPositionPanelView, { position, onReset })

const button = (position: ResetPanelPositionPanelViewProps['position'], onReset = vi.fn()) =>
  elementsOf(view(position, onReset)).find((item) => item.type === 'button')

describe('the reset aircraft panel position panel', () => {
  it('is marked unavailable, and stays focusable, while the panel is at its docked position', () => {
    const markup = renderToStaticMarkup(view(null))
    expect(markup).toContain('Aircraft Panel Position')
    expect(markup).toContain('Clears the drag offset. The panel returns to the top of its dock side.')
    expect(markup).toContain('Reset Aircraft Panel Position')
    expect(markup).toMatch(/<button[^>]*aria-disabled="true"/)
    expect(markup).not.toMatch(/<button[^>]*disabled=""/)
  })

  it('ignores a press while the panel is at its docked position', () => {
    const onReset = vi.fn()
    button(null, onReset)?.props.onClick?.()
    expect(onReset).not.toHaveBeenCalled()
  })

  it('resets the panel once it has been dragged', () => {
    const markup = renderToStaticMarkup(view({ x: 12, y: 40 }))
    expect(markup).not.toContain('aria-disabled')
    const onReset = vi.fn()
    button({ x: 12, y: 40 }, onReset)?.props.onClick?.()
    expect(onReset).toHaveBeenCalledOnce()
  })
})
