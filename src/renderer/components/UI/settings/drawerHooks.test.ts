import { describe, expect, it } from 'vitest'
import { highlightedPart, ownsEscape } from '@/components/UI/settings/drawerHooks'

/** A stub element whose closest() only finds the Escape owner it was given */
function element(owner: object | null): Element {
  return {
    closest: (selector: string) => (selector === '[data-owns-escape]' ? owner : null),
  } as unknown as Element
}

const owner = {}
const plain = element(null)
const ownerItself = element(owner)
const childOfOwner = element(owner)

describe('ownsEscape', () => {
  it.each([
    { name: 'nothing focused', active: null as Element | null, expected: false },
    { name: 'a plain element', active: plain, expected: false },
    { name: 'the element itself', active: ownerItself, expected: true },
    { name: 'a child of it', active: childOfOwner, expected: true },
  ])('for $name is $expected', ({ active, expected }) => {
    expect(ownsEscape(active)).toBe(expected)
  })
})

describe('highlightedPart', () => {
  const title = {}
  const section = { querySelector: (selector: string) => (selector === '.drawer-section-title' ? title : null) }
  const place = (childElementCount: number) => ({ childElementCount, closest: () => section }) as unknown as HTMLElement

  it('is the item itself while it shows something', () => {
    const row = place(2)
    expect(highlightedPart(row)).toBe(row)
  })

  it('is the title of the section for a panel that draws nothing', () => {
    expect(highlightedPart(place(0))).toBe(title)
  })
})
