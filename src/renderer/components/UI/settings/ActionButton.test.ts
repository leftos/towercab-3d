import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ActionButton } from '@/components/UI/settings/ActionButton'

interface ElementProps {
  children?: ReactNode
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

const render = (unavailable: boolean, onClick = vi.fn()) =>
  createElement(ActionButton, { unavailable, onClick }, 'Repair Settings')

const button = (unavailable: boolean, onClick = vi.fn()) =>
  elementsOf(render(unavailable, onClick)).find((element) => element.type === 'button')

describe('ActionButton', () => {
  it('draws a drawer button that says it is unavailable without disabling it', () => {
    const markup = renderToStaticMarkup(render(true))
    expect(markup).toContain('drawer-button')
    expect(markup).toContain('aria-disabled="true"')
    expect(markup).not.toMatch(/disabled=""/)
    expect(markup).toContain('Repair Settings')
  })

  it('is not marked unavailable while it is available', () => {
    expect(renderToStaticMarkup(render(false))).not.toContain('aria-disabled')
  })

  it('shows its title, which tells why it is unavailable', () => {
    const markup = renderToStaticMarkup(createElement(ActionButton, { unavailable: true, title: 'why' }, 'Go'))
    expect(markup).toContain('title="why"')
    expect(renderToStaticMarkup(render(true))).not.toContain('title')
  })

  it('ignores a press while unavailable', () => {
    const onClick = vi.fn()
    button(true, onClick)?.props.onClick?.()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('runs its action when pressed while available', () => {
    const onClick = vi.fn()
    button(false, onClick)?.props.onClick?.()
    expect(onClick).toHaveBeenCalledOnce()
  })
})
