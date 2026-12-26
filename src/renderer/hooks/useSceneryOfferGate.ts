import { useAirportStore } from '@/stores/airportStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { isTouchDevice } from '@/utils/deviceDetection'
import { isOfferClear } from '@/utils/sceneryOffers'

/** What the app holds in its own state that keeps an offer back */
interface AppPrompts {
  /** Whether the Cesium token prompt is up */
  isTokenPromptOpen: boolean
  isTouchCommandOpen: boolean
}

/** Whether official scenery may be offered now, by the rule of `isOfferClear` */
export function useSceneryOfferGate({ isTokenPromptOpen, isTouchCommandOpen }: AppPrompts): boolean {
  const devicePromptDismissed = useSettingsStore((state) => state.ui.deviceOptimizationPromptDismissed)
  const touchOnboardingCompleted = useSettingsStore((state) => state.ui.touchOnboardingCompleted)
  const openModalCount = useUIFeedbackStore((state) => state.openModalCount)
  const barScreen = useUIFeedbackStore((state) => state.barScreen)
  const isCommandInputActive = useUIFeedbackStore((state) => state.isCommandInputActive)
  const isTowerPositioning = useTowerPositioningStore((state) => state.isActive)
  const isPickerOpen = useAirportStore((state) => state.isAirportSelectorOpen)
  return isOfferClear({
    isTokenPromptOpen,
    isTouchDevice: isTouchDevice(),
    devicePromptDismissed,
    touchOnboardingCompleted,
    openModalCount,
    barScreen,
    isPickerOpen,
    isCommandInputActive,
    isTowerPositioning,
    isTouchCommandOpen,
  })
}
