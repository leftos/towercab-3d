import { describe, expect, it } from 'vitest'
import { BROWSER_UNREACHABLE_TEXT, desktopUnreachableText, folderMessage } from '@/services/msfsDetection'

const BOTH_ON = { enableFsltl: true, enableAig: true }

describe('what the view says of the Community folder', () => {
  it('names the folder on the desktop when it is out of reach', () => {
    expect(folderMessage(true, 'E:/Community', BOTH_ON)).toBe(desktopUnreachableText('E:/Community'))
    expect(desktopUnreachableText('E:/Community')).toContain('E:/Community')
  })

  it('names no path in a browser', () => {
    expect(folderMessage(true, null, BOTH_ON)).toBe(BROWSER_UNREACHABLE_TEXT)
    expect(BROWSER_UNREACHABLE_TEXT).not.toMatch(/[/\\]/)
  })

  it.each([
    ['FSLTL', { enableFsltl: true, enableAig: false }],
    ['AIG', { enableFsltl: false, enableAig: true }],
  ])('says it with %s alone switched on', (_case, sources) => {
    expect(folderMessage(true, null, sources)).toBe(BROWSER_UNREACHABLE_TEXT)
  })

  it.each([
    ['on the desktop', 'E:/Community'],
    ['in a browser', null],
  ])('says nothing %s with both sources switched off', (_case, path) => {
    expect(folderMessage(true, path, { enableFsltl: false, enableAig: false })).toBeUndefined()
  })

  it.each([
    ['on the desktop', 'C:/Community'],
    ['in a browser, or with no folder chosen', null],
  ])('says nothing %s while the folder is not out of reach', (_case, path) => {
    expect(folderMessage(false, path, BOTH_ON)).toBeUndefined()
  })
})
