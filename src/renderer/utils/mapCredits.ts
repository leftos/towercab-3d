import type { CreditDisplay } from 'cesium'

/** A credit line the app always shows, whatever the viewer rendered. */
export interface FixedMapCredit {
  /** Text shown to the user. */
  text: string
  /** Page the text links to. */
  href: string
}

/** One entry of the map data credit list shown on the About page. */
export type MapCreditEntry =
  | { kind: 'fixed'; text: string; href: string }
  | { kind: 'text'; text: string }
  | { kind: 'cesium'; html: string; text: string }

/**
 * Credit lines the app always shows, in display order.
 *
 * Fixed entries are data so a new map source adds one entry here instead of changing the About page;
 * the sources of the building-type lookup arrive through its index instead.
 */
export const FIXED_MAP_CREDITS: readonly FixedMapCredit[] = [
  { text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
  {
    text: 'Building types, lakes and rivers near airports are derived from OpenStreetMap and are available under the ODbL.',
    href: 'https://opendatacommons.org/licenses/odbl/1-0/',
  },
  {
    text:
      'Some runway heights are derived from the Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and ' +
      '© Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; ' +
      'all rights reserved.',
    href: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
  },
  {
    text: 'Taxiways and aprons are derived from the airport data of X-Plane, under the GNU GPL.',
    href: 'https://developer.x-plane.com/article/airport-data-apt-dat-12-00-file-format-specification/',
  },
]

/** Credit lines for the stars drawn at night, which are no map data, in display order. */
export const STAR_CREDITS: readonly FixedMapCredit[] = [
  {
    text:
      'Star data: subset of the HYG Database v4.4 by David Nash (astronexus). ' +
      'Changes: filtered by magnitude, columns reduced, positions advanced for proper motion.',
    href: 'https://codeberg.org/astronexus/hyg',
  },
  { text: 'The star data is licensed CC BY-SA 4.0.', href: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { text: 'Contains Hipparcos data, Credit: ESA.', href: 'https://www.cosmos.esa.int/web/hipparcos/catalogues' },
]

/**
 * Picks the credit container a viewer passes to Cesium.
 *
 * The main viewer shows Cesium's own credit display as a strip in its bottom-right corner, so it passes
 * no container and Cesium uses its `.cesium-viewer-bottom`. An inset's credits stay hidden in a
 * detached div: the main view's strip covers what it shows.
 *
 * @param isInset whether the viewer is an inset viewport.
 * @param doc the document that creates the detached div; tests pass a stand-in.
 * @returns undefined for the main viewer, or a new div attached nowhere for an inset.
 */
export function creditContainerFor(isInset: boolean, doc: Pick<Document, 'createElement'>): HTMLElement | undefined {
  return isInset ? doc.createElement('div') : undefined
}

/** The parts of a click a credit link handler reads: React's and the DOM's click events both fit. */
export interface CreditLinkClick {
  target: EventTarget | null
  preventDefault(): void
  stopPropagation(): void
}

/** The credit areas of Cesium's credit display: the on-screen strip and the "Data attribution" lightbox. */
const MAP_CREDIT_AREAS = '.cesium-widget-credits, .cesium-credit-lightbox'

/** Returns the click's target as something with closest(), or null when it has none. */
function clickTarget(event: CreditLinkClick): Element | null {
  const target = event.target as Element | null
  return typeof target?.closest === 'function' ? target : null
}

/**
 * Opens a clicked credit link through the given opener instead of letting the webview follow it.
 *
 * The shell plugin's click listener on the page body opens every `a[target="_blank"]` with a web address and
 * never checks whether the click was already handled, so a desktop click would open the link twice. The
 * app's handlers run below the body's, so stopping propagation keeps the click from reaching the plugin.
 *
 * @param event the click; its default is prevented and its propagation stopped only when a link is opened.
 * @param open opens a URL: `shellApi.openExternal`, the system browser on the desktop app and a new tab in a
 *   remote browser.
 */
export function openCreditLink(event: CreditLinkClick, open: (href: string) => unknown): void {
  const anchor = clickTarget(event)?.closest('a[href]') as HTMLAnchorElement | null | undefined
  const href = anchor?.href
  if (typeof href !== 'string' || !(href.startsWith('http://') || href.startsWith('https://'))) return

  event.preventDefault()
  event.stopPropagation()
  void open(href)
}

/**
 * Opens a link clicked in the viewer's credit strip or lightbox through the given opener; other clicks in the
 * viewer are left alone.
 *
 * @param event a click anywhere in the viewer container.
 * @param open opens a URL, as for openCreditLink.
 */
export function openMapCreditLink(event: CreditLinkClick, open: (href: string) => unknown): void {
  if (!clickTarget(event)?.closest(MAP_CREDIT_AREAS)) return
  openCreditLink(event, open)
}

/** The private CreditDisplay elements of the "Data attribution" lightbox, typed loosely: Cesium may change them. */
interface CreditDisplayLightboxInternals {
  _lightbox?: unknown
  _expandLink?: unknown
}

/** Whether a private CreditDisplay field still holds an element that takes listeners. */
function isListenable(value: unknown): value is HTMLElement {
  return typeof (value as HTMLElement | undefined)?.addEventListener === 'function'
}

/**
 * Keeps the "Data attribution" lightbox's keys to itself.
 *
 * The overlay takes focus (tabIndex -1), so after a click on plain lightbox text Escape still lands on it:
 * Cesium's own handler closes the lightbox and Escape stops there, so it never reaches the camera's Escape
 * (stop following). When the lightbox closes on a click or Escape, Cesium moves focus back to the
 * "Data attribution" link, where a later Enter or Space (typing a command) would reopen it; that one
 * restored focus is dropped. Focus tabbed onto the link, from another element or from none, is kept.
 *
 * @param display the main viewer's credit display. When Cesium no longer has the private elements this
 *   reads, or they are not elements, it logs a warning and guards nothing.
 */
export function guardCreditLightbox(display: CreditDisplay): void {
  const { _lightbox: overlay, _expandLink: expandLink } = display as unknown as CreditDisplayLightboxInternals
  if (!isListenable(overlay) || !isListenable(expandLink)) {
    console.warn(
      'Cesium CreditDisplay lightbox elements are missing; its keys are not guarded (Cesium version changed?)',
    )
    return
  }

  overlay.tabIndex = -1
  // The lightbox owns Escape for itself while it has the focus
  overlay.setAttribute('data-owns-escape', '')
  // Set while a click or Escape on the lightbox is being handled, the only times Cesium closes it and
  // restores focus; cleared by the blur it causes, or after the event when it closed nothing.
  let closing = false
  const markClosing = () => {
    closing = true
    setTimeout(() => {
      closing = false
    }, 0)
  }

  overlay.addEventListener('click', markClosing, { capture: true })
  overlay.addEventListener(
    'keydown',
    (event: KeyboardEvent) => {
      if (event.key === 'Escape') markClosing()
    },
    { capture: true },
  )
  overlay.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape') event.stopPropagation()
  })
  expandLink.addEventListener('focus', () => {
    if (!closing) return
    closing = false
    expandLink.blur()
  })
}

/** One entry of a credit list, in Cesium's own CreditDisplayElement shape. */
interface CreditDisplayEntry {
  credit?: { html?: unknown }
  count?: number
}

/** The private CreditDisplay state that holds the credits of the last rendered frame. */
interface CreditDisplayCurrentFrameCredits {
  screenCredits?: { values?: readonly CreditDisplayEntry[] }
  lightboxCredits?: { values?: readonly CreditDisplayEntry[] }
}

interface CreditDisplayInternals {
  _currentFrameCredits?: CreditDisplayCurrentFrameCredits
}

/** The main viewer's credit display, or null while no viewer is registered. */
let creditSource: CreditDisplay | null = null

/**
 * Registers the display whose last frame's credits the About page reads, or clears it with null.
 *
 * Only the main viewer registers: insets show the same terrain and imagery.
 *
 * @param display the main viewer's credit display, or null when its viewer is gone.
 */
export function setMapCreditSource(display: CreditDisplay | null): void {
  creditSource = display
}

/**
 * Reads the html of every credit the registered display collected in its last rendered frame.
 *
 * @returns the screen credits' html followed by the lightbox credits' html, or an empty array when
 *   no display is registered.
 * @throws {Error} when the display's frame credits are missing, which means Cesium changed the
 *   private internals this module reads.
 */
export function readCesiumCreditHtml(): string[] {
  if (!creditSource) return []

  const frameCredits = (creditSource as unknown as CreditDisplayInternals)._currentFrameCredits
  const screenCredits = frameCredits?.screenCredits?.values
  const lightboxCredits = frameCredits?.lightboxCredits?.values
  if (!screenCredits || !lightboxCredits) {
    throw new Error(
      'Cesium CreditDisplay._currentFrameCredits is missing; map credits cannot be read (Cesium version changed?)',
    )
  }

  return [...screenCredits, ...lightboxCredits].map((entry) => {
    const html = entry?.credit?.html
    if (typeof html !== 'string') {
      throw new Error('Cesium credit entry has no html; map credits cannot be read (Cesium version changed?)')
    }
    return html
  })
}

/** Collapses whitespace, trims and lower-cases a credit text into its de-duplication key. */
function creditKey(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Adds an entry under its key unless an earlier one already took that key. */
function pushUnique(entries: MapCreditEntry[], seen: Set<string>, key: string, entry: MapCreditEntry): void {
  if (seen.has(key)) return
  seen.add(key)
  entries.push(entry)
}

/**
 * Merges the app's fixed credit lines, the building-type lookup's lines and the credits Cesium
 * collected, dropping duplicates.
 *
 * @param fixed the app's own credit lines, shown first in their own order.
 * @param dataLines credit lines from the building-type lookup's index, shown after the fixed lines;
 *   blank lines are dropped.
 * @param cesiumHtml the html of each collected Cesium credit, in the order read.
 * @param toText extracts a credit's text from its html.
 * @returns the fixed entries, then the text entries, then the Cesium entries. The first occurrence
 *   of a duplicate wins, and a Cesium credit with no text is kept only when its html holds an image,
 *   keyed by that html.
 */
export function buildMapCreditList(
  fixed: readonly FixedMapCredit[],
  dataLines: readonly string[],
  cesiumHtml: readonly string[],
  toText: (html: string) => string,
): MapCreditEntry[] {
  const entries: MapCreditEntry[] = []
  const seen = new Set<string>()

  for (const credit of fixed) {
    pushUnique(entries, seen, creditKey(credit.text), { kind: 'fixed', text: credit.text, href: credit.href })
  }

  for (const line of dataLines) {
    const key = creditKey(line)
    if (key === '') continue
    pushUnique(entries, seen, key, { kind: 'text', text: line })
  }

  for (const html of cesiumHtml) {
    const text = toText(html)
    const isLogoCredit = text.trim() === '' && html.includes('<img')
    if (text.trim() === '' && !isLogoCredit) continue

    const key = isLogoCredit ? html : creditKey(text)
    pushUnique(entries, seen, key, { kind: 'cesium', html, text })
  }

  return entries
}
