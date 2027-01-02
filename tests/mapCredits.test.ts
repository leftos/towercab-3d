import { AssociativeArray, Credit, CreditDisplay } from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import {
  buildMapCreditList,
  creditContainerFor,
  FIXED_MAP_CREDITS,
  guardCreditLightbox,
  openCreditLink,
  openMapCreditLink,
  readCesiumCreditHtml,
  setMapCreditSource,
} from '../src/renderer/utils/mapCredits'

/** Stands in for the DOMParser-based text extraction the About page passes in. */
function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '')
}

function fakeDisplay(frameCredits: unknown): CreditDisplay {
  return { _currentFrameCredits: frameCredits } as unknown as CreditDisplay
}

/** A stand-in for a rendered display, whose lists Cesium's own addCreditToNextFrame fills. */
function emptyDisplay(): CreditDisplay {
  return {
    _currentFrameCredits: { screenCredits: new AssociativeArray(), lightboxCredits: new AssociativeArray() },
    _creditDisplayElementPool: [],
    _creditDisplayElementPoolIndex: 0,
  } as unknown as CreditDisplay
}

describe('buildMapCreditList', () => {
  it('fixed lines come first and keep their order', () => {
    const fixed = [
      { text: 'First source', href: 'https://first.example/copyright' },
      { text: 'Second source', href: 'https://second.example/copyright' },
    ]

    const list = buildMapCreditList(fixed, [], ['<a href="https://third.example">Third source</a>'], stripTags)

    expect(list).toEqual([
      { kind: 'fixed', text: 'First source', href: 'https://first.example/copyright' },
      { kind: 'fixed', text: 'Second source', href: 'https://second.example/copyright' },
      { kind: 'cesium', html: '<a href="https://third.example">Third source</a>', text: 'Third source' },
    ])
  })

  it('a Cesium credit with the same text as a fixed line is dropped', () => {
    const list = buildMapCreditList(FIXED_MAP_CREDITS, [], ['© OpenStreetMap contributors'], stripTags)

    expect(list).toEqual([
      { kind: 'fixed', text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
      {
        kind: 'fixed',
        text: 'Building types, lakes and rivers near airports are derived from OpenStreetMap and are available under the ODbL.',
        href: 'https://opendatacommons.org/licenses/odbl/1-0/',
      },
      {
        kind: 'fixed',
        text:
          'Some runway heights are derived from the Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and ' +
          '© Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; ' +
          'all rights reserved.',
        href: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
      },
      {
        kind: 'fixed',
        text: 'Taxiways and aprons are derived from the airport data of X-Plane, under the GNU GPL.',
        href: 'https://developer.x-plane.com/article/airport-data-apt-dat-12-00-file-format-specification/',
      },
    ])
  })

  it('duplicates differing only in case and whitespace collapse to the first', () => {
    const list = buildMapCreditList([], [], ['<a>Bing  Maps</a>', '<a>  bing\tmaps </a>'], stripTags)

    expect(list).toEqual([{ kind: 'cesium', html: '<a>Bing  Maps</a>', text: 'Bing  Maps' }])
  })

  it('an image-only Cesium credit is kept, keyed by its html', () => {
    const logo = '<a href="https://www.bing.com/maps"><img src="bing-logo.png" alt="Bing"></a>'
    const otherLogo = '<a href="https://www.google.com/maps"><img src="google-logo.png" alt="Google"></a>'

    const list = buildMapCreditList([], [], [logo, logo, otherLogo], stripTags)

    expect(list).toEqual([
      { kind: 'cesium', html: logo, text: '' },
      { kind: 'cesium', html: otherLogo, text: '' },
    ])
  })

  it('an empty text-only Cesium credit is dropped', () => {
    const list = buildMapCreditList([], [], ['<a href="https://example.com"></a>', '   '], stripTags)

    expect(list).toEqual([])
  })

  it('data lines come after the fixed lines and before the Cesium credits', () => {
    const fixed = [{ text: 'First source', href: 'https://first.example/copyright' }]
    const dataLines = [
      'Data from Meta. Available under CDLA Permissive 2.0.',
      'Data from AllThePlaces. Available under CC0 1.0.',
    ]

    const list = buildMapCreditList(fixed, dataLines, ['<a href="https://third.example">Third source</a>'], stripTags)

    expect(list).toEqual([
      { kind: 'fixed', text: 'First source', href: 'https://first.example/copyright' },
      { kind: 'text', text: 'Data from Meta. Available under CDLA Permissive 2.0.' },
      { kind: 'text', text: 'Data from AllThePlaces. Available under CC0 1.0.' },
      { kind: 'cesium', html: '<a href="https://third.example">Third source</a>', text: 'Third source' },
    ])
  })

  it('a data line matching a fixed line in other case is dropped', () => {
    const list = buildMapCreditList(FIXED_MAP_CREDITS, ['  © openstreetmap   CONTRIBUTORS '], [], stripTags)

    expect(list).toEqual([
      { kind: 'fixed', text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
      {
        kind: 'fixed',
        text: 'Building types, lakes and rivers near airports are derived from OpenStreetMap and are available under the ODbL.',
        href: 'https://opendatacommons.org/licenses/odbl/1-0/',
      },
      {
        kind: 'fixed',
        text:
          'Some runway heights are derived from the Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and ' +
          '© Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; ' +
          'all rights reserved.',
        href: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
      },
      {
        kind: 'fixed',
        text: 'Taxiways and aprons are derived from the airport data of X-Plane, under the GNU GPL.',
        href: 'https://developer.x-plane.com/article/airport-data-apt-dat-12-00-file-format-specification/',
      },
    ])
  })

  it('a Cesium credit matching a data line is dropped', () => {
    const list = buildMapCreditList([], ['Data from Meta.'], ['<a>data from meta.</a>'], stripTags)

    expect(list).toEqual([{ kind: 'text', text: 'Data from Meta.' }])
  })

  it('blank data lines are dropped', () => {
    const list = buildMapCreditList([], ['', '   ', 'Data from Meta.', '\t\n'], [], stripTags)

    expect(list).toEqual([{ kind: 'text', text: 'Data from Meta.' }])
  })

  it('no data lines gives the fixed and Cesium credits', () => {
    const list = buildMapCreditList(
      FIXED_MAP_CREDITS,
      [],
      ['<a href="https://third.example">Third source</a>'],
      stripTags,
    )

    expect(list).toEqual([
      { kind: 'fixed', text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
      {
        kind: 'fixed',
        text: 'Building types, lakes and rivers near airports are derived from OpenStreetMap and are available under the ODbL.',
        href: 'https://opendatacommons.org/licenses/odbl/1-0/',
      },
      {
        kind: 'fixed',
        text:
          'Some runway heights are derived from the Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and ' +
          '© Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; ' +
          'all rights reserved.',
        href: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
      },
      {
        kind: 'fixed',
        text: 'Taxiways and aprons are derived from the airport data of X-Plane, under the GNU GPL.',
        href: 'https://developer.x-plane.com/article/airport-data-apt-dat-12-00-file-format-specification/',
      },
      { kind: 'cesium', html: '<a href="https://third.example">Third source</a>', text: 'Third source' },
    ])
  })
})

describe('readCesiumCreditHtml', () => {
  it('readCesiumCreditHtml returns [] with no source and reads both lists from a registered display', () => {
    setMapCreditSource(null)
    expect(readCesiumCreditHtml()).toEqual([])

    const display = emptyDisplay()
    CreditDisplay.prototype.addCreditToNextFrame.call(display, new Credit('<a>Screen credit</a>', true))
    CreditDisplay.prototype.addCreditToNextFrame.call(display, new Credit('<a>Lightbox credit</a>', false))
    setMapCreditSource(display)

    expect(readCesiumCreditHtml()).toEqual(['<a>Screen credit</a>', '<a>Lightbox credit</a>'])

    setMapCreditSource(null)
    expect(readCesiumCreditHtml()).toEqual([])
  })

  it('readCesiumCreditHtml throws a named error when _currentFrameCredits is missing', () => {
    setMapCreditSource(fakeDisplay(undefined))

    expect(() => readCesiumCreditHtml()).toThrow(
      'Cesium CreditDisplay._currentFrameCredits is missing; map credits cannot be read (Cesium version changed?)',
    )
  })

  it('readCesiumCreditHtml throws a named error when a credit entry has no html', () => {
    const display = emptyDisplay() as unknown as {
      _currentFrameCredits: { screenCredits: AssociativeArray; lightboxCredits: AssociativeArray }
    }
    display._currentFrameCredits.screenCredits.values.push({ credit: {}, count: 1 })

    setMapCreditSource(display as unknown as CreditDisplay)

    expect(() => readCesiumCreditHtml()).toThrow(
      'Cesium credit entry has no html; map credits cannot be read (Cesium version changed?)',
    )
  })
})

/** A document stand-in for the node test environment that records the elements it creates. */
function recordingDocument(): { doc: Pick<Document, 'createElement'>; created: HTMLElement[] } {
  const created: HTMLElement[] = []
  const doc = {
    createElement: (tagName: string) => {
      const element = { tagName: tagName.toUpperCase(), parentNode: null } as unknown as HTMLElement
      created.push(element)
      return element
    },
  } as Pick<Document, 'createElement'>
  return { doc, created }
}

describe('creditContainerFor', () => {
  it('the main viewer gets undefined, so Cesium shows its own credit container', () => {
    const { doc, created } = recordingDocument()

    expect(creditContainerFor(false, doc)).toBeUndefined()
    expect(created).toEqual([])
  })

  it('an inset gets a new detached div, so its credits stay hidden', () => {
    const { doc, created } = recordingDocument()

    const container = creditContainerFor(true, doc)

    expect(created).toHaveLength(1)
    expect(container).toBe(created[0])
    expect(container?.tagName).toBe('DIV')
  })
})

/** A click whose target answers closest() from a selector table, as a DOM element would. */
function clickOn(closest: Record<string, unknown>) {
  const target = { closest: (selector: string) => closest[selector] ?? null }
  return {
    target: target as unknown as EventTarget,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }
}

const CREDIT_AREAS = '.cesium-widget-credits, .cesium-credit-lightbox'

describe('openCreditLink', () => {
  it('an http link opens through the given opener and its default is prevented', () => {
    const open = vi.fn()
    const click = clickOn({ 'a[href]': { href: 'https://www.openstreetmap.org/copyright' } })

    openCreditLink(click, open)

    expect(open).toHaveBeenCalledWith('https://www.openstreetmap.org/copyright')
    expect(click.preventDefault).toHaveBeenCalled()
    expect(click.stopPropagation).toHaveBeenCalled()
  })

  it('a non-http link and a click outside any link are left alone', () => {
    const open = vi.fn()
    const mailto = clickOn({ 'a[href]': { href: 'mailto:someone@example.com' } })
    const plain = clickOn({})

    openCreditLink(mailto, open)
    openCreditLink(plain, open)

    expect(open).not.toHaveBeenCalled()
    expect(mailto.preventDefault).not.toHaveBeenCalled()
    expect(mailto.stopPropagation).not.toHaveBeenCalled()
    expect(plain.preventDefault).not.toHaveBeenCalled()
    expect(plain.stopPropagation).not.toHaveBeenCalled()
  })
})

describe('openMapCreditLink', () => {
  it('a link inside the credit strip or the lightbox opens through the given opener', () => {
    const open = vi.fn()
    const click = clickOn({ 'a[href]': { href: 'https://cesium.com/' }, [CREDIT_AREAS]: {} })

    openMapCreditLink(click, open)

    expect(open).toHaveBeenCalledWith('https://cesium.com/')
    expect(click.preventDefault).toHaveBeenCalled()
  })

  it('a link elsewhere in the viewer is left alone', () => {
    const open = vi.fn()
    const click = clickOn({ 'a[href]': { href: 'https://example.com/' } })

    openMapCreditLink(click, open)

    expect(open).not.toHaveBeenCalled()
    expect(click.preventDefault).not.toHaveBeenCalled()
  })
})

/** A stand-in element that records its listeners (capture ones under "<type>:capture") and answers contains(). */
function fakeElement(inside?: unknown) {
  const listeners: Record<string, (event: unknown) => void> = {}
  return {
    listeners,
    tabIndex: 0,
    addEventListener: (type: string, listener: (event: unknown) => void, options?: boolean | { capture?: boolean }) => {
      const capture = options === true || (typeof options === 'object' && options.capture === true)
      listeners[capture ? `${type}:capture` : type] = listener
    },
    contains: (node: unknown) => node !== null && node === inside,
    blur: vi.fn(),
    setAttribute: vi.fn(),
  }
}

describe('guardCreditLightbox', () => {
  function guarded() {
    const closeButton = {}
    const overlay = fakeElement(closeButton)
    const expandLink = fakeElement()
    guardCreditLightbox({ _lightbox: overlay, _expandLink: expandLink } as unknown as CreditDisplay)
    return { closeButton, overlay, expandLink }
  }

  it('the overlay takes focus from clicks on plain lightbox text', () => {
    const { overlay } = guarded()

    expect(overlay.tabIndex).toBe(-1)
  })

  it('the overlay is marked as the owner of Escape, so the settings drawer leaves the key to it', () => {
    const { overlay } = guarded()

    expect(overlay.setAttribute).toHaveBeenCalledWith('data-owns-escape', '')
  })

  it('Escape inside the lightbox does not propagate past it; other keys do', () => {
    const { overlay } = guarded()
    const escape = { key: 'Escape', stopPropagation: vi.fn() }
    const enter = { key: 'Enter', stopPropagation: vi.fn() }

    overlay.listeners.keydown(escape)
    overlay.listeners.keydown(enter)

    expect(escape.stopPropagation).toHaveBeenCalled()
    expect(enter.stopPropagation).not.toHaveBeenCalled()
  })

  it('focus Cesium restores to "Data attribution" as the lightbox closes is dropped, once', () => {
    const { closeButton, overlay, expandLink } = guarded()

    overlay.listeners['click:capture']({})
    expandLink.listeners.focus({ relatedTarget: closeButton })
    expect(expandLink.blur).toHaveBeenCalledTimes(1)

    overlay.listeners['keydown:capture']({ key: 'Escape' })
    expandLink.listeners.focus({ relatedTarget: closeButton })
    expect(expandLink.blur).toHaveBeenCalledTimes(2)

    expandLink.listeners.focus({ relatedTarget: closeButton })
    expect(expandLink.blur).toHaveBeenCalledTimes(2)
  })

  it('focus tabbed onto "Data attribution", from another element or from none, is kept', () => {
    const { overlay, expandLink } = guarded()

    expandLink.listeners.focus({ relatedTarget: {} })
    expandLink.listeners.focus({ relatedTarget: null })
    overlay.listeners['keydown:capture']({ key: 'Tab' })
    expandLink.listeners.focus({ relatedTarget: null })

    expect(expandLink.blur).not.toHaveBeenCalled()
  })

  it('a click inside the lightbox that does not close it leaves no flag behind', () => {
    vi.useFakeTimers()
    try {
      const { overlay, expandLink } = guarded()

      overlay.listeners['click:capture']({})
      vi.runAllTimers()
      expandLink.listeners.focus({ relatedTarget: null })

      expect(expandLink.blur).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('missing private elements, or ones of another type, log a warning and guard nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(() => guardCreditLightbox({} as unknown as CreditDisplay)).not.toThrow()
      expect(() =>
        guardCreditLightbox({ _lightbox: {}, _expandLink: 'link' } as unknown as CreditDisplay),
      ).not.toThrow()

      expect(warn).toHaveBeenCalledTimes(2)
      expect(warn).toHaveBeenCalledWith(
        'Cesium CreditDisplay lightbox elements are missing; its keys are not guarded (Cesium version changed?)',
      )
    } finally {
      warn.mockRestore()
    }
  })
})
