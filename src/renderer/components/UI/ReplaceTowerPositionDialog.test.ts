import type { ReactElement, ReactNode } from 'react'
import { expect, it, vi } from 'vitest'

const registered = vi.hoisted(() => ({ onClose: () => {} }))
vi.mock('@/hooks/useModalRegistration', () => ({
  useModalRegistration: (onClose: () => void) => {
    registered.onClose = onClose
  },
}))

import ReplaceTowerPositionDialog from '@/components/UI/ReplaceTowerPositionDialog'

type Props = { children?: ReactNode; onClick?: () => void }

function buttons(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(buttons)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const element = node as ReactElement<Props>
  return element.type === 'button' ? [element] : buttons(element.props.children)
}

it('answers yes from its first button, and no from the second and from Escape', () => {
  const onAnswer = vi.fn()
  const [replace, cancel] = buttons(ReplaceTowerPositionDialog({ icao: 'KBIL', viewLabel: '3D', onAnswer }))

  replace.props.onClick?.()
  cancel.props.onClick?.()
  registered.onClose()

  expect(onAnswer.mock.calls).toEqual([[true], [false], [false]])
})
