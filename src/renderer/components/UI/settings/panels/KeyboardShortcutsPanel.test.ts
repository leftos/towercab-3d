import { createElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KeyboardShortcutsPanel,
  KeyboardShortcutsPanelView,
} from '@/components/UI/settings/panels/KeyboardShortcutsPanel'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

interface ElementProps {
  children?: ReactNode
  onClick?: () => void
}

/** The button among an element's descendants */
function buttonIn(element: ReactElement<ElementProps>): ReactElement<ElementProps> | undefined {
  if (element.type === 'button') return element
  const children = [element.props.children].flat() as ReactElement<ElementProps>[]
  return children
    .filter((child) => typeof child === 'object')
    .map(buttonIn)
    .find(Boolean)
}

describe('the keyboard shortcuts panel', () => {
  beforeEach(() => useUIFeedbackStore.setState({ cheatsheetOpenRequested: false }))

  it('has its label, button and hint', () => {
    const markup = renderToStaticMarkup(createElement(KeyboardShortcutsPanel))
    expect(markup).toContain('<span class="drawer-label">Keyboard Shortcuts</span>')
    expect(markup).toMatch(/<button[^>]*>.*Show Keyboard Shortcuts<\/button>/)
    expect(markup).toContain('All keys and mouse controls on one sheet.')
  })

  it('asks for the sheet when pressed', () => {
    const onShow = vi.fn()
    buttonIn(KeyboardShortcutsPanelView({ onShow }))?.props.onClick?.()
    expect(onShow).toHaveBeenCalledOnce()
  })
})
