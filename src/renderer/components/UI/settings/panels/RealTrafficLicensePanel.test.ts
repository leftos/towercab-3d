import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  RealTrafficLicensePanelView,
  type RealTrafficLicensePanelViewProps,
} from '@/components/UI/settings/panels/RealTrafficLicensePanel'
import { SecretInput } from '@/components/UI/settings/SecretInput'

interface ElementProps {
  children?: ReactNode
  type?: string
  onClick?: () => void
  onSubmit?: (event: unknown) => void
}

/** Every HTML element of a tree in order; a component with its own state renders only through React */
function elementsOf(root: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(root)) return root.flatMap(elementsOf)
  if (!isValidElement(root)) return []
  const element = root as ReactElement<ElementProps>
  if (element.type === SecretInput) return []
  if (typeof element.type === 'function') {
    return elementsOf((element.type as (props: ElementProps) => ReactNode)(element.props))
  }
  return [element, ...elementsOf(element.props.children)]
}

const DEFAULTS: RealTrafficLicensePanelViewProps = {
  blocked: false,
  status: 'disconnected',
  isPro: false,
  connectionError: null,
  saveError: null,
  hasStoredKey: false,
  draft: '',
  onDraft: vi.fn(),
  onConnect: vi.fn(),
  onDisconnect: vi.fn(),
}

const view = (props: Partial<RealTrafficLicensePanelViewProps>) =>
  createElement(RealTrafficLicensePanelView, { ...DEFAULTS, ...props })
const html = (props: Partial<RealTrafficLicensePanelViewProps> = {}) => renderToStaticMarkup(view(props))

function submit(props: Partial<RealTrafficLicensePanelViewProps>) {
  const onConnect = vi.fn()
  const onDisconnect = vi.fn()
  const form = elementsOf(view({ ...props, onConnect, onDisconnect })).find((element) => element.type === 'form')
  form?.props.onSubmit?.({ preventDefault: vi.fn() })
  return [onConnect.mock.calls.length, onDisconnect.mock.calls.length]
}

describe('the RealTraffic license panel', () => {
  it.each([
    { name: 'no key', props: {}, button: 'Connect', calls: [0, 0] },
    { name: 'a typed key', props: { draft: 'made-up' }, button: 'Connect', calls: [1, 0] },
    { name: 'a stored key', props: { hasStoredKey: true }, button: 'Connect', calls: [1, 0] },
    { name: 'a failed sign-in', props: { hasStoredKey: true, status: 'error' }, button: 'Connect', calls: [1, 0] },
    {
      name: 'a sign-in under way',
      props: { hasStoredKey: true, status: 'connecting' },
      button: 'Connecting...',
      calls: [0, 0],
    },
    { name: 'a connection', props: { status: 'connected' }, button: 'Disconnect', calls: [0, 1] },
    { name: 'the other source', props: { hasStoredKey: true, blocked: true }, button: 'Connect', calls: [0, 0] },
  ] as const)('with $name', ({ props, button, calls }) => {
    const submitButton = html(props).match(/<button type="submit"([^>]*)>([^<]*)</)
    expect(submitButton?.[2]).toBe(button)
    expect(submitButton?.[1].includes('aria-disabled="true"')).toBe(calls[0] + calls[1] === 0)
    expect(submit(props)).toEqual(calls)
  })

  it('hides the key, and locks it while connected', () => {
    expect(html({ draft: 'made-up' })).toMatch(/<input[^>]*type="password"/)
    expect(html({ status: 'connected' })).toMatch(/<input[^>]*disabled=""/)
  })

  it('says how the connection stands, in the colours of the theme', () => {
    expect(html({ status: 'connected', isPro: true })).toMatch(
      /drawer-ok"[^>]*>Connected \(Pro License\) - Receiving real-time traffic data</,
    )
    expect(html({ status: 'connected' })).toContain('>Connected - Receiving')
    expect(html({ status: 'error', connectionError: 'Bad key' })).toMatch(/drawer-error"[^>]*>Bad key</)
    expect(html()).toContain('flyrealtraffic.com')
  })

  it('says what it needs with the VATSIM source', () => {
    expect(html({ blocked: true })).toContain('Needs the RealTraffic data source')
  })

  it('says when the key could not be saved', () => {
    expect(html({ status: 'connected', saveError: 'Could not save the license key' })).toContain(
      'Could not save the license key',
    )
  })
})
