import type { Viewport } from '@/types'
import { MAIN_VIEWPORT_ID } from './viewportHelpers'

/** The viewport state with every inset closed and the main view active. The caller saves the insets first. */
export function mainViewOnly(viewports: Viewport[]): { viewports: Viewport[]; activeViewportId: string } {
  return { viewports: viewports.filter(({ id }) => id === MAIN_VIEWPORT_ID), activeViewportId: MAIN_VIEWPORT_ID }
}
