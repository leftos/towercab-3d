import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { type SettingsFailure, SettingsFailureCard } from '../src/renderer/components/UI/LoadingScreen'

const DAMAGED_TEXT =
  'Trying again will not help unless the file is repaired. Starting over resets your settings, map key included. Saved views stay, and the damaged file is kept as a copy.'

interface ButtonProps {
  onClick?: () => void
  'aria-disabled'?: boolean
  disabled?: boolean
  children?: ReactNode
}

/** The card rendered with a spy for each handler, unless overridden. */
function renderCard(overrides: Partial<SettingsFailure> = {}) {
  const props: SettingsFailure = {
    kind: 'damaged',
    remote: false,
    busy: false,
    startOverFailed: false,
    onRetry: vi.fn(),
    onStartOver: vi.fn(),
    ...overrides,
  }
  return { props, element: SettingsFailureCard(props) as ReactElement }
}

/** Every <button> element of a rendered card, in order. */
function buttonsOf(element: ReactNode): ReactElement<ButtonProps>[] {
  const buttons: ReactElement<ButtonProps>[] = []
  const walk = (node: ReactNode): void => {
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (!isValidElement(node)) {
      return
    }
    const child = node as ReactElement<ButtonProps>
    if (child.type === 'button') {
      buttons.push(child)
    }
    walk(child.props.children)
  }
  walk(element)
  return buttons
}

describe('the settings failure card', () => {
  it('marks both buttons aria-disabled and leaves them enabled while a read runs', () => {
    const { element } = renderCard({ busy: true })
    const buttons = buttonsOf(element)

    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect(button.props['aria-disabled']).toBe(true)
      expect(button.props.disabled).toBeUndefined()
    }
    const html = renderToStaticMarkup(element)
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2)
    expect(html).not.toMatch(/\sdisabled[=\s>]/)
  })

  it('ignores a press while a read runs', () => {
    const { props, element } = renderCard({ busy: true })
    const buttons = buttonsOf(element)

    for (const button of buttons) {
      button.props.onClick?.()
    }

    expect(props.onRetry).not.toHaveBeenCalled()
    expect(props.onStartOver).not.toHaveBeenCalled()
  })

  it('calls each button its own handler once while idle', () => {
    const { props, element } = renderCard()
    const buttons = buttonsOf(element)

    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect(button.props['aria-disabled']).toBe(false)
      expect(button.props.disabled).toBeUndefined()
    }

    buttons[0].props.onClick?.()
    expect(props.onRetry).toHaveBeenCalledTimes(1)
    expect(props.onStartOver).not.toHaveBeenCalled()

    buttons[1].props.onClick?.()
    expect(props.onStartOver).toHaveBeenCalledTimes(1)
    expect(props.onRetry).toHaveBeenCalledTimes(1)
  })

  it('says the damaged file is kept and the saved views stay', () => {
    const { element } = renderCard()

    expect(renderToStaticMarkup(element)).toContain(DAMAGED_TEXT)
  })
})
