import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dueToSave, savedField, settledField, typedField } from '@/components/UI/settings/panels/panelAction'
import {
  copyUrl,
  fieldAfterToggle,
  isPort,
  RemoteServerPanelView,
  type RemoteServerPanelViewProps,
  savePortDraft,
  toggleServerWithDraft,
} from '@/components/UI/settings/panels/RemoteServerPanel'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { httpServerApi, isTauri, type ServerStatus } from '@/utils/tauriApi'

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => true),
  httpServerApi: { start: vi.fn(), stop: vi.fn(), getStatus: vi.fn(), setMinimizeToTray: vi.fn() },
}))

interface ElementProps {
  children?: ReactNode
  title?: string
  type?: string
  className?: string
  onClick?: () => void
  onSubmit?: (event: unknown) => void
  onChange?: (event: { target: { value: string } }) => void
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

const RUNNING: ServerStatus = {
  running: true,
  port: 8765,
  localUrl: 'http://localhost:8765',
  lanUrls: ['http://192.168.1.2:8765', 'http://10.0.0.2:8765'],
}
const STOPPED: ServerStatus = { running: false, port: 8765, localUrl: null, lanUrls: [] }

const DEFAULTS: RemoteServerPanelViewProps = {
  status: null,
  busy: false,
  error: null,
  copy: null,
  port: 8765,
  portDraft: '8765',
  failedPort: null,
  portError: null,
  onPortDraft: vi.fn(),
  onSavePort: vi.fn(),
  onToggle: vi.fn(),
  onCopy: vi.fn(),
}

const view = (props: Partial<RemoteServerPanelViewProps>) =>
  createElement(RemoteServerPanelView, { ...DEFAULTS, ...props })
const html = (props: Partial<RemoteServerPanelViewProps> = {}) => renderToStaticMarkup(view(props))

/** Presses the server's start/stop button, giving back the button and the spy the view was given */
function pressToggle(props: Partial<RemoteServerPanelViewProps> = {}) {
  const onToggle = vi.fn()
  const button = elementsOf(view({ ...props, onToggle })).find(
    (element) => element.type === 'button' && /^(Start|Stop) server$/.test(String(element.props.children)),
  )
  button?.props.onClick?.()
  return { button, onToggle }
}

describe('the remote server panel', () => {
  it('starts a stopped server and stops a running one with the same button', () => {
    expect(html()).toContain('>Start server</button>')
    expect(html({ status: RUNNING })).toContain('>Stop server</button>')
    expect(html({ busy: true })).toMatch(/aria-disabled="true"[^>]*>Starting\.\.\.</)
    expect(html({ busy: true, status: RUNNING })).toMatch(/aria-disabled="true"[^>]*>Stopping\.\.\.</)
  })

  it.each([
    { name: 'the saved port', portDraft: '8765' },
    { name: 'another port', portDraft: '9000' },
  ])('offers Start with $name', ({ portDraft }) => {
    const { onToggle } = pressToggle({ portDraft })
    expect(onToggle).toHaveBeenCalledOnce()
    expect(html({ portDraft })).not.toMatch(/aria-disabled="true"[^>]*>Start server</)
  })

  it.each([
    { name: 'a port below the range', portDraft: '80' },
    { name: 'no port at all', portDraft: '' },
  ])('offers no Start with $name', ({ portDraft }) => {
    const { onToggle } = pressToggle({ portDraft })
    expect(html({ portDraft })).toMatch(/aria-disabled="true"[^>]*>Start server</)
    expect(onToggle).not.toHaveBeenCalled()
  })

  it.each([
    { name: 'a port below the range', portDraft: '80', status: null, reason: true },
    { name: 'no port at all', portDraft: '', status: null, reason: true },
    { name: 'a usable port', portDraft: '9000', status: null, reason: false },
    { name: 'a running server', portDraft: '80', status: RUNNING, reason: false },
  ])('gives the range as the reason on the server button with $name: $reason', ({ portDraft, status, reason }) => {
    const { button } = pressToggle({ portDraft, status })
    if (reason) expect(button?.props.title).toMatch(/\b1024\b.*\b65535\b/)
    else expect(button?.props.title).toBeUndefined()
  })

  it('offers Stop with any port draft', () => {
    const { onToggle } = pressToggle({ status: RUNNING, portDraft: '80' })
    expect(onToggle).toHaveBeenCalledOnce()
    expect(html({ status: RUNNING, portDraft: '80' })).not.toMatch(/aria-disabled="true"[^>]*>Stop server</)
  })

  it('lists the addresses of a running server only, naming the first for other devices', () => {
    expect(html()).not.toContain('<code>')
    const markup = html({ status: RUNNING })
    expect([...markup.matchAll(/<code>([^<]*)</g)].map(([, url]) => url)).toEqual([
      RUNNING.localUrl,
      ...RUNNING.lanUrls,
    ])
    const noted = [...markup.matchAll(/<code>([^<]*)<\/code><button[^>]*>Copy<\/button><span/g)].map(([, url]) => url)
    expect(noted).toEqual([RUNNING.lanUrls[0]])
  })

  it('copies the address its button names', () => {
    const onCopy = vi.fn()
    const copies = elementsOf(view({ status: RUNNING, onCopy })).filter((element) => element.props.children === 'Copy')
    for (const copy of copies) copy.props.onClick?.()
    expect(onCopy.mock.calls.map(([url]) => url)).toEqual([RUNNING.localUrl, ...RUNNING.lanUrls])
  })

  it('says under the addresses which one was copied, or that it could not be', () => {
    const url = RUNNING.lanUrls[0]
    const addresses = (copy: RemoteServerPanelViewProps['copy']) =>
      html({ status: RUNNING, copy }).split('Server port')[0]
    expect(addresses(null)).toMatch(/<p class="drawer-status" role="status"><\/p>/)
    expect(addresses({ url, copied: true })).toMatch(
      /<p class="drawer-status" role="status">[^<]*http:\/\/192\.168\.1\.2:8765<\/p>/,
    )
    const failed = addresses({ url, copied: false })
    expect(failed).toMatch(/<p class="drawer-status drawer-error" role="status">[^<]+<\/p>/)
    expect(failed).not.toMatch(/<p class="drawer-status" role="status">[^<]*http/)
  })

  it('shows why the server failed in the server row, and a port failure without a prefix in the port row', () => {
    const serverMarkup = html({ error: 'port in use' })
    expect(serverMarkup).toMatch(/drawer-error" role="status"[^>]*>port in use</)
    expect(serverMarkup.indexOf('port in use')).toBeLessThan(serverMarkup.indexOf('Server port'))
    const portMarkup = html({ portError: 'Could not save the port' })
    expect(portMarkup).toMatch(/drawer-error" role="status"[^>]*>Could not save the port</)
    expect(portMarkup.indexOf('Could not save the port')).toBeGreaterThan(portMarkup.indexOf('Server port'))
    const both = html({ error: 'port in use', portError: 'Could not save the port' })
    expect(both).toMatch(/drawer-error" role="status"[^>]*>port in use</)
    expect(both).toMatch(/drawer-error" role="status"[^>]*>Could not save the port</)
  })

  it('clears the port error when the port is typed in, keeping a failed port due to be saved', () => {
    const failed = settledField(savedField('8765'), '9000', 'Could not save the port')
    const typed = typedField(failed, '9001', '9000')
    expect(typed).toMatchObject({ text: '9001', of: '9000', error: null, failed: '9000' })
    expect(html({ port: 9000, portDraft: typed.text, failedPort: typed.failed, portError: typed.error })).not.toContain(
      'Could not save the port',
    )
    const back = typedField(typed, '9000', '9000')
    expect(back.failed).toBe('9000')
    expect(dueToSave(back.text, '9000', back.failed)).toBe(true)
  })

  it('reports the text typed in the port field', () => {
    const onPortDraft = vi.fn()
    const input = elementsOf(view({ onPortDraft })).find(
      (element) => element.type === 'input' && element.props.type === 'number',
    )
    input?.props.onChange?.({ target: { value: '9001' } })
    expect(onPortDraft).toHaveBeenCalledExactlyOnceWith('9001')
  })

  it.each([
    { name: 'the saved port', portDraft: '8765', status: null, saves: [] },
    { name: 'another port', portDraft: '9000', status: null, saves: [[9000]] },
    { name: 'a port out of range', portDraft: '80', status: null, saves: [] },
    { name: 'another port while it runs', portDraft: '9000', status: RUNNING, saves: [] },
    {
      name: 'the port whose save failed',
      port: 9000,
      portDraft: '9000',
      failedPort: '9000',
      status: null,
      saves: [[9000]],
    },
    { name: 'the saved port once saved', port: 9000, portDraft: '9000', failedPort: null, saves: [] },
  ])('saves $name: $saves', ({ portDraft, status, saves, ...props }) => {
    const onSavePort = vi.fn()
    const form = elementsOf(view({ portDraft, status, onSavePort, ...props })).find(
      (element) => element.type === 'form',
    )
    form?.props.onSubmit?.({ preventDefault: vi.fn() })
    expect(onSavePort.mock.calls).toEqual(saves)
  })

  it.each([
    { name: 'the port whose save failed', port: 9000, portDraft: '9000', failedPort: '9000', enabled: true },
    { name: 'the port once saved', port: 9000, portDraft: '9000', failedPort: null, enabled: false },
    { name: 'another port', port: 9000, portDraft: '9001', failedPort: null, enabled: true },
  ])('offers Save for $name: $enabled', ({ port, portDraft, failedPort, enabled }) => {
    const button = html({ port, portDraft, failedPort }).match(/<button type="submit"[^>]*>/)?.[0] ?? ''
    expect(button.includes('aria-disabled="true"')).toBe(!enabled)
  })

  it('locks the port while the server runs', () => {
    expect(html({ status: RUNNING })).toMatch(/<input[^>]*disabled=""/)
    expect(html()).not.toMatch(/<input[^>]*disabled=""/)
  })
})

describe('a port', () => {
  it.each([
    ['1024', true],
    ['65535', true],
    ['1023', false],
    ['65536', false],
    ['80.5', false],
    ['8765.5', false],
    ['', false],
    ['abc', false],
  ])('%s: %s', (text, valid) => {
    expect(isPort(text)).toBe(valid)
  })
})

describe('copying an address', () => {
  const URL = 'http://192.168.1.2:8765'

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    { name: 'a clipboard that takes it', clipboard: { writeText: () => Promise.resolve() }, copied: true },
    {
      name: 'a clipboard that refuses',
      clipboard: { writeText: () => Promise.reject(new Error('no')) },
      copied: false,
    },
    { name: 'no clipboard at all', clipboard: undefined, copied: false },
  ])('tells the outcome with $name: $copied', async ({ clipboard, copied }) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('navigator', { clipboard })
    expect(await copyUrl(URL)).toEqual({ url: URL, copied })
    expect(error).toHaveBeenCalledTimes(copied ? 0 : 1)
  })
})

describe('starting and stopping with a port draft', () => {
  const originalUpdateServer = useGlobalSettingsStore.getState().updateServer

  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(isTauri).mockReturnValue(true)
    vi.mocked(httpServerApi.start).mockImplementation(async (port: number) => ({ ...RUNNING, port }))
    vi.mocked(httpServerApi.getStatus).mockResolvedValue(RUNNING)
    useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), updateServer: originalUpdateServer })
  })

  it('saves a changed port before starting the server on it', async () => {
    const order: string[] = []
    let finishSave: () => void = () => {}
    const updateServer = vi.fn((updates: Parameters<typeof originalUpdateServer>[0]) => {
      useGlobalSettingsStore.setState((state) => ({ server: { ...state.server, ...updates } }))
      if (updates.port === undefined) return Promise.resolve()
      order.push('save')
      return new Promise<void>((resolve) => {
        finishSave = () => {
          order.push('saved')
          resolve()
        }
      })
    })
    useGlobalSettingsStore.setState({ updateServer })
    vi.mocked(httpServerApi.start).mockImplementation(async (port: number) => {
      order.push(`start ${port}`)
      return { ...RUNNING, port }
    })
    const setStatus = vi.fn()
    const toggling = toggleServerWithDraft({ port: 8765, portDraft: '9000', failedPort: null }, STOPPED, setStatus)
    expect(updateServer).toHaveBeenCalledWith({ port: 9000 })
    expect(httpServerApi.start).not.toHaveBeenCalled()
    finishSave()
    await expect(toggling).resolves.toEqual({ portTried: true, portError: null, serverError: null, failedPort: null })
    expect(order).toEqual(['save', 'saved', 'start 9000'])
    expect(setStatus).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ running: true, port: 9000 }))
  })

  it('does not start the server when the port cannot be saved, and gives the error to the port row', async () => {
    const updateServer = vi.fn().mockRejectedValue(new Error('disk full'))
    useGlobalSettingsStore.setState({ updateServer })
    const setStatus = vi.fn()
    await expect(
      toggleServerWithDraft({ port: 8765, portDraft: '9000', failedPort: null }, STOPPED, setStatus),
    ).resolves.toEqual({ portTried: true, portError: 'Could not save the port', serverError: null, failedPort: '9000' })
    expect(httpServerApi.start).not.toHaveBeenCalled()
    expect(setStatus).not.toHaveBeenCalled()
  })

  it('keeps the port due in its field when a start could not save it, and nothing once it could', () => {
    const typed = typedField(savedField('8765'), '9000', '8765')
    const failed = fieldAfterToggle(typed, {
      portTried: true,
      portError: 'Could not save the port',
      serverError: null,
      failedPort: '9000',
    })
    expect(failed).toEqual({ text: '9000', of: '8765', error: 'Could not save the port', failed: '9000' })
    expect(dueToSave('9000', '9000', failed.failed)).toBe(true)
    const started = fieldAfterToggle(failed, { portTried: true, portError: null, serverError: null, failedPort: null })
    expect(started).toEqual({ text: '9000', of: '8765', error: null, failed: null })
  })

  it('leaves a failure of the Save button alone when the start or stop saved no port', () => {
    const failed = settledField(typedField(savedField('8765'), '9000', '8765'), '9000', 'Could not save the port')
    const idle = { portTried: false, portError: null, serverError: null, failedPort: null }
    expect(fieldAfterToggle(failed, idle)).toEqual(failed)
  })

  it('saves a failed port again before starting on it', async () => {
    const updateServer = vi.fn((updates: Parameters<typeof originalUpdateServer>[0]) => {
      useGlobalSettingsStore.setState((state) => ({ server: { ...state.server, ...updates } }))
      return Promise.resolve()
    })
    useGlobalSettingsStore.setState({ updateServer })
    await expect(
      toggleServerWithDraft({ port: 9000, portDraft: '9000', failedPort: '9000' }, STOPPED, vi.fn()),
    ).resolves.toEqual({ portTried: true, portError: null, serverError: null, failedPort: null })
    expect(updateServer).toHaveBeenCalledWith({ port: 9000 })
    expect(httpServerApi.start).toHaveBeenCalledExactlyOnceWith(9000)
  })

  it('starts on the saved port without saving it, reporting a failed start in the server row', async () => {
    vi.mocked(httpServerApi.start).mockRejectedValue(new Error('port in use'))
    const updateServer = vi.fn().mockResolvedValue(undefined)
    useGlobalSettingsStore.setState({ updateServer })
    await expect(
      toggleServerWithDraft({ port: 8765, portDraft: '8765', failedPort: null }, STOPPED, vi.fn()),
    ).resolves.toEqual({
      portTried: false,
      portError: null,
      serverError: expect.stringContaining('port in use'),
      failedPort: null,
    })
    expect(httpServerApi.start).toHaveBeenCalledExactlyOnceWith(8765)
    expect(updateServer).not.toHaveBeenCalledWith(expect.objectContaining({ port: expect.anything() }))
  })

  it.each(['80', ''])('does nothing on Start with the draft %j', async (portDraft) => {
    const updateServer = vi.fn().mockResolvedValue(undefined)
    useGlobalSettingsStore.setState({ updateServer })
    await expect(toggleServerWithDraft({ port: 8765, portDraft, failedPort: null }, STOPPED, vi.fn())).resolves.toEqual(
      { portTried: false, portError: null, serverError: null, failedPort: null },
    )
    expect(updateServer).not.toHaveBeenCalled()
    expect(httpServerApi.start).not.toHaveBeenCalled()
  })

  it('stops a running server without saving a changed draft', async () => {
    const updateServer = vi.fn().mockResolvedValue(undefined)
    useGlobalSettingsStore.setState({ updateServer })
    await expect(
      toggleServerWithDraft({ port: 8765, portDraft: '9000', failedPort: null }, RUNNING, vi.fn()),
    ).resolves.toEqual({ portTried: false, portError: null, serverError: null, failedPort: null })
    expect(httpServerApi.stop).toHaveBeenCalledOnce()
    expect(httpServerApi.start).not.toHaveBeenCalled()
    expect(updateServer).toHaveBeenCalledExactlyOnceWith({ enabled: false })
  })

  it('saves a port again after a failed save, until a save succeeds', async () => {
    const updateServer = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce(undefined)
    useGlobalSettingsStore.setState({ updateServer })
    expect(await savePortDraft(9000)).toBe('Could not save the port')
    expect(await savePortDraft(9000)).toBeNull()
    expect(updateServer.mock.calls).toEqual([[{ port: 9000 }], [{ port: 9000 }]])
  })
})
