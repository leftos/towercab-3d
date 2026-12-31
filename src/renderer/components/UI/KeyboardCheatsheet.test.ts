import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import KeyboardCheatsheet, { lendFocus } from '@/components/UI/KeyboardCheatsheet'

const plain = (markup: string) => markup.replace(/<[^>]*>/g, '')

/** The rows of one section of the open sheet: the keys, and what they do */
function rowsOf(title: string): [string, string][] {
  const markup = renderToStaticMarkup(createElement(KeyboardCheatsheet, { isOpen: true, onClose: vi.fn() }))
  const section = markup.split('<section').find((part) => part.includes(`>${title}</h3>`)) ?? ''
  return [...section.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, row]) => [
    [...row.matchAll(/<kbd[^>]*>(.*?)<\/kbd>/g)].map(([, key]) => key).join(' '),
    plain(row.slice(row.indexOf('kbd-cheatsheet-label'))).replace(/^[^>]*>/, ''),
  ])
}

describe('the camera keys on the sheet', () => {
  const camera = rowsOf('Camera')

  it('say that Q and E move the camera down and up', () => {
    expect(camera).toContainEqual(['Q E', 'Move camera down / up — 3D view, not in orbit mode'])
  })

  it('have the zoom keys', () => {
    expect(camera).toContainEqual(['= -', 'Zoom in / out — altitude in top-down view, distance in orbit mode'])
  })

  it('have one line for the binoculars', () => {
    expect(camera.filter(([keys]) => keys === 'B')).toHaveLength(1)
  })

  it('have no line for Z and C, which do nothing', () => {
    expect(camera.filter(([keys]) => /\b[ZC]\b/.test(keys))).toEqual([])
  })
})

it('has the one-finger drag before the two-finger twist', () => {
  const keys = rowsOf('Touch').map(([key]) => key)

  expect(keys).toContain('One-finger drag')
  expect(keys.indexOf('One-finger drag')).toBe(keys.indexOf('Two-finger twist') - 1)
})

describe('the focus while the sheet is open', () => {
  const element = (isConnected: boolean) => ({ isConnected, focus: vi.fn() })
  const lend = (opener: object | null, field: object) => lendFocus(opener as HTMLElement | null, field as HTMLElement)

  it('goes to the search field, and back to the opener once it closes', () => {
    const [opener, field] = [element(true), element(true)]
    const giveBack = lend(opener, field)
    expect(field.focus).toHaveBeenCalledOnce()
    expect(opener.focus).not.toHaveBeenCalled()
    giveBack()
    expect(opener.focus).toHaveBeenCalledOnce()
  })

  it('stays where it is when the opener left the page', () => {
    const opener = element(false)
    lend(opener, element(true))()
    expect(opener.focus).not.toHaveBeenCalled()
  })

  it('has nowhere to go back to when nothing had it', () => {
    expect(() => lend(null, element(true))()).not.toThrow()
  })
})
