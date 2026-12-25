import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  isPort,
  RemoteServerPanelView,
  type RemoteServerPanelViewProps,
} from '@/components/UI/settings/panels/RemoteServerPanel'
import type { ServerStatus } from '@/utils/tauriApi'

interface ElementProps {
  children?: ReactNode
  type?: string
  onClick?: () => void
  onSubmit?: (event: unknown) => void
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

const DEFAULTS: RemoteServerPanelViewProps = {
  status: null,
  busy: false,
  error: null,
  port: 8765,
  portDraft: '8765',
  onPortDraft: vi.fn(),
  onSavePort: vi.fn(),
  onToggle: vi.fn(),
  onCopy: vi.fn(),
}

const view = (props: Partial<RemoteServerPanelViewProps>) =>
  createElement(RemoteServerPanelView, { ...DEFAULTS, ...props })
const html = (props: Partial<RemoteServerPanelViewProps> = {}) => renderToStaticMarkup(view(props))

describe('the remote server panel', () => {
  it('starts a stopped server and stops a running one with the same button', () => {
    expect(html()).toContain('>Start Server</button>')
    expect(html({ status: RUNNING })).toContain('>Stop Server</button>')
    expect(html({ busy: true })).toMatch(/aria-disabled="true"[^>]*>Starting\.\.\.</)
    expect(html({ busy: true, status: RUNNING })).toMatch(/aria-disabled="true"[^>]*>Stopping\.\.\.</)
  })

  it('lists the addresses of a running server only, naming the first for other devices', () => {
    expect(html()).not.toContain('Server URLs')
    const markup = html({ status: RUNNING })
    expect([...markup.matchAll(/<code>([^<]*)</g)].map(([, url]) => url)).toEqual([
      RUNNING.localUrl,
      ...RUNNING.lanUrls,
    ])
    expect(markup.match(/Use for other devices/g)).toHaveLength(1)
  })

  it('copies the address its button names', () => {
    const onCopy = vi.fn()
    const copies = elementsOf(view({ status: RUNNING, onCopy })).filter((element) => element.props.children === 'Copy')
    for (const copy of copies) copy.props.onClick?.()
    expect(onCopy.mock.calls.map(([url]) => url)).toEqual([RUNNING.localUrl, ...RUNNING.lanUrls])
  })

  it('shows why the server failed', () => {
    expect(html({ error: 'port in use' })).toMatch(/drawer-error" role="status"[^>]*>Error: port in use</)
  })

  it.each([
    { name: 'the saved port', portDraft: '8765', status: null, saves: [] },
    { name: 'another port', portDraft: '9000', status: null, saves: [[9000]] },
    { name: 'a port out of range', portDraft: '80', status: null, saves: [] },
    { name: 'another port while it runs', portDraft: '9000', status: RUNNING, saves: [] },
  ])('saves $name: $saves', ({ portDraft, status, saves }) => {
    const onSavePort = vi.fn()
    const form = elementsOf(view({ portDraft, status, onSavePort })).find((element) => element.type === 'form')
    form?.props.onSubmit?.({ preventDefault: vi.fn() })
    expect(onSavePort.mock.calls).toEqual(saves)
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
