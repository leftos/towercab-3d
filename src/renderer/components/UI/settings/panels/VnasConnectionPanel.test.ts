import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  startVnasSession,
  VnasConnectionPanelView,
  type VnasConnectionPanelViewProps,
} from '@/components/UI/settings/panels/VnasConnectionPanel'
import { VnasEnvironmentSelect } from '@/components/UI/VnasEnvironmentSelect'
import { YaatLocalCidPrompt } from '@/components/UI/YaatLocalCidPrompt'
import { useVnasStore } from '@/stores/vnasStore'
import type { VnasStatus } from '@/types/vnas'
import { shellApi } from '@/utils/tauriApi'

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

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
  if (element.type === VnasEnvironmentSelect || element.type === YaatLocalCidPrompt) return []
  if (typeof element.type === 'function') {
    return elementsOf((element.type as (props: ElementProps) => ReactNode)(element.props))
  }
  return [element, ...elementsOf(element.props.children)]
}

const STATUS: VnasStatus = {
  state: 'disconnected',
  environment: 'live',
  subscribedFacilities: [],
  error: null,
  available: true,
  lastSessionEnd: null,
  sessionKind: null,
  sessionSerial: null,
}

const DEFAULTS: VnasConnectionPanelViewProps = {
  vatsimSource: true,
  status: STATUS,
  environment: 'live',
  cidRequired: false,
  awaitingCallback: false,
  callbackUrl: '',
  onEnvironment: vi.fn(),
  onCallbackUrl: vi.fn(),
  onSubmitCallback: vi.fn(),
  onConnect: vi.fn(),
  onDisconnect: vi.fn(),
}

type Overrides = Partial<Omit<VnasConnectionPanelViewProps, 'status'>> & { status?: Partial<VnasStatus> }
const view = ({ status, ...props }: Overrides) =>
  createElement(VnasConnectionPanelView, { ...DEFAULTS, ...props, status: { ...STATUS, ...status } })
const html = (props: Overrides = {}) => renderToStaticMarkup(view(props))

/** The text of the panel's main button, and which of its two actions a press runs */
function press(props: Overrides) {
  const onConnect = vi.fn()
  const onDisconnect = vi.fn()
  const button = elementsOf(view({ ...props, onConnect, onDisconnect }))
    .filter((element) => element.type === 'button' && element.props.type === 'button')
    .at(-1)
  button?.props.onClick?.()
  return [button?.props.children, onConnect.mock.calls.length, onDisconnect.mock.calls.length]
}

describe('the vNAS connection panel', () => {
  it('says what it needs with another source or in a build without vNAS, and offers nothing', () => {
    expect(html({ vatsimSource: false })).toContain('Needs the VATSIM data source')
    expect(html({ status: { available: false } })).toContain('This version of the app has no vNAS support')
    expect(html({ vatsimSource: false }) + html({ status: { available: false } })).not.toContain('<button')
  })

  it.each([
    { state: 'connected', color: 'drawer-ok', label: 'Connected' },
    { state: 'connecting', color: 'drawer-notice', label: 'Connecting...' },
    { state: 'waitingForSession', color: 'drawer-notice', label: 'Waiting for CRC...' },
    { state: 'disconnected', color: 'drawer-error', label: 'Disconnected' },
  ] as const)('shows $state in $color', ({ state, color, label }) => {
    const markup = html({ status: { state } })
    expect(markup).toMatch(new RegExp(`class="${color}"[^>]*>${label.replaceAll('.', '\\.')}<`))
    expect(markup).not.toMatch(/#[0-9a-f]{6}/i)
  })

  it('names the facilities while connected, and shows an error', () => {
    expect(html({ status: { state: 'connected', subscribedFacilities: ['SFO'] } })).toContain('(SFO)')
    expect(html({ status: { error: 'Connection failed' } })).toMatch(/drawer-error"[^>]*>Connection failed</)
  })

  it.each([
    { state: 'disconnected', awaitingCallback: false, result: ['Connect to vNAS', 1, 0] },
    { state: 'disconnected', awaitingCallback: true, result: ['Cancel', 0, 1] },
    { state: 'authenticating', awaitingCallback: true, result: ['Cancel', 0, 1] },
    { state: 'connecting', awaitingCallback: true, result: ['Disconnect', 0, 1] },
    { state: 'connected', awaitingCallback: false, result: ['Disconnect', 0, 1] },
  ] as const)('$state, awaiting the callback $awaitingCallback: $result', ({ state, awaitingCallback, result }) => {
    expect(press({ status: { state }, awaitingCallback })).toEqual(result)
  })

  it('offers the environments only while disconnected and the callback field only while awaiting it', () => {
    expect(html()).toContain('aria-label="vNAS environment"')
    expect(html()).not.toContain('tc3d://oauth/callback')
    const awaiting = html({ awaitingCallback: true })
    expect(awaiting).not.toContain('aria-label="vNAS environment"')
    expect(awaiting).toContain('tc3d://oauth/callback')
    expect(html({ awaitingCallback: true, status: { state: 'connected' } })).not.toContain('tc3d://oauth/callback')
  })

  it('submits a pasted callback, and nothing while the field is blank', () => {
    const submit = (callbackUrl: string) => {
      const onSubmitCallback = vi.fn()
      const form = elementsOf(view({ awaitingCallback: true, callbackUrl, onSubmitCallback })).find(
        (element) => element.type === 'form',
      )
      form?.props.onSubmit?.({ preventDefault: vi.fn() })
      return onSubmitCallback.mock.calls.length
    }
    expect([submit(' '), submit('tc3d://oauth/callback?code=x')]).toEqual([0, 1])
  })

  it('asks for a CID only for YAAT Local, when it needs one', () => {
    expect(html({ environment: 'yaatlocal', cidRequired: true })).toContain('VATSIM CID')
    expect(html({ environment: 'live', cidRequired: true })).not.toContain('aria-label="VATSIM CID"')
  })
})

describe('connecting to vNAS', () => {
  const original = useVnasStore.getState()
  const tryConnectWithStoredTokens = vi.fn()
  const startAuth = vi.fn()

  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    useVnasStore.setState({ tryConnectWithStoredTokens, startAuth })
  })

  afterEach(() => {
    useVnasStore.setState(original)
    vi.restoreAllMocks()
  })

  it('needs no browser when a stored login works', async () => {
    tryConnectWithStoredTokens.mockResolvedValue(true)
    const setAwaiting = vi.fn()
    await startVnasSession('live', setAwaiting)
    expect(startAuth).not.toHaveBeenCalled()
    expect(setAwaiting).not.toHaveBeenCalled()
  })

  it('opens the sign-in page otherwise, and awaits the callback', async () => {
    tryConnectWithStoredTokens.mockResolvedValue(false)
    startAuth.mockResolvedValue('https://auth.example/x')
    const open = vi.spyOn(shellApi, 'openExternal').mockResolvedValue()
    const setAwaiting = vi.fn()
    await startVnasSession('live', setAwaiting)
    expect(open).toHaveBeenCalledWith('https://auth.example/x')
    expect(setAwaiting.mock.calls).toEqual([[true]])
  })

  it('stops awaiting when the sign-in cannot start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    tryConnectWithStoredTokens.mockResolvedValue(false)
    startAuth.mockRejectedValue(new Error('no'))
    const setAwaiting = vi.fn()
    await startVnasSession('live', setAwaiting)
    expect(setAwaiting.mock.calls).toEqual([[true], [false]])
  })
})
