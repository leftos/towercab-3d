/**
 * Device Optimization Prompt
 *
 * Shows a one-time prompt on touch devices (iPad/tablet) asking users if they
 * want to apply device-optimized settings for better performance.
 */

import { useEffect, useState } from 'react'
import type { SettingsPreset } from '@/types'
import { devicePromptChoice, presetChangesList } from '@/utils/devicePreset'
import { isTauri } from '@/utils/tauriApi'
import { useSettingsStore } from '../../stores/settingsStore'
import { deviceSettingsPreset, isTouchDevice } from '../../utils/deviceDetection'
import './DeviceOptimizationPrompt.css'

/** The settings a preset changes, listed in the prompt for the chosen device class. */
function PresetChangesList({ preset }: { preset: SettingsPreset }) {
  return (
    <ul className="device-opt-preset-changes">
      {presetChangesList(preset).map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}

function DeviceOptimizationPrompt() {
  const [showPrompt, setShowPrompt] = useState(false)
  const [suggestedPreset, setSuggestedPreset] = useState<SettingsPreset>('ipad')

  const deviceOptimizationPromptDismissed = useSettingsStore((state) => state.ui.deviceOptimizationPromptDismissed)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  const applyPreset = useSettingsStore((state) => state.applyPreset)

  useEffect(() => {
    if (deviceOptimizationPromptDismissed) return

    // Small delay to avoid flash on load
    const timer = setTimeout(() => {
      const state = useSettingsStore.getState()
      const preset = deviceSettingsPreset()
      const choice = devicePromptChoice(
        state.ui.deviceOptimizationPromptDismissed,
        isTouchDevice(),
        isTauri(),
        state,
        preset,
      )
      if (choice === 'skip') updateUISettings({ deviceOptimizationPromptDismissed: true })
      setShowPrompt(choice === 'show')
      setSuggestedPreset(preset)
    }, 1500)

    return () => clearTimeout(timer)
  }, [deviceOptimizationPromptDismissed, updateUISettings])

  const handleApplyOptimizations = () => {
    applyPreset(suggestedPreset)
    updateUISettings({ deviceOptimizationPromptDismissed: true })
    setShowPrompt(false)
  }

  const handleDismiss = () => {
    updateUISettings({ deviceOptimizationPromptDismissed: true })
    setShowPrompt(false)
  }

  if (!showPrompt) return null

  const presetDisplayName = suggestedPreset === 'mobile' ? 'Mobile' : 'iPad/Tablet'
  const presetDescription =
    suggestedPreset === 'mobile'
      ? 'Lower graphics settings for smooth performance on phones'
      : 'Reduced shadows and tile caching for smooth iPad performance'

  return (
    <div className="device-opt-overlay">
      <div className="device-opt-modal">
        <div className="device-opt-icon">
          <svg
            aria-hidden="true"
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <rect x="4" y="2" width="16" height="20" rx="2" />
            <line x1="12" y1="18" x2="12" y2="18.01" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>

        <h2 className="device-opt-title">Optimize for {presetDisplayName}?</h2>

        <p className="device-opt-description">
          We detected you&apos;re using a touch device. Would you like to apply optimized settings for better
          performance?
        </p>

        <div className="device-opt-preset-info">
          <div className="device-opt-preset-name">{presetDisplayName} Preset</div>
          <div className="device-opt-preset-desc">{presetDescription}</div>
          <PresetChangesList preset={suggestedPreset} />
        </div>

        <div className="device-opt-actions">
          <button type="button" className="device-opt-btn device-opt-btn-primary" onClick={handleApplyOptimizations}>
            Apply Optimizations
          </button>
          <button type="button" className="device-opt-btn device-opt-btn-secondary" onClick={handleDismiss}>
            Keep My Settings
          </button>
        </div>

        <p className="device-opt-note">
          You can change these later in Settings → Graphics, or pick another Graphics Quality there
        </p>
      </div>
    </div>
  )
}

export default DeviceOptimizationPrompt
