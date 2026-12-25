import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CesiumTokenPanel } from '@/components/UI/settings/panels/CesiumTokenPanel'
import { SecretSaveRowView, type SecretSaveRowViewProps } from '@/components/UI/settings/panels/SecretSaveRow'
import { SecretInput } from '@/components/UI/settings/SecretInput'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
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

const DEFAULTS: SecretSaveRowViewProps = {
  id: 'x',
  label: 'API Token',
  placeholder: 'Enter it',
  stored: 'old',
  draft: 'old',
  canBeEmpty: false,
  blockedReason: null,
  saved: false,
  error: null,
  hint: 'Where to get one',
  onDraft: vi.fn(),
  onSave: vi.fn(),
}

const row = (props: Partial<SecretSaveRowViewProps>) => createElement(SecretSaveRowView, { ...DEFAULTS, ...props })
const html = (props: Partial<SecretSaveRowViewProps> = {}) => renderToStaticMarkup(row(props))
const saveButton = (markup: string) => markup.match(/<button type="submit"[^>]*>/)?.[0] ?? ''

function submit(props: Partial<SecretSaveRowViewProps>) {
  const onSave = vi.fn()
  const form = elementsOf(row({ ...props, onSave })).find((element) => element.type === 'form')
  form?.props.onSubmit?.({ preventDefault: vi.fn() })
  return onSave
}

describe('a secret with its Save button', () => {
  it('shows dots, its hint and no reset', () => {
    expect(html()).toMatch(/<input[^>]*type="password"/)
    expect(html()).toContain('Where to get one')
    expect(html()).not.toContain('Reset')
  })

  it.each([
    { name: 'unchanged', draft: 'old', canBeEmpty: false, saves: null },
    { name: 'only spaces added', draft: ' old ', canBeEmpty: false, saves: null },
    { name: 'changed', draft: ' new ', canBeEmpty: false, saves: 'new' },
    { name: 'emptied, which it must not be', draft: ' ', canBeEmpty: false, saves: null },
    { name: 'emptied, which it may be', draft: ' ', canBeEmpty: true, saves: '' },
  ])('$name: saves $saves', ({ draft, canBeEmpty, saves }) => {
    const onSave = submit({ draft, canBeEmpty })
    expect(onSave.mock.calls).toEqual(saves === null ? [] : [[saves]])
    expect(saveButton(html({ draft, canBeEmpty })).includes('aria-disabled="true"')).toBe(saves === null)
  })

  it('is disabled with its reason while it is blocked', () => {
    const props = { draft: 'new', blockedReason: 'Needs Google Maps imagery' }
    expect(html(props)).toContain('Needs Google Maps imagery')
    expect(html(props)).toMatch(/<input[^>]*disabled=""/)
    expect(submit(props)).not.toHaveBeenCalled()
  })

  it('says when it was saved and when it could not be', () => {
    expect(html({ saved: true })).toMatch(/role="status"[^>]*>Saved</)
    expect(html({ saved: true, error: 'Could not save the token' })).toMatch(
      /drawer-error" role="status"[^>]*>Could not save the token</,
    )
  })
})

describe('the Cesium token panel', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    useGlobalSettingsStore.setState(structuredClone(DEFAULT_GLOBAL_SETTINGS))
  })

  it('hides the stored token and links to where to get one', () => {
    const markup = renderToStaticMarkup(createElement(CesiumTokenPanel))
    expect(markup).toMatch(/<input[^>]*type="password"/)
    expect(markup).toContain('API Token')
    expect(markup).toContain('ion.cesium.com')
  })
})
