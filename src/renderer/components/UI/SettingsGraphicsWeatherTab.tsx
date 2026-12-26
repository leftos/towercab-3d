import { useEffect, useState } from 'react'
import type { WeatherQualityPreset } from '@/types'
import { useGlobalSettingsStore } from '../../stores/globalSettingsStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useWeatherStore } from '../../stores/weatherStore'
import type {
  BuildingEffects,
  BuildingQuality,
  InsetCachePreset,
  InsetFrameratePreset,
  InsetMsaaPreset,
  InsetTerrainPreset,
  RenderingBackend,
} from '../../types'
import { formatTimeHour } from '../../utils/formatting'
import { performanceMonitor } from '../../utils/performanceMonitor'
import { isTauri } from '../../utils/tauriApi'
import CollapsibleSection from './settings/CollapsibleSection'
import GraphicsQualitySelect from './settings/GraphicsQualitySelect'
import './ControlsBar.css'

/** Renderer strings that indicate the GPU fell back to CPU/software rasterization. */
const SOFTWARE_RENDERER_PATTERN = /basic render driver|swiftshader|software|warp|llvmpipe/i

function SettingsGraphicsWeatherTab() {
  // Restart required dialog state
  const [showRestartDialog, setShowRestartDialog] = useState(false)

  // GPU rendering backend (global setting, desktop-only, applied on restart)
  const renderingBackend = useGlobalSettingsStore((state) => state.renderingBackend)
  const setRenderingBackend = useGlobalSettingsStore((state) => state.setRenderingBackend)

  // Active WebGL renderer string, populated by the main viewer's GPU instrumentation.
  // Polled so the readout reflects the live context (and flags software/WARP fallback).
  const [activeRenderer, setActiveRenderer] = useState('')
  useEffect(() => {
    const update = () => setActiveRenderer(performanceMonitor.getMetrics().gpuRenderer)
    update()
    const id = setInterval(update, 1000)
    return () => clearInterval(id)
  }, [])
  const isSoftwareRenderer = SOFTWARE_RENDERER_PATTERN.test(activeRenderer)

  // Rendering quality settings
  const maxFramerate = useSettingsStore((state) => state.graphics.maxFramerate) ?? 60
  const msaaSamples = useSettingsStore((state) => state.graphics.msaaSamples)
  const enableFxaa = useSettingsStore((state) => state.graphics.enableFxaa)
  const enableHdr = useSettingsStore((state) => state.graphics.enableHdr)
  const enableLogDepth = useSettingsStore((state) => state.graphics.enableLogDepth)
  const insetGraphics = useSettingsStore((state) => state.graphics.insetGraphics)
  const updateGraphicsSettings = useSettingsStore((state) => state.updateGraphicsSettings)

  // Terrain settings
  const terrainQuality = useSettingsStore((state) => state.cesium.terrainQuality)
  const show3DBuildings = useSettingsStore((state) => state.cesium.show3DBuildings)
  const buildingQuality = useSettingsStore((state) => state.cesium.buildingQuality)
  const buildingEffects = useSettingsStore((state) => state.cesium.buildingEffects)
  const enableTerrainFlattening = useSettingsStore((state) => state.cesium.enableTerrainFlattening)
  const terrainBlendDistance = useSettingsStore((state) => state.cesium.terrainBlendDistance)
  const updateCesiumSettings = useSettingsStore((state) => state.updateCesiumSettings)

  // Memory settings
  const inMemoryTileCacheSize = useSettingsStore((state) => state.memory.inMemoryTileCacheSize)
  const updateMemorySettings = useSettingsStore((state) => state.updateMemorySettings)

  // Lighting & atmosphere settings
  const timeMode = useSettingsStore((state) => state.cesium.timeMode)
  const fixedTimeHour = useSettingsStore((state) => state.cesium.fixedTimeHour)
  const enableLighting = useSettingsStore((state) => state.cesium.enableLighting)
  const enableNightDarkening = useSettingsStore((state) => state.graphics.enableNightDarkening)
  const nightDarkeningIntensity = useSettingsStore((state) => state.graphics.nightDarkeningIntensity)
  const aircraftNightVisibility = useSettingsStore((state) => state.graphics.aircraftNightVisibility)
  const enableGroundAtmosphere = useSettingsStore((state) => state.graphics.enableGroundAtmosphere)
  const showMoon = useSettingsStore((state) => state.graphics.showMoon)

  // Shadow settings
  const enableShadows = useSettingsStore((state) => state.graphics.enableShadows)
  const shadowMapSize = useSettingsStore((state) => state.graphics.shadowMapSize)
  const shadowMaxDistance = useSettingsStore((state) => state.graphics.shadowMaxDistance)
  const shadowDarkness = useSettingsStore((state) => state.graphics.shadowDarkness)
  const shadowSoftness = useSettingsStore((state) => state.graphics.shadowSoftness)
  const shadowFadingEnabled = useSettingsStore((state) => state.graphics.shadowFadingEnabled)
  const shadowNormalOffset = useSettingsStore((state) => state.graphics.shadowNormalOffset)
  const aircraftShadowsOnly = useSettingsStore((state) => state.graphics.aircraftShadowsOnly)
  const shadowDepthBias = useSettingsStore((state) => state.graphics.shadowDepthBias) ?? 0.0004
  const shadowPolygonOffsetFactor = useSettingsStore((state) => state.graphics.shadowPolygonOffsetFactor) ?? 1.1
  const shadowPolygonOffsetUnits = useSettingsStore((state) => state.graphics.shadowPolygonOffsetUnits) ?? 4.0
  const cameraNearPlane = useSettingsStore((state) => state.graphics.cameraNearPlane) ?? 0.1

  // Weather settings
  const showWeatherEffects = useSettingsStore((state) => state.weather.showWeatherEffects)
  const showCesiumFog = useSettingsStore((state) => state.weather.showCesiumFog)
  const showBabylonFog = useSettingsStore((state) => state.weather.showBabylonFog)
  const showClouds = useSettingsStore((state) => state.weather.showClouds)
  const cloudOpacity = useSettingsStore((state) => state.weather.cloudOpacity)
  const fogIntensity = useSettingsStore((state) => state.weather.fogIntensity)
  const stageQuality = useSettingsStore((state) => state.weather.stageQuality)
  const visibilityScale = useSettingsStore((state) => state.weather.visibilityScale)
  const showPrecipitation = useSettingsStore((state) => state.weather.showPrecipitation ?? true)
  const precipitationIntensity = useSettingsStore((state) => state.weather.precipitationIntensity ?? 1.0)
  const showGlassDroplets = useSettingsStore((state) => state.weather.showGlassDroplets)
  const showLightning = useSettingsStore((state) => state.weather.showLightning ?? true)
  const enableWeatherInterpolation = useSettingsStore((state) => state.weather.enableWeatherInterpolation ?? true)
  const updateWeatherSettings = useSettingsStore((state) => state.updateWeatherSettings)

  // Weather store
  const currentMetar = useWeatherStore((state) => state.currentMetar)
  const interpolatedWeather = useWeatherStore((state) => state.interpolatedWeather)
  const isLoadingWeather = useWeatherStore((state) => state.isLoading)

  // Post-processing
  const enableAmbientOcclusion = useSettingsStore((state) => state.graphics.enableAmbientOcclusion)

  return (
    <>
      <GraphicsQualitySelect />
      <CollapsibleSection title="Rendering Quality">
        <div className="setting-item">
          <span>Graphics Backend</span>
          {isTauri() ? (
            <select
              value={renderingBackend}
              onChange={(e) => {
                void setRenderingBackend(e.target.value as RenderingBackend)
                setShowRestartDialog(true)
              }}
              className="select-input"
            >
              <option value="d3d11">Direct3D 11 (Recommended)</option>
              <option value="auto">Auto</option>
              <option value="gl">OpenGL</option>
              <option value="vulkan">Vulkan (experimental)</option>
              <option value="d3d9">Direct3D 9 (legacy)</option>
            </select>
          ) : (
            <p className="setting-hint">Configured on the host desktop app.</p>
          )}
          <p className="setting-hint">
            GPU API used by the desktop app. Direct3D 11 is the most reliable on Windows. OpenGL and Vulkan can improve
            shadow precision but may fall back to slow software rendering on some GPUs. Changing this requires an app
            restart.
          </p>
          {activeRenderer && (
            <p
              className="setting-hint"
              style={{
                marginTop: '4px',
                color: isSoftwareRenderer ? 'var(--accent-danger)' : 'var(--text-tertiary)',
              }}
            >
              Active renderer: {activeRenderer}
              {isSoftwareRenderer &&
                ' — software rendering detected; your GPU is not being used. Switch to Direct3D 11 and restart.'}
            </p>
          )}
        </div>

        <div className="setting-item">
          <span>Max Framerate</span>
          <div className="setting-pair">
            <div className="setting-column">
              <div className="setting-column-label">Main</div>
              <select
                value={maxFramerate}
                onChange={(e) => updateGraphicsSettings({ maxFramerate: Number(e.target.value) })}
                className="select-input"
              >
                <option value={30}>30 FPS</option>
                <option value={60}>60 FPS</option>
                <option value={120}>120 FPS</option>
                <option value={144}>144 FPS</option>
                <option value={0}>Unlimited</option>
              </select>
            </div>
            <div className="setting-column">
              <div className="setting-column-label">Insets</div>
              <select
                value={insetGraphics.maxFramerate ?? 'match'}
                onChange={(e) => {
                  const value = e.target.value
                  const frameRate: InsetFrameratePreset =
                    value === 'match' ? 'match' : (Number(value) as 30 | 60 | 120 | 144 | 0)
                  updateGraphicsSettings({
                    insetGraphics: { ...insetGraphics, maxFramerate: frameRate },
                  })
                }}
                className="select-input"
              >
                <option value="match">Match Main</option>
                <option value={30}>30 FPS</option>
                <option value={60}>60 FPS</option>
                <option value={120}>120 FPS</option>
                <option value={144}>144 FPS</option>
                <option value={0}>Unlimited</option>
              </select>
            </div>
          </div>
          <p className="setting-hint">Limits rendering to reduce GPU usage. Use 60 FPS for most displays.</p>
        </div>

        <div className="setting-item">
          <span>MSAA Samples</span>
          <div className="setting-pair">
            <div className="setting-column">
              <div className="setting-column-label">Main</div>
              <select
                value={msaaSamples}
                onChange={(e) => updateGraphicsSettings({ msaaSamples: Number(e.target.value) as 1 | 2 | 4 | 8 })}
                className="select-input"
              >
                <option value={1}>Off</option>
                <option value={2}>2x</option>
                <option value={4}>4x</option>
                <option value={8}>8x</option>
              </select>
            </div>
            <div className="setting-column">
              <div className="setting-column-label">Insets</div>
              <select
                value={insetGraphics.msaa}
                onChange={(e) =>
                  updateGraphicsSettings({
                    insetGraphics: { ...insetGraphics, msaa: e.target.value as InsetMsaaPreset },
                  })
                }
                className="select-input"
              >
                <option value="match">Match Main</option>
                <option value="low">2x</option>
                <option value="medium">4x</option>
              </select>
            </div>
          </div>
          <p className="setting-hint">Multisample anti-aliasing. Higher values reduce jagged edges.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableFxaa}
              onChange={(e) => updateGraphicsSettings({ enableFxaa: e.target.checked })}
            />
            FXAA (Fast Approximate Anti-Aliasing)
          </label>
          <p className="setting-hint">Post-process anti-aliasing. Works with MSAA for smoother edges.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableHdr}
              onChange={(e) => updateGraphicsSettings({ enableHdr: e.target.checked })}
            />
            HDR (High Dynamic Range)
          </label>
          <p className="setting-hint">Enables high dynamic range rendering. May cause color banding on some GPUs.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableLogDepth}
              onChange={(e) => updateGraphicsSettings({ enableLogDepth: e.target.checked })}
            />
            Logarithmic Depth Buffer
          </label>
          <p className="setting-hint">Improves depth precision at large distances. Reduces z-fighting artifacts.</p>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Terrain & Buildings">
        <div className="setting-item">
          <span>Terrain Quality</span>
          <div className="setting-pair">
            <div className="setting-column">
              <div className="setting-column-label">Main</div>
              <div className="slider-with-value">
                <input
                  type="range"
                  min="1"
                  max="5"
                  step="1"
                  value={terrainQuality}
                  onChange={(e) =>
                    updateCesiumSettings({ terrainQuality: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 })
                  }
                />
                <span>{['Low', 'Med', 'High', 'VHigh', 'Ultra'][terrainQuality - 1]}</span>
              </div>
            </div>
            <div className="setting-column">
              <div className="setting-column-label">Insets</div>
              <select
                value={insetGraphics.terrain}
                onChange={(e) =>
                  updateGraphicsSettings({
                    insetGraphics: { ...insetGraphics, terrain: e.target.value as InsetTerrainPreset },
                  })
                }
                className="select-input"
              >
                <option value="match">Match Main</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
              </select>
            </div>
          </div>
          <p className="setting-hint">Lower quality loads faster. Higher quality shows more detail at distance.</p>
        </div>

        <div className="setting-item">
          <span>Show 3D Buildings (OSM)</span>
          <div className="three-way-toggle">
            <button
              type="button"
              className={show3DBuildings && insetGraphics.buildings ? 'active' : ''}
              onClick={() => {
                updateCesiumSettings({ show3DBuildings: true })
                updateGraphicsSettings({ insetGraphics: { ...insetGraphics, buildings: true } })
              }}
            >
              On
            </button>
            <button
              type="button"
              className={show3DBuildings && !insetGraphics.buildings ? 'active' : ''}
              onClick={() => {
                updateCesiumSettings({ show3DBuildings: true })
                updateGraphicsSettings({ insetGraphics: { ...insetGraphics, buildings: false } })
              }}
            >
              Main Only
            </button>
            <button
              type="button"
              className={!show3DBuildings ? 'active-off' : ''}
              onClick={() => {
                updateCesiumSettings({ show3DBuildings: false })
                updateGraphicsSettings({ insetGraphics: { ...insetGraphics, buildings: false } })
              }}
            >
              Off
            </button>
          </div>
          <p className="setting-hint">Display OpenStreetMap 3D buildings. May impact performance.</p>
        </div>

        {show3DBuildings && (
          <>
            <div className="setting-item">
              <span>Building Quality</span>
              <select
                value={buildingQuality ?? 'low'}
                onChange={(e) => updateCesiumSettings({ buildingQuality: e.target.value as BuildingQuality })}
              >
                <option value="low">Low (save memory)</option>
                <option value="medium">Medium (balanced)</option>
                <option value="high">High (stay visible when zoomed out)</option>
              </select>
              <p className="setting-hint">
                Higher quality keeps buildings visible at greater zoom distances but uses more memory.
              </p>
            </div>

            <div className="setting-item">
              <span>Building Detail</span>
              <select
                value={buildingEffects}
                onChange={(e) => updateCesiumSettings({ buildingEffects: e.target.value as BuildingEffects })}
              >
                <option value="full">Full</option>
                <option value="reduced">Reduced (plain far walls by day)</option>
              </select>
              <p className="setting-hint">
                Reduced draws distant walls without windows in daylight, which is faster on tablets and phones. Nights
                look the same.
              </p>
            </div>
          </>
        )}

        <div className="setting-item">
          <span>Tile Caching</span>
          <div className="setting-pair">
            <div className="setting-column">
              <div className="setting-column-label">Main</div>
              <select
                value={inMemoryTileCacheSize}
                onChange={(e) => updateMemorySettings({ inMemoryTileCacheSize: Number(e.target.value) })}
                className="select-input"
              >
                <option value={500}>500 tiles</option>
                <option value={1000}>1000 tiles</option>
                <option value={2000}>2000 tiles</option>
                <option value={4000}>4000 tiles</option>
              </select>
            </div>
            <div className="setting-column">
              <div className="setting-column-label">Insets</div>
              <select
                value={insetGraphics.cache}
                onChange={(e) =>
                  updateGraphicsSettings({
                    insetGraphics: { ...insetGraphics, cache: e.target.value as InsetCachePreset },
                  })
                }
                className="select-input"
              >
                <option value="match">Match Main</option>
                <option value="minimal">50 tiles</option>
                <option value="standard">200 tiles</option>
              </select>
            </div>
          </div>
          <p className="setting-hint">How many terrain/imagery tiles to cache in memory. Higher uses more RAM.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={insetGraphics.preloadTiles}
              onChange={(e) =>
                updateGraphicsSettings({
                  insetGraphics: { ...insetGraphics, preloadTiles: e.target.checked },
                })
              }
            />
            Preload Tiles in Insets
          </label>
          <p className="setting-hint">Preload nearby tiles for smoother camera movement in inset viewports.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableTerrainFlattening}
              onChange={(e) => updateCesiumSettings({ enableTerrainFlattening: e.target.checked })}
            />
            Flatten Airport Runways
          </label>
          <p className="setting-hint">
            Flattens runway surfaces to their proper elevations. Prevents aircraft from bouncing on uneven terrain.
          </p>
        </div>

        {enableTerrainFlattening && (
          <div className="setting-item">
            <span>Runway Edge Blend Distance</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="25"
                max="100"
                step="5"
                value={terrainBlendDistance}
                onChange={(e) => updateCesiumSettings({ terrainBlendDistance: Number(e.target.value) })}
              />
              <span>{terrainBlendDistance}m</span>
            </div>
            <p className="setting-hint">
              Smooth transition zone between flat runway and natural terrain. Higher = smoother edges.
            </p>
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection title="Lighting & Atmosphere">
        <div className="setting-item">
          <span>Time of Day</span>
          <div className="radio-group">
            <label>
              <input
                type="radio"
                name="timeMode"
                value="real"
                checked={timeMode === 'real'}
                onChange={() => updateCesiumSettings({ timeMode: 'real' })}
              />
              Real Time
            </label>
            <label>
              <input
                type="radio"
                name="timeMode"
                value="fixed"
                checked={timeMode === 'fixed'}
                onChange={() => updateCesiumSettings({ timeMode: 'fixed' })}
              />
              Fixed Time
            </label>
          </div>
        </div>

        {timeMode === 'fixed' && (
          <div className="setting-item">
            <span>Local Time</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="0"
                max="24"
                step="0.5"
                value={fixedTimeHour}
                onChange={(e) => updateCesiumSettings({ fixedTimeHour: Number(e.target.value) })}
              />
              <span>{formatTimeHour(fixedTimeHour)}</span>
            </div>
          </div>
        )}

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableLighting}
              onChange={(e) => updateCesiumSettings({ enableLighting: e.target.checked })}
            />
            Globe Lighting
          </label>
          <p className="setting-hint">Enables sun-based lighting on terrain. Affects day/night cycle.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableGroundAtmosphere}
              onChange={(e) => updateGraphicsSettings({ enableGroundAtmosphere: e.target.checked })}
            />
            Ground Atmosphere
          </label>
          <p className="setting-hint">Adds atmospheric haze effect to distant terrain.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={showMoon}
              onChange={(e) => updateGraphicsSettings({ showMoon: e.target.checked })}
            />
            Show Moon
          </label>
          <p className="setting-hint">Draws the moon in the sky. Always hidden under overcast clouds.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableNightDarkening}
              onChange={(e) => updateGraphicsSettings({ enableNightDarkening: e.target.checked })}
              disabled={!enableLighting}
            />
            Night-Time Darkening
          </label>
          <p className="setting-hint">
            Darkens satellite imagery at night based on sun position.
            {!enableLighting && ' (Requires Globe Lighting enabled)'}
          </p>
        </div>

        {enableNightDarkening && enableLighting && (
          <>
            <div className="setting-item">
              <span>Darkening Intensity</span>
              <div className="slider-with-value">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={nightDarkeningIntensity}
                  onChange={(e) => updateGraphicsSettings({ nightDarkeningIntensity: Number(e.target.value) })}
                />
                <span>{Math.round(nightDarkeningIntensity * 100)}%</span>
              </div>
              <p className="setting-hint">Higher values make nights darker.</p>
            </div>

            <div className="setting-item">
              <span>Aircraft Night Visibility</span>
              <div className="slider-with-value">
                <input
                  type="range"
                  min="1"
                  max="3"
                  step="0.1"
                  value={aircraftNightVisibility}
                  onChange={(e) => updateGraphicsSettings({ aircraftNightVisibility: Number(e.target.value) })}
                />
                <span>{aircraftNightVisibility.toFixed(1)}x</span>
              </div>
              <p className="setting-hint">
                Boosts aircraft brightness at night. 1.0 = no boost, 1.5 = moderate, 2.0+ = bright.
              </p>
            </div>
          </>
        )}
      </CollapsibleSection>

      <CollapsibleSection title="Shadows">
        <div className="setting-item">
          <span>Enable Shadows</span>
          <div className="three-way-toggle">
            <button
              type="button"
              className={enableShadows && insetGraphics.shadows ? 'active' : ''}
              onClick={() => {
                updateGraphicsSettings({
                  enableShadows: true,
                  insetGraphics: { ...insetGraphics, shadows: true },
                })
              }}
            >
              On
            </button>
            <button
              type="button"
              className={enableShadows && !insetGraphics.shadows ? 'active' : ''}
              onClick={() => {
                updateGraphicsSettings({
                  enableShadows: true,
                  insetGraphics: { ...insetGraphics, shadows: false },
                })
              }}
            >
              Main Only
            </button>
            <button
              type="button"
              className={!enableShadows ? 'active-off' : ''}
              onClick={() => {
                updateGraphicsSettings({
                  enableShadows: false,
                  insetGraphics: { ...insetGraphics, shadows: false },
                })
              }}
            >
              Off
            </button>
          </div>
          <p className="setting-hint">
            Enables shadow casting for terrain and 3D models. High performance impact for insets.
          </p>
        </div>

        <div className={`shadow-settings-group ${!enableShadows ? 'disabled' : ''}`}>
          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={aircraftShadowsOnly}
                onChange={(e) => updateGraphicsSettings({ aircraftShadowsOnly: e.target.checked })}
              />
              Aircraft Shadows Only
            </label>
            <p className="setting-hint">
              Only aircraft cast shadows. Disables terrain self-shadowing for better performance.
            </p>
          </div>

          <div className="setting-item">
            <span>Shadow Map Size</span>
            <select
              value={shadowMapSize}
              onChange={(e) =>
                updateGraphicsSettings({ shadowMapSize: Number(e.target.value) as 1024 | 2048 | 4096 | 8192 })
              }
              className="select-input"
            >
              <option value={1024}>1024 (Low)</option>
              <option value={2048}>2048 (Medium)</option>
              <option value={4096}>4096 (High)</option>
              <option value={8192}>8192 (Ultra)</option>
            </select>
            <p className="setting-hint">
              Shadow texture resolution. Higher = sharper shadows, more VRAM. 8192 uses ~256MB VRAM.
            </p>
          </div>

          <div className="setting-item">
            <span>Shadow Max Distance</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="100"
                max="20000"
                step="100"
                value={shadowMaxDistance}
                onChange={(e) => updateGraphicsSettings({ shadowMaxDistance: Number(e.target.value) })}
              />
              <span>{shadowMaxDistance}m</span>
            </div>
            <p className="setting-hint">
              Maximum distance for rendering shadows. Higher values reduce banding but may impact performance. Default:
              10000m (10km).
            </p>
          </div>

          <div className="setting-item">
            <span>Shadow Darkness</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={shadowDarkness}
                onChange={(e) => updateGraphicsSettings({ shadowDarkness: Number(e.target.value) })}
              />
              <span>{(shadowDarkness * 100).toFixed(0)}%</span>
            </div>
            <p className="setting-hint">Shadow intensity. 0% = invisible, 100% = black.</p>
          </div>

          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={shadowSoftness}
                onChange={(e) => updateGraphicsSettings({ shadowSoftness: e.target.checked })}
              />
              Soft Shadows
            </label>
            <p className="setting-hint">Blur shadow edges. Disable for sharper (but potentially aliased) shadows.</p>
          </div>

          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={shadowFadingEnabled}
                onChange={(e) => updateGraphicsSettings({ shadowFadingEnabled: e.target.checked })}
              />
              Shadow Fading
            </label>
            <p className="setting-hint">Fade shadows at the edge of shadow distance.</p>
          </div>

          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={shadowNormalOffset}
                onChange={(e) => updateGraphicsSettings({ shadowNormalOffset: e.target.checked })}
              />
              Normal Offset
            </label>
            <p className="setting-hint">Reduces shadow acne artifacts. Try disabling if you see banding.</p>
          </div>

          <div className="setting-item">
            <span>Shadow Depth Bias</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="0.00001"
                max="0.01"
                step="0.00001"
                value={shadowDepthBias}
                onChange={(e) => updateGraphicsSettings({ shadowDepthBias: Number(e.target.value) })}
              />
              <span>{shadowDepthBias.toFixed(5)}</span>
            </div>
            <p className="setting-hint">Reduces shadow banding. Increase if you see striped shadows.</p>
          </div>

          <div className="setting-item">
            <span>Polygon Offset Factor</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="0.1"
                max="5"
                step="0.1"
                value={shadowPolygonOffsetFactor}
                onChange={(e) => updateGraphicsSettings({ shadowPolygonOffsetFactor: Number(e.target.value) })}
              />
              <span>{shadowPolygonOffsetFactor.toFixed(1)}</span>
            </div>
            <p className="setting-hint">Shadow depth offset multiplier based on polygon slope.</p>
          </div>

          <div className="setting-item">
            <span>Polygon Offset Units</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="0.1"
                max="10"
                step="0.1"
                value={shadowPolygonOffsetUnits}
                onChange={(e) => updateGraphicsSettings({ shadowPolygonOffsetUnits: Number(e.target.value) })}
              />
              <span>{shadowPolygonOffsetUnits.toFixed(1)}</span>
            </div>
            <p className="setting-hint">Constant shadow depth offset.</p>
          </div>

          <div className="setting-item">
            <span>Camera Near Plane</span>
            <div className="slider-with-value">
              <input
                type="range"
                min="0.1"
                max="10"
                step="0.1"
                value={cameraNearPlane}
                onChange={(e) => updateGraphicsSettings({ cameraNearPlane: Number(e.target.value) })}
              />
              <span>{cameraNearPlane.toFixed(1)}m</span>
            </div>
            <p className="setting-hint">
              Minimum render distance. Higher values improve shadow/depth precision but clip nearby objects.
            </p>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Weather Effects (METAR)">
        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={showWeatherEffects}
              onChange={(e) => updateWeatherSettings({ showWeatherEffects: e.target.checked })}
            />
            Enable Weather Effects
          </label>
          <p className="setting-hint">Fetches real weather data for the current airport.</p>
        </div>

        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableWeatherInterpolation}
              onChange={(e) => updateWeatherSettings({ enableWeatherInterpolation: e.target.checked })}
              disabled={!showWeatherEffects}
            />
            Interpolate Weather from Nearby Stations
          </label>
          <p className="setting-hint">Blend weather from the 3 nearest METAR stations based on camera position.</p>
          {showWeatherEffects &&
            enableWeatherInterpolation &&
            interpolatedWeather &&
            interpolatedWeather.sourceStations.length > 1 && (
              <p className="setting-hint" style={{ marginTop: '4px', opacity: 0.8 }}>
                Sources:{' '}
                {interpolatedWeather.sourceStations.map((s) => `${s.icao} (${Math.round(s.weight * 100)}%)`).join(', ')}
              </p>
            )}
        </div>

        {showWeatherEffects && (
          <>
            <div className="setting-item">
              <label>
                <input
                  type="checkbox"
                  checked={showCesiumFog}
                  onChange={(e) => updateWeatherSettings({ showCesiumFog: e.target.checked })}
                />
                Cesium Fog (Distance Fade)
              </label>
              <p className="setting-hint">Reduces terrain/imagery draw distance based on visibility.</p>
            </div>

            <div className="setting-item">
              <label>
                <input
                  type="checkbox"
                  checked={showBabylonFog}
                  onChange={(e) => updateWeatherSettings({ showBabylonFog: e.target.checked })}
                />
                Babylon Fog (Visual Atmosphere)
              </label>
              <p className="setting-hint">
                Draws visible fog over aircraft, buildings and terrain, and hides the labels of aircraft lost in it.
              </p>
            </div>

            <div className="setting-item">
              <label>
                <input
                  type="checkbox"
                  checked={showClouds}
                  onChange={(e) => updateWeatherSettings({ showClouds: e.target.checked })}
                />
                Show Cloud Layers
              </label>
            </div>

            <div className="setting-item">
              <label htmlFor="weather-stage-quality">Weather quality</label>
              <select
                id="weather-stage-quality"
                value={stageQuality}
                onChange={(e) => updateWeatherSettings({ stageQuality: e.target.value as WeatherQualityPreset })}
                className="select-input"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
              <p className="setting-hint">
                Cloud, fog, rain and snow detail. Lower draws clouds nearer and coarser and fewer drops and flakes for a
                faster frame; smaller insets use a lower quality. Low also leaves the ground dry in rain.
              </p>
            </div>

            <div className="setting-item">
              <span>Cloud Opacity</span>
              <div className="slider-with-value">
                <input
                  type="range"
                  min="0.3"
                  max="0.8"
                  step="0.1"
                  value={cloudOpacity}
                  onChange={(e) => updateWeatherSettings({ cloudOpacity: Number(e.target.value) })}
                />
                <span>{Math.round(cloudOpacity * 100)}%</span>
              </div>
            </div>

            <div className="setting-item">
              <span>Fog Intensity</span>
              <div className="slider-with-value">
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={fogIntensity}
                  onChange={(e) => updateWeatherSettings({ fogIntensity: Number(e.target.value) })}
                  disabled={!showBabylonFog}
                />
                <span>{fogIntensity.toFixed(1)}x</span>
              </div>
              <p className="setting-hint">How opaque the fog dome appears. Lower = clearer.</p>
            </div>

            <div className="setting-item">
              <span>Visibility Scale</span>
              <div className="slider-with-value">
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={visibilityScale}
                  onChange={(e) => updateWeatherSettings({ visibilityScale: Number(e.target.value) })}
                  disabled={!showBabylonFog}
                />
                <span>{visibilityScale.toFixed(1)}x</span>
              </div>
              <p className="setting-hint">Multiplier for fog distance. 2.0 = see twice as far as METAR visibility.</p>
            </div>

            <div className="setting-item">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={showPrecipitation}
                  onChange={(e) => updateWeatherSettings({ showPrecipitation: e.target.checked })}
                />
                Show Precipitation (Rain/Snow)
              </label>
            </div>

            <div className="setting-item">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={showGlassDroplets}
                  onChange={(e) => updateWeatherSettings({ showGlassDroplets: e.target.checked })}
                  disabled={!showPrecipitation}
                />
                Droplets on the glass
              </label>
              <p className="setting-hint">
                Raindrops on the tower cab windows while it rains. Not drawn at Low weather quality.
              </p>
            </div>

            <div className="setting-item">
              <span>Precipitation Intensity</span>
              <div className="slider-with-value">
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={precipitationIntensity}
                  onChange={(e) => updateWeatherSettings({ precipitationIntensity: Number(e.target.value) })}
                  disabled={!showPrecipitation}
                />
                <span>{precipitationIntensity.toFixed(1)}x</span>
              </div>
              <p className="setting-hint">Particle density for rain and snow effects.</p>
            </div>

            <div className="setting-item">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={showLightning}
                  onChange={(e) => updateWeatherSettings({ showLightning: e.target.checked })}
                />
                Show Lightning (Thunderstorms)
              </label>
            </div>

            <div className="setting-item weather-status">
              {isLoadingWeather ? (
                <span className="loading">Loading weather...</span>
              ) : currentMetar ? (
                <span>
                  <strong>{currentMetar.fltCat}</strong> - Vis {currentMetar.visib}SM
                  {currentMetar.clouds.length > 0 && (
                    <>
                      {' '}
                      |{' '}
                      {currentMetar.clouds
                        .map(
                          (c) =>
                            `${c.cover}${Math.round(c.base / 100)
                              .toString()
                              .padStart(3, '0')}`,
                        )
                        .join(' ')}
                    </>
                  )}
                </span>
              ) : (
                <span className="no-data">No weather data available</span>
              )}
            </div>
          </>
        )}
      </CollapsibleSection>

      <CollapsibleSection title="Post-Processing">
        <div className="setting-item">
          <label>
            <input
              type="checkbox"
              checked={enableAmbientOcclusion}
              onChange={(e) => updateGraphicsSettings({ enableAmbientOcclusion: e.target.checked })}
            />
            Ambient Occlusion (HBAO)
          </label>
          <p className="setting-hint">
            Darkens creases and corners for depth. Can cause visible banding artifacts - disable if you see dark bands.
          </p>
        </div>
      </CollapsibleSection>

      {/* Restart required dialog for Graphics Backend changes */}
      {showRestartDialog && (
        // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
        <div className="modal-overlay" role="presentation" onClick={() => setShowRestartDialog(false)}>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
          <div className="restart-dialog" role="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Restart Required</h3>
            <p>This change will take effect the next time you start the app.</p>
            <div className="modal-buttons">
              <button
                type="button"
                className="modal-button confirm"
                onClick={() => setShowRestartDialog(false)}
                style={{
                  background: 'rgba(79, 195, 247, 0.2)',
                  borderColor: 'rgba(79, 195, 247, 0.4)',
                  color: '#4fc3f7',
                }}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default SettingsGraphicsWeatherTab
