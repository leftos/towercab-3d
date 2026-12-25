import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { SecretInput, SecretInputView } from '@/components/UI/settings/SecretInput'

const FIELD = { id: 'x', label: 'License Key', disabled: false, value: 'made-up', onChange: vi.fn() }

describe('a secret field', () => {
  it('starts as dots with a button that shows the text', () => {
    const markup = renderToStaticMarkup(createElement(SecretInput, FIELD))
    expect(markup).toMatch(/<input[^>]*type="password"/)
    expect(markup).toMatch(/<button[^>]*aria-label="Show License Key"[^>]*>Show<\/button>/)
  })

  it('is readable once shown, with a button that hides it again', () => {
    const markup = renderToStaticMarkup(createElement(SecretInputView, { ...FIELD, shown: true, onToggle: vi.fn() }))
    expect(markup).toMatch(/<input[^>]*type="text"/)
    expect(markup).toMatch(/<button[^>]*aria-label="Hide License Key"[^>]*>Hide<\/button>/)
  })

  it('can still be shown while the field is disabled', () => {
    const markup = renderToStaticMarkup(createElement(SecretInput, { ...FIELD, disabled: true }))
    expect(markup).toMatch(/<input[^>]*disabled=""/)
    expect(markup).not.toMatch(/<button[^>]*disabled/)
  })
})
