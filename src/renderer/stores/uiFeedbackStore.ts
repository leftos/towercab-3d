import { create } from 'zustand'

/** How a feedback toast reads: green success, red error, or accent-coloured information */
export type FeedbackType = 'success' | 'error' | 'info'

/** How long a feedback toast stays up unless the call says otherwise */
const DEFAULT_FEEDBACK_MS = 2000

/** The outcome of a settings import or export, shown on the General page */
export interface SettingsTransferMessage {
  kind: 'success' | 'error'
  text: string
}

/** The settings panels that open a replay or diagnostic file */
export type FileImportPanel = 'replay' | 'diagnostic'

const NO_IMPORT_MESSAGES: Record<FileImportPanel, string | null> = { replay: null, diagnostic: null }

/** A screen opened from the controls bar */
export type BarScreen = 'settings' | 'mods'

interface UIFeedbackStore {
  feedback: { message: string; type: FeedbackType } | null
  /** Show a toast for `durationMs` (2 s when omitted), replacing any toast still up */
  showFeedback: (message: string, type: FeedbackType, durationMs?: number) => void
  clearFeedback: () => void
  // When true, keyboard input should be blocked from camera controls etc.
  isCommandInputActive: boolean
  setCommandInputActive: (active: boolean) => void
  // Track open modals - when > 0, keyboard input should be blocked
  openModalCount: number
  pushModal: () => void
  popModal: () => void
  // True while a control in the settings drawer has the focus: its keys are not camera keys
  isSettingsFocused: boolean
  setSettingsFocused: (focused: boolean) => void
  // Helper to check if any input-blocking UI is active
  isInputBlocked: () => boolean
  // Debug overlay visibility (accessible from touch controls)
  showPerformanceHUD: boolean
  setShowPerformanceHUD: (show: boolean) => void
  togglePerformanceHUD: () => void
  showModelMatchingModal: boolean
  setShowModelMatchingModal: (show: boolean) => void
  toggleModelMatchingModal: () => void
  showTimelineDebugModal: boolean
  setShowTimelineDebugModal: (show: boolean) => void
  toggleTimelineDebugModal: () => void
  // Terrain cache clear request (handled by CesiumViewer)
  clearTerrainCacheRequested: boolean
  requestClearTerrainCache: () => void
  acknowledgeClearTerrainCache: () => void
  /** The screen of the controls bar that is open; one place for both, so opening one closes the other */
  barScreen: BarScreen | null
  openBarScreen: (screen: BarScreen) => void
  closeBarScreen: () => void
  /** Closes Settings when it is open, else opens it */
  toggleBarSettings: () => void
  // Settings drawer open request: ControlsBar opens the drawer, which takes the focus and acknowledges
  settingsOpenRequested: boolean
  requestOpenSettings: () => void
  acknowledgeOpenSettings: () => void
  // Keyboard cheatsheet open request: App opens the sheet and acknowledges
  cheatsheetOpenRequested: boolean
  requestOpenCheatsheet: () => void
  acknowledgeOpenCheatsheet: () => void
  // Settings import/export: the General page asks, ControlsBar opens the modal and reports the outcome
  settingsTransferRequested: 'import' | 'export' | null
  requestSettingsTransfer: (which: 'import' | 'export') => void
  acknowledgeSettingsTransfer: () => void
  settingsTransferMessage: SettingsTransferMessage | null
  showSettingsTransferMessage: (message: SettingsTransferMessage | null) => void
  // Why each panel's last picked file could not be used; kept here since the panel may be gone once the file is read
  fileImportMessages: Record<FileImportPanel, string | null>
  showFileImportMessage: (panel: FileImportPanel, message: string | null) => void
  clearFileImportMessages: () => void
}

let feedbackTimeout: ReturnType<typeof setTimeout> | null = null

export const useUIFeedbackStore = create<UIFeedbackStore>((set, get) => ({
  feedback: null,
  showFeedback: (message, type, durationMs = DEFAULT_FEEDBACK_MS) => {
    if (feedbackTimeout) clearTimeout(feedbackTimeout)
    set({ feedback: { message, type } })
    feedbackTimeout = setTimeout(() => set({ feedback: null }), durationMs)
  },
  clearFeedback: () => {
    if (feedbackTimeout) clearTimeout(feedbackTimeout)
    set({ feedback: null })
  },
  isCommandInputActive: false,
  setCommandInputActive: (active) => set({ isCommandInputActive: active }),
  openModalCount: 0,
  pushModal: () => set((state) => ({ openModalCount: state.openModalCount + 1 })),
  popModal: () => set((state) => ({ openModalCount: Math.max(0, state.openModalCount - 1) })),
  isSettingsFocused: false,
  setSettingsFocused: (focused) => set({ isSettingsFocused: focused }),
  isInputBlocked: () => {
    const state = get()
    return state.isCommandInputActive || state.openModalCount > 0 || state.isSettingsFocused
  },
  // Debug overlays
  showPerformanceHUD: false,
  setShowPerformanceHUD: (show) => set({ showPerformanceHUD: show }),
  togglePerformanceHUD: () => set((state) => ({ showPerformanceHUD: !state.showPerformanceHUD })),
  showModelMatchingModal: false,
  setShowModelMatchingModal: (show) => set({ showModelMatchingModal: show }),
  toggleModelMatchingModal: () => set((state) => ({ showModelMatchingModal: !state.showModelMatchingModal })),
  showTimelineDebugModal: false,
  setShowTimelineDebugModal: (show) => set({ showTimelineDebugModal: show }),
  toggleTimelineDebugModal: () => set((state) => ({ showTimelineDebugModal: !state.showTimelineDebugModal })),
  // Terrain cache clear
  clearTerrainCacheRequested: false,
  requestClearTerrainCache: () => set({ clearTerrainCacheRequested: true }),
  acknowledgeClearTerrainCache: () => set({ clearTerrainCacheRequested: false }),
  barScreen: null,
  openBarScreen: (screen) => set({ barScreen: screen }),
  closeBarScreen: () => set({ barScreen: null }),
  toggleBarSettings: () => set((state) => ({ barScreen: state.barScreen === 'settings' ? null : 'settings' })),
  // Settings drawer open request
  settingsOpenRequested: false,
  requestOpenSettings: () => set({ settingsOpenRequested: true }),
  acknowledgeOpenSettings: () => set({ settingsOpenRequested: false }),
  // Keyboard cheatsheet open request
  cheatsheetOpenRequested: false,
  requestOpenCheatsheet: () => set({ cheatsheetOpenRequested: true }),
  acknowledgeOpenCheatsheet: () => set({ cheatsheetOpenRequested: false }),
  // Settings import/export requests and their outcome
  settingsTransferRequested: null,
  requestSettingsTransfer: (which) => set({ settingsTransferRequested: which }),
  acknowledgeSettingsTransfer: () => set({ settingsTransferRequested: null }),
  settingsTransferMessage: null,
  showSettingsTransferMessage: (settingsTransferMessage) => set({ settingsTransferMessage }),
  fileImportMessages: NO_IMPORT_MESSAGES,
  showFileImportMessage: (panel, message) =>
    set((state) => ({ fileImportMessages: { ...state.fileImportMessages, [panel]: message } })),
  clearFileImportMessages: () => set({ fileImportMessages: NO_IMPORT_MESSAGES }),
}))
