import { type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { DRAWER_WIDTH_EVENT, DRAWER_WIDTH_PROPERTY } from '@/components/UI/settings/drawerRules'
import { MAP_CREDIT_BAND_EVENT } from '@/hooks/useMapCreditBand'
import { useSettingsStore } from '../stores/settingsStore'

type Offset = { x: number; y: number }

/** What limits the panel's offset, all in pixels */
export interface PanelBounds {
  windowWidth: number
  windowHeight: number
  /** Width the settings drawer takes at the right edge, 0 without one beside the scene */
  drawerWidth: number
  /** The stored width, which a narrow free part draws smaller */
  panelWidth: number
  panelHeight: number
  /** Kept clear above the panel: the top bar and the anchor's distance from it */
  topInset: number
  /** Kept clear below the panel */
  bottomInset: number
}

const ANCHOR_INSET_PX = 10

/** Movement, in pixels, that a drag or a resize needs to count on an axis or an edge */
const DRAG_THRESHOLD_PX = 4

/** Narrowest the aircraft panel can be resized to */
const MIN_PANEL_WIDTH = 180

/** Widest the aircraft panel can be resized to */
const MAX_PANEL_WIDTH = 500

/** Space kept between the panel and the edge opposite its anchor. */
const FAR_MARGIN_PX = 10

/** Space between the controls bar and the touch button, as in TouchControls.css. */
const TOUCH_BUTTON_GAP_PX = 9

/** Width between the margins of the part of the window the settings drawer leaves free */
function freeWidth({ windowWidth, drawerWidth }: Pick<PanelBounds, 'windowWidth' | 'drawerWidth'>): number {
  return Math.max(0, windowWidth - drawerWidth - FAR_MARGIN_PX - ANCHOR_INSET_PX)
}

/**
 * The offset nearest to the wanted one that keeps the panel inside the free part of the window.
 *
 * The offset counts inward from the docked corner, so the limits are the same for either dock side.
 *
 * @param offset - The wanted offset from the docked corner
 * @param bounds - The sizes that limit it
 * @returns The offset within the limits, 0 on an axis that has no room for the panel
 */
export function constrainPanelOffset(offset: Offset, bounds: PanelBounds): Offset {
  const { windowHeight, panelHeight, topInset, bottomInset } = bounds
  const maxX = freeWidth(bounds) - drawnPanelWidth(bounds)
  const maxY = Math.max(0, windowHeight - topInset - bottomInset - panelHeight)
  return {
    x: Math.max(0, Math.min(maxX, offset.x)),
    y: Math.max(0, Math.min(maxY, offset.y)),
  }
}

/**
 * The width the panel is drawn at, as its max-width in AircraftPanel.css limits it.
 *
 * @param bounds - The window, the drawer and the panel's stored width
 * @returns The stored width, or what the free part of the window leaves between its margins
 */
export function drawnPanelWidth(bounds: Pick<PanelBounds, 'windowWidth' | 'drawerWidth' | 'panelWidth'>): number {
  return Math.min(bounds.panelWidth, freeWidth(bounds))
}

/** What limits a width resize: the window, the drawer, the stored width and the offset the panel was drawn at */
export interface PanelResizeBounds extends Pick<PanelBounds, 'windowWidth' | 'drawerWidth' | 'panelWidth'> {
  /** Offset the panel was drawn at when the resize began */
  startX: number
}

/**
 * The stored width a resize drag gives the aircraft panel.
 *
 * @param startWidth - The width the panel was drawn at when the drag began
 * @param delta - How far the edge has moved inward since
 * @param bounds - The window, the drawer, the panel's stored width at the start of the drag and its drawn start x
 * @returns The stored width, unchanged for a drag within the threshold, else the resized width within its limits
 */
export function resizedPanelWidth(startWidth: number, delta: number, bounds: PanelResizeBounds): number {
  if (Math.abs(delta) <= DRAG_THRESHOLD_PX) return bounds.panelWidth
  const maxWidth = Math.max(MIN_PANEL_WIDTH, Math.min(MAX_PANEL_WIDTH, freeWidth(bounds) - bounds.startX))
  return Math.max(MIN_PANEL_WIDTH, Math.min(maxWidth, startWidth + delta))
}

/** Where a width resize started: the drawn width and x, and the position stored at the start */
export interface PanelResizeStart {
  /** Width the panel was drawn at when the resize began */
  drawnWidth: number
  /** Offset the panel was drawn at when the resize began */
  drawnX: number
  /** Position stored when the resize began, null where none had been stored */
  wanted: Offset | null
}

/** What a width resize stores: the stored width and position */
export interface PanelResizeResult {
  width: number
  position: Offset | null
}

/**
 * The width and position a width resize stores.
 *
 * Past the threshold the panel keeps its outer edge where it was drawn: the x it was drawn at is stored with the new
 * width, and the stored y is kept. Within the threshold the stored width and position are returned unchanged.
 *
 * @param start - The drawn width and x, and the position stored when the resize began
 * @param delta - How far the grip has moved inward since the resize began
 * @param bounds - The window, the drawer and the stored width at the start of the drag
 * @returns The width and position to store
 */
export function resizedPanel(
  start: PanelResizeStart,
  delta: number,
  bounds: Pick<PanelBounds, 'windowWidth' | 'drawerWidth' | 'panelWidth'>,
): PanelResizeResult {
  if (Math.abs(delta) <= DRAG_THRESHOLD_PX) return { width: bounds.panelWidth, position: start.wanted }
  const width = resizedPanelWidth(start.drawnWidth, delta, { ...bounds, startX: start.drawnX })
  return { width, position: { x: start.drawnX, y: start.wanted?.y ?? 0 } }
}

/** Where a drag started: the position the panel had been given, and the one it was drawn at */
export interface PanelDragStart {
  wanted: Offset
  drawn: Offset
}

/**
 * The position a drag gives the panel.
 *
 * @param start - Where the drag started
 * @param delta - How far the pointer has moved inward and down since
 * @param bounds - The sizes that limit the position
 * @returns The new wanted offset, unchanged on an axis the drag moved within the threshold
 */
export function dragPanelOffset(start: PanelDragStart, delta: Offset, bounds: PanelBounds): Offset {
  const moved = constrainPanelOffset({ x: start.drawn.x + delta.x, y: start.drawn.y + delta.y }, bounds)
  return {
    x: Math.abs(delta.x) <= DRAG_THRESHOLD_PX ? start.wanted.x : moved.x,
    y: Math.abs(delta.y) <= DRAG_THRESHOLD_PX ? start.wanted.y : moved.y,
  }
}

/**
 * Reads a pixel token of the root element.
 *
 * @param name - The custom property's name
 * @param fallback - Returned when the token is not set, not a length or 0
 * @returns The token's value in pixels
 */
export function readPxVar(name: string, fallback: number): number {
  if (typeof document === 'undefined') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function getTopInset(): number {
  return readPxVar('--topbar-h', 48) + ANCHOR_INSET_PX
}

function getBottomInset(): number {
  // The panel also stays above the map credits band and the touch button. This repeats --bottom-clear in
  // global.css, which its max-height uses: a script can get that token as calc() text instead of pixels.
  const band = readPxVar('--map-credits-h', 32)
  const hasTouchButton = document.querySelector('.touch-controls-toggle') !== null
  const touchButton = hasTouchButton ? readPxVar('--touch-toggle-size', 48) + TOUCH_BUTTON_GAP_PX : 0
  return readPxVar('--controls-h', 48) + Math.max(band, touchButton) + ANCHOR_INSET_PX
}

/**
 * Drag-to-reposition for the aircraft panel.
 *
 * - Pointer events with `setPointerCapture` (not mouse-only) so touch works.
 * - Works with a coarse pointer too: a persistent panel position matters on
 *   tablets.
 * - "Offset from anchor" semantics, not "offset from center" — `dockSide`
 *   determines which corner is the anchor; `position.x` is always positive
 *   inward, so flipping `dockSide` mirrors symmetrically without needing
 *   to recompute or reset.
 *
 * Constraint: keeps panel within window bounds minus the topbar/controls
 * insets, the settings drawer and a 10px margin, re-clamping on resize and
 * when the map credits band or the drawer changes size. Clamping changes only
 * where the panel is drawn: the wanted position is kept, so the panel returns
 * to it when there is room again. Only a drag, on the axes it moved, and a
 * width resize, which keeps the panel's outer edge, store a new one.
 *
 * @param panelRef Ref to the panel element — used to read the actual
 *   rendered height (which can differ from `panelHeight` when that is 0).
 */
export function useAircraftPanelDrag(panelRef: RefObject<HTMLDivElement | null>): {
  position: Offset
  isDragging: boolean
  handlers: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void
  }
} {
  const dockSide = useSettingsStore((state) => state.ui.aircraftPanelDockSide)
  const storedPosition = useSettingsStore((state) => state.ui.aircraftPanelPosition)
  const panelWidth = useSettingsStore((state) => state.ui.aircraftPanelWidth)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)

  const [position, setPosition] = useState<Offset>(() => storedPosition ?? { x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const wantedRef = useRef<Offset>(position)
  const dragStartRef = useRef<(PanelDragStart & { px: number; py: number; moved: boolean }) | null>(null)

  const readBounds = useCallback(
    (): PanelBounds => ({
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      drawerWidth: readPxVar(DRAWER_WIDTH_PROPERTY, 0),
      panelWidth,
      panelHeight: panelRef.current?.getBoundingClientRect().height ?? 0,
      topInset: getTopInset(),
      bottomInset: getBottomInset(),
    }),
    [panelRef, panelWidth],
  )

  const redraw = useCallback(() => setPosition(constrainPanelOffset(wantedRef.current, readBounds())), [readBounds])

  useEffect(() => {
    wantedRef.current = storedPosition ?? { x: 0, y: 0 }
    redraw()
  }, [storedPosition, redraw])

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const target = e.target as HTMLElement
      if (target.closest('button, a, input, select, textarea')) return
      e.preventDefault()
      e.stopPropagation()
      setIsDragging(true)
      dragStartRef.current = {
        px: e.clientX,
        py: e.clientY,
        wanted: wantedRef.current,
        drawn: position,
        moved: false,
      }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    [position],
  )

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!dragStartRef.current) return
      const { px, py } = dragStartRef.current
      const dx = e.clientX - px
      const dy = e.clientY - py
      const xDelta = dockSide === 'right' ? -dx : dx
      if (dx === 0 && dy === 0 && !dragStartRef.current.moved) return
      dragStartRef.current.moved = true
      wantedRef.current = dragPanelOffset(dragStartRef.current, { x: xDelta, y: dy }, readBounds())
      redraw()
    },
    [dockSide, readBounds, redraw],
  )

  const endDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!dragStartRef.current) return
      const { moved } = dragStartRef.current
      dragStartRef.current = null
      setIsDragging(false)
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // pointer may already have been released by the browser; ignore
      }
      // A press without a move must not store where the drawer pushed the panel to
      if (moved) updateUISettings({ aircraftPanelPosition: wantedRef.current })
    },
    [updateUISettings],
  )

  useEffect(() => {
    window.addEventListener('resize', redraw)
    // The band and the drawer change after the window's resize event, so that event alone would clamp to old sizes
    window.addEventListener(MAP_CREDIT_BAND_EVENT, redraw)
    window.addEventListener(DRAWER_WIDTH_EVENT, redraw)
    return () => {
      window.removeEventListener('resize', redraw)
      window.removeEventListener(MAP_CREDIT_BAND_EVENT, redraw)
      window.removeEventListener(DRAWER_WIDTH_EVENT, redraw)
    }
  }, [redraw])

  useEffect(() => {
    if (!panelRef.current) return
    const observer = new ResizeObserver(redraw)
    observer.observe(panelRef.current)
    return () => observer.disconnect()
  }, [panelRef, redraw])

  return {
    position,
    isDragging,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
    },
  }
}
