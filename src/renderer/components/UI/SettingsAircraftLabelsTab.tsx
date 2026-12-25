import { useSettingsStore } from '../../stores/settingsStore'
import type { AircraftTintColor } from '../../types/settings'
import CollapsibleSection from './settings/CollapsibleSection'
import './ControlsBar.css'

function SettingsAircraftLabelsTab() {
  const orientationEmulation = useSettingsStore((state) => state.aircraft.orientationEmulation)
  const orientationIntensity = useSettingsStore((state) => state.aircraft.orientationIntensity)
  const updateAircraftSettings = useSettingsStore((state) => state.updateAircraftSettings)

  const showAircraftPanel = useSettingsStore((state) => state.ui.showAircraftPanel)
  const aircraftPanelDockSide = useSettingsStore((state) => state.ui.aircraftPanelDockSide)
  const aircraftPanelPosition = useSettingsStore((state) => state.ui.aircraftPanelPosition)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)

  // Aircraft appearance settings
  const builtinModelBrightness = useSettingsStore((state) => state.graphics.builtinModelBrightness) ?? 1.7
  const builtinModelTintColor = useSettingsStore((state) => state.graphics.builtinModelTintColor) ?? 'lightBlue'
  const fsltlModelBrightness = useSettingsStore((state) => state.graphics.fsltlModelBrightness) ?? 1.0
  const enableAircraftSilhouettes = useSettingsStore((state) => state.graphics.enableAircraftSilhouettes)
  const insetGraphics = useSettingsStore((state) => state.graphics.insetGraphics)
  const updateGraphicsSettings = useSettingsStore((state) => state.updateGraphicsSettings)

  return (
    <>
      <CollapsibleSection title="Aircraft Rendering">
        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={orientationEmulation}
              onChange={(e) => updateAircraftSettings({ orientationEmulation: e.target.checked })}
            />
            Emulate Aircraft Pitch/Roll
          </label>
          <p className="setting-hint">Tilts aircraft based on climb/descent and turn rates. (Per-device setting)</p>
        </div>

        {orientationEmulation && (
          <div className="setting-item">
            <span>Orientation Intensity</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="0.25"
                max="1.5"
                step="0.05"
                value={orientationIntensity}
                onChange={(e) => updateAircraftSettings({ orientationIntensity: Number(e.target.value) })}
              />
              <span>{Math.round(orientationIntensity * 100)}%</span>
            </div>
            <p className="setting-hint">100% = realistic. Lower for subtle, higher for exaggerated motion.</p>
          </div>
        )}

        <div className="setting-item">
          <span>Built-in Model Brightness</span>
          <div className="slider-with-value">
            <input
              type="range"
              min="0.5"
              max="3.0"
              step="0.1"
              value={builtinModelBrightness}
              onChange={(e) => updateGraphicsSettings({ builtinModelBrightness: Number(e.target.value) })}
            />
            <span>{(builtinModelBrightness * 100).toFixed(0)}%</span>
          </div>
          <p className="setting-hint">Brightness for built-in (FR24) models. Default: 170%.</p>
        </div>

        <div className="setting-item">
          <span>Built-in Model Tint</span>
          <select
            value={builtinModelTintColor}
            onChange={(e) => updateGraphicsSettings({ builtinModelTintColor: e.target.value as AircraftTintColor })}
          >
            <option value="white">White (Original)</option>
            <option value="lightBlue">Light Blue</option>
            <option value="tan">Tan/Beige</option>
            <option value="yellow">Yellow</option>
            <option value="orange">Orange</option>
            <option value="lightGray">Light Gray</option>
          </select>
          <p className="setting-hint">
            Tint color for built-in models. Light Blue contrasts with terrain for better visibility.
          </p>
        </div>

        <div className="setting-item">
          <span>FSLTL Model Brightness</span>
          <div className="slider-with-value">
            <input
              type="range"
              min="0.5"
              max="3.0"
              step="0.1"
              value={fsltlModelBrightness}
              onChange={(e) => updateGraphicsSettings({ fsltlModelBrightness: Number(e.target.value) })}
            />
            <span>{(fsltlModelBrightness * 100).toFixed(0)}%</span>
          </div>
          <p className="setting-hint">Brightness for imported FSLTL models. Default: 100% (preserves livery colors).</p>
        </div>

        <div className="setting-item">
          <span>Aircraft Outlines</span>
          <div className="three-way-toggle">
            <button
              type="button"
              className={enableAircraftSilhouettes && insetGraphics.silhouettes ? 'active' : ''}
              onClick={() => {
                updateGraphicsSettings({
                  enableAircraftSilhouettes: true,
                  insetGraphics: { ...insetGraphics, silhouettes: true },
                })
              }}
            >
              On
            </button>
            <button
              type="button"
              className={enableAircraftSilhouettes && !insetGraphics.silhouettes ? 'active' : ''}
              onClick={() => {
                updateGraphicsSettings({
                  enableAircraftSilhouettes: true,
                  insetGraphics: { ...insetGraphics, silhouettes: false },
                })
              }}
            >
              Main Only
            </button>
            <button
              type="button"
              className={!enableAircraftSilhouettes ? 'active-off' : ''}
              onClick={() => {
                updateGraphicsSettings({
                  enableAircraftSilhouettes: false,
                  insetGraphics: { ...insetGraphics, silhouettes: false },
                })
              }}
            >
              Off
            </button>
          </div>
          <p className="setting-hint">
            Adds black edge outlines to built-in (FR24) aircraft models. High GPU cost (~20%) - use Aircraft Tint
            instead for better performance.
          </p>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="UI">
        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={showAircraftPanel}
              onChange={(e) => updateUISettings({ showAircraftPanel: e.target.checked })}
            />
            Show Aircraft Panel
          </label>
        </div>
        <div className="setting-item">
          <span className="setting-label">Aircraft Panel Dock Side</span>
          <div className="button-group">
            <button
              type="button"
              className={aircraftPanelDockSide === 'left' ? 'active' : ''}
              onClick={() => updateUISettings({ aircraftPanelDockSide: 'left' })}
            >
              Left
            </button>
            <button
              type="button"
              className={aircraftPanelDockSide === 'right' ? 'active' : ''}
              onClick={() => updateUISettings({ aircraftPanelDockSide: 'right' })}
            >
              Right
            </button>
          </div>
          <p className="setting-hint">
            Which screen edge the aircraft panel anchors to. The panel auto-collapses to a thin dock strip on
            tablet-width viewports (1100px or narrower).
          </p>
        </div>
        <div className="setting-item">
          <button
            type="button"
            disabled={aircraftPanelPosition === null}
            onClick={() => updateUISettings({ aircraftPanelPosition: null })}
          >
            Reset Aircraft Panel Position
          </button>
          <p className="setting-hint">
            Clears the drag-to-reposition offset. The panel returns to its default anchor (top of the chosen dock side).
          </p>
        </div>
      </CollapsibleSection>
    </>
  )
}

export default SettingsAircraftLabelsTab
