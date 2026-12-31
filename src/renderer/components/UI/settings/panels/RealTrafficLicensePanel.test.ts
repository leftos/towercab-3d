import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dueToSave, savedField, typedField } from '@/components/UI/settings/panels/panelAction'
import {
  connectFromPanel,
  RealTrafficLicensePanelView,
  type RealTrafficLicensePanelViewProps,
} from '@/components/UI/settings/panels/RealTrafficLicensePanel'
import { SecretInput } from '@/components/UI/settings/SecretInput'
import { realTrafficService } from '@/services/RealTrafficService'
import { resetRealTrafficPoller } from '@/services/realTrafficPoller'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'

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
  isRetrying: false,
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
    {
      name: 'the app trying again',
      props: { hasStoredKey: true, status: 'error', isRetrying: true },
      button: 'Disconnect',
      calls: [0, 1],
    },
    { name: 'the other source', props: { hasStoredKey: true, blocked: true }, button: 'Connect', calls: [0, 0] },
  ] as const)('with $name', ({ props, button, calls }) => {
    const submitButton = html(props).match(/<button type="submit"([^>]*)>([^<]*)</)
    expect(submitButton?.[2]).toBe(button)
    expect(submitButton?.[1].includes('aria-disabled="true"')).toBe(calls[0] + calls[1] === 0)
    expect(submit(props)).toEqual(calls)
  })

  it('hides the key, and locks it while connected or trying again', () => {
    expect(html({ draft: 'made-up' })).toMatch(/<input[^>]*type="password"/)
    expect(html({ status: 'error' })).not.toMatch(/<input[^>]*disabled=""/)
    expect(html({ status: 'error', isRetrying: true })).toMatch(/<input[^>]*disabled=""/)
    expect(html({ status: 'connected' })).toMatch(/<input[^>]*disabled=""/)
  })

  it('says how the connection stands, in the colours of the theme', () => {
    expect(html({ status: 'connected', isPro: true })).toMatch(/drawer-ok"[^>]*>[^<]*\(Pro[^<]*</)
    expect(html({ status: 'connected' })).toMatch(/drawer-ok"[^>]*>(?![^<]*\(Pro)[^<]+</)
    expect(html({ status: 'error', connectionError: 'Bad key' })).toMatch(/drawer-error"[^>]*>Bad key</)
    expect(html()).toContain('flyrealtraffic.com')
  })

  it('says what it needs with the VATSIM source', () => {
    expect(html({ blocked: true })).toMatch(/<span>[^<]*RealTraffic[^<]*<\/span>/)
    expect(html()).not.toMatch(/<span>[^<]*RealTraffic[^<]*<\/span>/)
  })

  it('says when the key could not be saved', () => {
    expect(html({ status: 'connected', saveError: 'Could not save the license key' })).toContain(
      'Could not save the license key',
    )
  })
})

describe('the button after a sign-in that failed', () => {
  /** The panel as it stands on the store */
  const fromStore = (): Partial<RealTrafficLicensePanelViewProps> => {
    const { status, isPro, isRetrying, error } = useRealTrafficStore.getState()
    return { hasStoredKey: true, status, isPro, isRetrying, connectionError: error }
  }
  const buttonText = () => html(fromStore()).match(/<button type="submit"[^>]*>([^<]*)</)?.[1]

  function press(): void {
    const { disconnect } = useRealTrafficStore.getState()
    const panel = view({ ...fromStore(), onDisconnect: disconnect })
    const form = elementsOf(panel).find((element) => element.type === 'form')
    form?.props.onSubmit?.({ preventDefault: vi.fn() })
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(realTrafficService, 'deauthenticate').mockResolvedValue(true)
    useGlobalSettingsStore.setState({
      realtraffic: { ...DEFAULT_GLOBAL_SETTINGS.realtraffic, dataSource: 'realtraffic', licenseKey: 'stored' },
    })
  })

  afterEach(() => {
    useRealTrafficStore.getState().disconnect()
    resetRealTrafficPoller()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('is Disconnect while a try waits, and pressing it ends the tries', async () => {
    const authenticate = vi
      .spyOn(realTrafficService, 'authenticate')
      .mockResolvedValue({ success: false, failure: 'unreachable', error: 'No answer' })
    await useRealTrafficStore.getState().authenticate('stored')
    expect(buttonText()).toBe('Disconnect')

    press()
    expect(buttonText()).toBe('Connect')
    await vi.advanceTimersByTimeAsync(600_000)
    expect(authenticate).toHaveBeenCalledOnce()
  })

  it('is Connect after a refusal, which is not tried again', async () => {
    vi.spyOn(realTrafficService, 'authenticate').mockResolvedValue({ success: false, failure: 'refused', error: 'No' })
    await useRealTrafficStore.getState().authenticate('stored')
    expect(useRealTrafficStore.getState().status).toBe('error')
    expect(buttonText()).toBe('Connect')
  })
})

describe('connecting with a key whose last save failed', () => {
  const write = vi.fn<(updates: Partial<typeof DEFAULT_GLOBAL_SETTINGS.realtraffic>) => Promise<void>>()
  const originalUpdate = useGlobalSettingsStore.getState().updateRealTraffic
  const originalRealtime = useRealTrafficStore.getState()

  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useGlobalSettingsStore.setState(structuredClone(DEFAULT_GLOBAL_SETTINGS))
    useGlobalSettingsStore.setState({
      realtraffic: { ...DEFAULT_GLOBAL_SETTINGS.realtraffic, dataSource: 'realtraffic', licenseKey: 'stored' },
      updateRealTraffic: async (updates) => {
        useGlobalSettingsStore.setState((state) => ({ realtraffic: { ...state.realtraffic, ...updates } }))
        await write(updates)
      },
    })
    useRealTrafficStore.setState({ authenticate: vi.fn().mockResolvedValue(false), status: 'disconnected' })
  })

  afterEach(() => {
    useGlobalSettingsStore.setState({ updateRealTraffic: originalUpdate })
    useRealTrafficStore.setState(originalRealtime)
    vi.restoreAllMocks()
  })

  it('saves the key again on Connect, keeping the error until a save succeeds', async () => {
    write.mockRejectedValueOnce(new Error('disk full'))
    const typed = typedField(savedField('stored'), 'typed', 'stored')
    const afterFailure = await connectFromPanel(typed, 'stored')
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenLastCalledWith({ licenseKey: 'typed' })
    expect(afterFailure).toMatchObject({ error: 'Could not save the license key', failed: 'typed' })
    expect(useGlobalSettingsStore.getState().realtraffic.licenseKey).toBe('typed')

    write.mockRejectedValueOnce(new Error('disk full'))
    const afterRetry = await connectFromPanel(afterFailure, 'typed')
    expect(write).toHaveBeenCalledTimes(2)
    expect(write).toHaveBeenLastCalledWith({ licenseKey: 'typed' })
    expect(afterRetry).toMatchObject({ error: 'Could not save the license key', failed: 'typed' })

    write.mockResolvedValueOnce(undefined)
    const afterSuccess = await connectFromPanel(afterRetry, 'typed')
    expect(write).toHaveBeenCalledTimes(3)
    expect(afterSuccess).toMatchObject({ error: null, failed: null })
  })

  it('keeps the retry after typing another key and typing it back', async () => {
    write.mockRejectedValueOnce(new Error('disk full'))
    const typed = typedField(savedField('stored'), 'typed', 'stored')
    const afterFailure = await connectFromPanel(typed, 'stored')
    const other = typedField(afterFailure, 'other', 'typed')
    expect(other).toMatchObject({ text: 'other', error: null, failed: 'typed' })
    const back = typedField(other, 'typed', 'typed')
    expect(back.failed).toBe('typed')
    expect(dueToSave(back.text, 'typed', back.failed)).toBe(true)
    write.mockResolvedValueOnce(undefined)
    const afterRetry = await connectFromPanel(back, 'typed')
    expect(write).toHaveBeenCalledTimes(2)
    expect(afterRetry).toMatchObject({ text: 'typed', error: null, failed: null })
  })
})
