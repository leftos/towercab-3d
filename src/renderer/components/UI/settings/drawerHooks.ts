import {
  type PointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  DRAWER_FULL_WINDOW_WIDTH,
  DRAWER_WIDTH_EVENT,
  DRAWER_WIDTH_PROPERTY,
  drawerMaxWidth,
  drawerWidth,
  escapeAction,
  type FocusPlace,
} from '@/components/UI/settings/drawerRules'
import type { DrawerView } from '@/components/UI/settings/drawerView'
import { useWindowSize } from '@/hooks/useIsMobileLayout'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useMeasureStore } from '@/stores/measureStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

/** Pixels one arrow key press on the grip changes the width by */
const ARROW_STEP = 16

type DrawerRef = RefObject<HTMLElement | null>

/** Whether an element with the focus owns Escape for itself, such as an inset's rename field or the credit lightbox */
export function ownsEscape(active: Element | null): boolean {
  return active !== null && active.closest('[data-owns-escape]') !== null
}

/** Whether a modal, a typed command or an element that owns Escape has the keyboard, whatever the drawer's focus */
function inputBlockedElsewhere(): boolean {
  const { isCommandInputActive, openModalCount } = useUIFeedbackStore.getState()
  return isCommandInputActive || openModalCount > 0 || ownsEscape(document.activeElement)
}

/** Whether something half done in the scene is cancelled by Escape */
function sceneActionPending(): boolean {
  return (
    useDatablockPositionStore.getState().pendingDirection !== null ||
    useMeasureStore.getState().pendingPoint !== null ||
    useTowerPositioningStore.getState().isActive
  )
}

function focusPlace(drawer: HTMLElement | null): FocusPlace {
  const active = document.activeElement
  return active && drawer?.contains(active) ? 'drawer' : 'elsewhere'
}

/**
 * The row or panel of a registry item within a page.
 *
 * @param page - The element that holds the page
 * @param id - The item's id
 */
export function findItem(page: HTMLElement, id: string): HTMLElement | null {
  return page.querySelector<HTMLElement>(`[data-setting="${id}"], [data-panel-id="${id}"]`)
}

/**
 * What shows where an item stands: the item itself, or its section's title for a panel that draws nothing now.
 *
 * @param item - The item's element, from `findItem`
 */
export function highlightedPart(item: HTMLElement): HTMLElement {
  if (item.childElementCount > 0) return item
  return item.closest('section')?.querySelector<HTMLElement>('.drawer-section-title') ?? item
}

/** How long the row a search result leads to stays highlighted, in milliseconds, as its animation in the stylesheet */
const HIGHLIGHT_MS = 2500

/**
 * Starts a new search at the top, and scrolls to the item a result leads to, which takes the focus and
 * is highlighted for a moment; for a panel that draws nothing now, the title of its section is.
 *
 * @param bodyRef - The element that scrolls the page
 * @param view - What the drawer shows
 */
export function useDrawerPlace(bodyRef: DrawerRef, { query, target }: DrawerView): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new query starts at the top
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [bodyRef, query])

  useLayoutEffect(() => {
    if (target === null || !bodyRef.current) return
    const item = findItem(bodyRef.current, target)
    if (!item) {
      console.warn(`[Settings] Nothing to go to on the page for ${target}`)
      return
    }
    const shown = highlightedPart(item)
    if (shown === item) item.scrollIntoView({ block: 'center' })
    // A sticky title has no place of its own to scroll to, so its section is scrolled to
    else shown.parentElement?.scrollIntoView({ block: 'start' })
    item.focus({ preventScroll: true })
    shown.classList.add('drawer-target')
    const timer = setTimeout(() => shown.classList.remove('drawer-target'), HIGHLIGHT_MS)
    return () => {
      clearTimeout(timer)
      shown.classList.remove('drawer-target')
    }
  }, [bodyRef, target])
}

/** Focuses the rail's current button, or the search field while no category is current */
function focusCurrentCategory(drawer: HTMLElement | null): void {
  const current = drawer?.querySelector<HTMLElement>('.settings-rail [aria-current]')
  const place = current ?? drawer?.querySelector<HTMLElement>('.drawer-search input')
  place?.focus()
}

/**
 * Keeps `isSettingsFocused` true exactly while a control in the drawer has the focus.
 *
 * @param drawerRef - The drawer element, mounted for as long as the drawer is open
 */
export function useDrawerFocus(drawerRef: DrawerRef): void {
  useEffect(() => {
    const drawer = drawerRef.current
    if (!drawer) return

    const setFocused = (focused: boolean) => {
      const { isSettingsFocused, setSettingsFocused } = useUIFeedbackStore.getState()
      if (isSettingsFocused !== focused) setSettingsFocused(focused)
    }
    const isInside = (target: EventTarget | null) => target instanceof Node && drawer.contains(target)
    const handleFocusIn = () => setFocused(true)
    const handleFocusOut = (e: FocusEvent) => setFocused(isInside(e.relatedTarget))
    // Cesium cancels its canvas's pointerdown, so the browser leaves the focus where it was
    const handlePointerDown = (e: globalThis.PointerEvent) => {
      if (isInside(e.target)) return
      const active = document.activeElement
      if (active instanceof HTMLElement && drawer.contains(active)) active.blur()
      setFocused(false)
    }
    // Removing the focused element may send no focusout
    const removals = new MutationObserver(() => {
      if (!drawer.contains(document.activeElement)) setFocused(false)
    })

    drawer.addEventListener('focusin', handleFocusIn)
    drawer.addEventListener('focusout', handleFocusOut)
    window.addEventListener('pointerdown', handlePointerDown, true)
    removals.observe(drawer, { childList: true, subtree: true })
    // The focus may already be inside when this effect runs again
    setFocused(drawer.contains(document.activeElement))
    return () => {
      drawer.removeEventListener('focusin', handleFocusIn)
      drawer.removeEventListener('focusout', handleFocusOut)
      window.removeEventListener('pointerdown', handlePointerDown, true)
      removals.disconnect()
      setFocused(false)
    }
  }, [drawerRef])
}

/**
 * Closes the drawer on a fresh Escape press, unless a modal, a typed command, an element that owns Escape for itself
 * or an unfinished action in the scene has the key. Repeats of a held key are ignored.
 *
 * @param drawerRef - The drawer element
 * @param onClose - Closes the drawer
 */
export function useDrawerEscape(drawerRef: DrawerRef, onClose: () => void): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return
      const focus = focusPlace(drawerRef.current)
      const action = escapeAction({
        inputBlockedElsewhere: inputBlockedElsewhere(),
        sceneActionPending: sceneActionPending(),
        focus,
      })
      if (action === 'ignore') return
      // The camera leaves a prevented Escape alone; popovers and the search still act on it
      e.preventDefault()
      if (action === 'closeAndConsume') e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [drawerRef, onClose])
}

/**
 * Focuses the rail's current button when the settings shortcut is pressed, from outside the drawer
 * (an open request) or inside it, where the global shortcuts are off.
 *
 * @param drawerRef - The drawer element
 */
export function useDrawerShortcut(drawerRef: DrawerRef): void {
  const requested = useUIFeedbackStore((state) => state.settingsOpenRequested)
  const acknowledge = useUIFeedbackStore((state) => state.acknowledgeOpenSettings)

  useEffect(() => {
    if (!requested) return
    focusCurrentCategory(drawerRef.current)
    acknowledge()
  }, [requested, acknowledge, drawerRef])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== ',' || !(e.ctrlKey || e.metaKey)) return
      if (inputBlockedElsewhere() || focusPlace(drawerRef.current) !== 'drawer') return
      e.preventDefault()
      focusCurrentCategory(drawerRef.current)
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [drawerRef])
}

function writeDrawerWidth(value: string | null): void {
  const rootStyle = document.documentElement.style
  if (rootStyle.getPropertyValue(DRAWER_WIDTH_PROPERTY) === (value ?? '')) return
  if (value === null) rootStyle.removeProperty(DRAWER_WIDTH_PROPERTY)
  else rootStyle.setProperty(DRAWER_WIDTH_PROPERTY, value)
  window.dispatchEvent(new Event(DRAWER_WIDTH_EVENT))
}

/**
 * Keeps the --drawer-w token equal to the drawn width while the drawer is open beside the scene.
 *
 * @param width - The width the drawer is drawn at, in pixels
 * @param fillsWindow - Whether the drawer fills the window, where the token keeps its stylesheet value of 0
 */
export function useDrawerWidthToken(width: number, fillsWindow: boolean): void {
  // Before the paint, so that what stands beside the drawer moves in the same frame as its edge
  useLayoutEffect(() => writeDrawerWidth(fillsWindow ? null : `${width}px`), [width, fillsWindow])
  useLayoutEffect(() => () => writeDrawerWidth(null), [])
}

/**
 * The drawer's width and the handlers of the grip that changes it. The width is stored when a drag ends.
 *
 * @returns The width to draw, its upper limit, whether the drawer fills the window, and the grip's handlers
 */
export function useDrawerResize() {
  const { width: windowWidth } = useWindowSize()
  const stored = useSettingsStore((state) => state.ui.settingsDrawerWidth)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  const [dragged, setDragged] = useState<number | null>(null)
  const dragRef = useRef<{ startX: number; startWidth: number; width: number | null } | null>(null)
  const width = drawerWidth(dragged ?? stored, windowWidth)

  const gripHandlers = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      dragRef.current = { startX: e.clientX, startWidth: width, width: null }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const drag = dragRef.current
      if (!drag) return
      drag.width = Math.round(drawerWidth(drag.startWidth + drag.startX - e.clientX, windowWidth))
      setDragged(drag.width)
    },
    // Follows a release and a cancelled pointer alike
    onLostPointerCapture: () => {
      const width = dragRef.current?.width ?? null
      dragRef.current = null
      setDragged(null)
      if (width !== null) updateUISettings({ settingsDrawerWidth: width })
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      const direction = { ArrowLeft: 1, ArrowRight: -1 }[e.key]
      if (!direction) return
      e.preventDefault()
      const next = Math.round(drawerWidth(width + direction * ARROW_STEP, windowWidth))
      updateUISettings({ settingsDrawerWidth: next })
    },
  }

  return {
    width,
    maxWidth: drawerMaxWidth(windowWidth),
    fillsWindow: windowWidth <= DRAWER_FULL_WINDOW_WIDTH,
    gripHandlers,
  }
}
