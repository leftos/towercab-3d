import { useCallback, useEffect, useMemo, useState } from 'react'
import { aircraftModelService, type ModelInfo } from '../../services/AircraftModelService'
import { MSFSModelConversionService } from '../../services/MSFSModelConversionService'
import { userVMRService } from '../../services/UserVMRService'
import { useAircraftTimelineStore } from '../../stores/aircraftTimelineStore'
import { useAirportStore } from '../../stores/airportStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { calculateDistanceNM } from '../../utils/geoMath'
import { getTowerPosition } from '../../utils/towerHeight'
import { ModelPreviewModal } from './ModelPreviewModal'
import './ModelMatchingModal.css'

interface ModelMatchingModalProps {
  onClose: () => void
}

interface AircraftModelData {
  callsign: string
  aircraftType: string
  modelInfo: ModelInfo
}

/** How a lookup stands: waiting, over with a model, or over while its conversion still runs or without one */
type LookupState = 'waiting' | 'found' | 'converting' | 'notConverted'

/** Test result for manual model matching lookup */
interface TestResult {
  callsign: string
  aircraftType: string
  modelInfo: ModelInfo
  vmrAlternatives: string[]
  state: LookupState
}

interface TestLookup {
  aircraftType: string
  callsign: string
  airlineCode: string | null
}

/**
 * Looks up the model an aircraft would get, waiting for a conversion that is still to run.
 *
 * @param lookup - The aircraft to look up
 * @param onPending - Gets the result so far when the model must be converted first
 * @returns The result once the wait, if any, has ended
 */
async function findTestModel(
  { aircraftType, callsign, airlineCode }: TestLookup,
  onPending: (result: TestResult) => void,
): Promise<TestResult> {
  // Clear the cache for this lookup to get fresh results
  aircraftModelService.clearCache()

  const vmrAlternatives = userVMRService.getAlternatives(aircraftType, airlineCode)
  const modelInfo = aircraftModelService.getModelInfo(aircraftType, callsign)
  const result: TestResult = { callsign, aircraftType, modelInfo, vmrAlternatives, state: 'found' }
  if (modelInfo.matchType !== 'pending') return result

  const pending: TestResult = { ...result, state: 'waiting' }
  onPending(pending)
  try {
    await aircraftModelService.waitForConversion(aircraftType, callsign)
  } catch (error) {
    console.warn('[ModelMatch] Conversion wait failed:', error)
  }
  return lookUpAgain(pending)
}

/** The state of a lookup whose wait is over */
function stateAfterWait({ matchType, pendingMsfsModel }: ModelInfo): LookupState {
  if (matchType !== 'pending') return 'found'
  const isUnderWay =
    pendingMsfsModel && MSFSModelConversionService.isConverting(pendingMsfsModel.modelName, pendingMsfsModel.source)
  return isUnderWay ? 'converting' : 'notConverted'
}

/** The result with the model its own aircraft gets now */
function lookUpAgain(result: TestResult): TestResult {
  const modelInfo = aircraftModelService.getModelInfo(result.aircraftType, result.callsign)
  return { ...result, modelInfo, state: stateAfterWait(modelInfo) }
}

/**
 * Looks a result up again at each finished conversion for as long as its own still runs.
 *
 * @param result - The result shown now
 * @param onResult - Gets each newer result
 * @returns Stops following, or nothing when there is no conversion to follow
 */
function followConversion(result: TestResult, onResult: (result: TestResult) => void): (() => void) | undefined {
  if (result.state !== 'converting') return undefined
  const update = () => onResult(lookUpAgain(result))
  window.addEventListener('model-conversion-complete', update)
  // The conversion may have finished before the listener was there
  const now = lookUpAgain(result)
  if (now.state !== 'converting') onResult(now)
  return () => window.removeEventListener('model-conversion-complete', update)
}

/** How a match reads in the table and the test result */
interface MatchDisplay {
  label: string
  className: string
}

// Map internal match types to user-friendly display names
const getMatchTypeDisplay = (matchType: string): MatchDisplay => {
  switch (matchType) {
    case 'exact':
      return { label: 'exact', className: 'exact' }
    case 'closest':
      return { label: 'closest', className: 'closest' }
    case 'pending':
      return { label: 'converting...', className: 'pending' }
    default:
      return { label: 'fallback', className: 'fallback' }
  }
}

/** The match of a test result */
function testMatchDisplay({ modelInfo, state }: TestResult): MatchDisplay {
  if (state === 'converting') return { label: 'still converting', className: 'pending' }
  if (state === 'notConverted') return { label: 'not converted', className: 'fallback' }
  return getMatchTypeDisplay(modelInfo.matchType)
}

interface FindModelButtonProps {
  hasType: boolean
  isLoading: boolean
  onClick: () => void
}

export function FindModelButton({ hasType, isLoading, onClick }: FindModelButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!hasType || isLoading}
      title={hasType ? undefined : 'Enter an aircraft type first'}
      className={`model-test-button ${isLoading ? 'loading' : ''}`}
    >
      {isLoading ? 'Converting...' : 'Find model'}
    </button>
  )
}

function ModelMatchingModal({ onClose }: ModelMatchingModalProps) {
  // Use timeline store - unified data source that works on both host and remote clients
  const timelines = useAircraftTimelineStore((state) => state.timelines)
  const aircraftDataRadiusNM = useSettingsStore((state) => state.memory.aircraftDataRadiusNM)
  const currentAirport = useAirportStore((state) => state.currentAirport)
  const towerHeight = useAirportStore((state) => state.towerHeight)
  const customTowerPosition = useAirportStore((state) => state.customTowerPosition)

  // Counter to force re-render when model conversions complete.
  // Read in the aircraftData useMemo deps below; setConversionVersion is fired from the
  // 'model-conversion-complete' event listener so the table refreshes as new models finish converting.
  const [conversionVersion, setConversionVersion] = useState(0)

  // Test panel state
  const [testAirline, setTestAirline] = useState('')
  const [testType, setTestType] = useState('')
  const [testCallsign, setTestCallsign] = useState('')
  const [testResult, setTestResult] = useState<TestResult | null>(null)
  const [isTestLoading, setIsTestLoading] = useState(false)

  // Preview modal state
  const [previewModel, setPreviewModel] = useState<ModelInfo | null>(null)

  // Listen for model conversion completions to refresh the table
  useEffect(() => {
    const handleConversionComplete = () => {
      // Increment version to trigger useMemo recalculation
      setConversionVersion((v) => v + 1)
    }

    window.addEventListener('model-conversion-complete', handleConversionComplete)
    return () => {
      window.removeEventListener('model-conversion-complete', handleConversionComplete)
    }
  }, [])

  // Follow the conversion of a result whose wait ended before it did
  useEffect(() => (testResult ? followConversion(testResult, setTestResult) : undefined), [testResult])

  // Run test lookup
  const runTest = useCallback(async () => {
    if (!testType.trim() || isTestLoading) return

    const airlineCode = testAirline.trim().toUpperCase() || null
    const aircraftType = testType.trim().toUpperCase()
    // Use explicit callsign if provided, otherwise generate from airline or default to GA registration
    const callsign = testCallsign.trim().toUpperCase() || (airlineCode ? `${airlineCode}999` : 'N12345')

    const result = await findTestModel({ aircraftType, callsign, airlineCode }, (pending) => {
      setIsTestLoading(true)
      setTestResult(pending)
    })
    setIsTestLoading(false)
    setTestResult(result)
    // Open preview modal only if model is ready or converted
    if (result.modelInfo.matchType !== 'pending') {
      setPreviewModel(result.modelInfo)
    }
  }, [testAirline, testType, testCallsign, isTestLoading])

  // Build model matching data for aircraft within range of current airport.
  // Uses timeline store - unified data source that works on both host and remote clients.
  // biome-ignore lint/correctness/useExhaustiveDependencies: conversionVersion is bumped on model-conversion-complete to force this useMemo to re-run; without it, newly-converted models never appear in the table.
  const aircraftData = useMemo<AircraftModelData[]>(() => {
    // No airport selected = no aircraft to show
    if (!currentAirport) {
      return []
    }

    const towerPos = getTowerPosition(currentAirport, towerHeight, customTowerPosition ?? undefined)
    const towerAltFeet = (currentAirport.elevation || 0) + towerHeight / 0.3048

    return Array.from(timelines.values())
      .filter((timeline) => {
        // Use latest observation for distance calculation
        const lastObs = timeline.observations[timeline.observations.length - 1]
        if (!lastObs) return false

        const distance = calculateDistanceNM(
          towerPos.latitude,
          towerPos.longitude,
          lastObs.latitude,
          lastObs.longitude,
          towerAltFeet,
          lastObs.altitude * 3.28084, // Convert meters to feet
        )
        return distance <= aircraftDataRadiusNM
      })
      .map((timeline) => {
        const aircraftType = timeline.metadata.aircraftType
        const modelInfo = aircraftModelService.getModelInfo(aircraftType, timeline.callsign)
        return {
          callsign: timeline.callsign,
          aircraftType: aircraftType || 'N/A',
          modelInfo,
        }
      })
      .sort((a, b) => a.callsign.localeCompare(b.callsign))
  }, [timelines, currentAirport, towerHeight, customTowerPosition, aircraftDataRadiusNM, conversionVersion])

  // Format scale for display
  const formatScale = (scale: { x: number; y: number; z: number }): { text: string; isScaled: boolean } => {
    const isUniform = Math.abs(scale.x - 1) < 0.001 && Math.abs(scale.y - 1) < 0.001 && Math.abs(scale.z - 1) < 0.001

    if (isUniform) {
      return { text: '1.00', isScaled: false }
    }

    // Show non-uniform scale
    return {
      text: `${scale.x.toFixed(2)}×${scale.y.toFixed(2)}×${scale.z.toFixed(2)}`,
      isScaled: true,
    }
  }

  // Extract display-friendly model name from ModelInfo
  // MSFS models: Use matchedModel directly (e.g., "FSLTL_FAIB_B738_American")
  // FSLTL: "...fsltl/B738/AAL/model.glb" -> "B738/AAL"
  // Built-in: "./b738.glb" -> "b738"
  const getModelName = (modelInfo: ModelInfo): { name: string; variationName?: string } => {
    // For FSLTL/MSFS converted models, use matchedModel directly
    // This contains the clean model name like "FSLTL_FAIB_B738_American"
    if (modelInfo.isFsltl && modelInfo.matchedModel) {
      return { name: modelInfo.matchedModel }
    }

    const modelUrl = modelInfo.modelUrl

    // Decode URL-encoded characters (e.g., %5C -> \, %3A -> :)
    const decodedUrl = decodeURIComponent(modelUrl)

    // Check for FSLTL path pattern (contains fsltl folder)
    // Handle both forward and back slashes, and asset:// protocol URLs
    const fsltlMatch = decodedUrl.match(/fsltl[/\\]([^/\\]+)[/\\]([^/\\]+)[/\\]model\.glb$/i)
    if (fsltlMatch) {
      const [, aircraftType, variant] = fsltlMatch
      // If variant is "base", just show the type
      const name = variant.toLowerCase() === 'base' ? aircraftType : `${aircraftType}/${variant}`
      return { name, variationName: modelInfo.vmrVariationName }
    }

    // Built-in model pattern
    const builtInMatch = decodedUrl.match(/\.\/(.+)\.glb$/)
    return { name: builtInMatch ? builtInMatch[1] : modelUrl }
  }

  // Check if scale should be shown (only for 'closest' matches that have non-uniform scaling)
  const shouldShowScale = (modelInfo: ModelInfo): boolean => {
    return modelInfo.matchType === 'closest'
  }

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="settings-modal-overlay">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
      <div className="settings-modal model-matching-modal" role="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <h2>Model matching</h2>
          <button type="button" className="close-button" onClick={onClose}>
            &times;
          </button>
        </div>

        <div className="model-matching-summary">
          {aircraftData.length} aircraft within {aircraftDataRadiusNM} nm
        </div>

        {/* Model Matching Tester */}
        <div className="model-test-panel">
          <div className="model-test-inputs">
            <input
              type="text"
              placeholder="Airline (e.g., UAL)"
              value={testAirline}
              onChange={(e) => setTestAirline(e.target.value)}
              className="model-test-input"
              maxLength={4}
              disabled={isTestLoading}
            />
            <input
              type="text"
              placeholder="Type (e.g., B738)"
              value={testType}
              onChange={(e) => setTestType(e.target.value)}
              className="model-test-input"
              maxLength={4}
              onKeyDown={(e) => e.key === 'Enter' && runTest()}
              disabled={isTestLoading}
            />
            <input
              type="text"
              placeholder="Callsign (e.g., N12345)"
              value={testCallsign}
              onChange={(e) => setTestCallsign(e.target.value)}
              className="model-test-input callsign-input"
              maxLength={10}
              onKeyDown={(e) => e.key === 'Enter' && runTest()}
              disabled={isTestLoading}
            />
            <FindModelButton hasType={testType.trim() !== ''} isLoading={isTestLoading} onClick={runTest} />
          </div>
          {testResult && (
            <div className="model-test-result">
              <div className="model-test-result-row">
                <span className="model-test-label">Callsign:</span>
                <span className="model-test-value">{testResult.callsign}</span>
              </div>
              <div className="model-test-result-row">
                <span className="model-test-label">Type:</span>
                <span className="model-test-value">{testResult.aircraftType}</span>
              </div>
              <div className="model-test-result-row">
                <span className="model-test-label">Model:</span>
                <span className="model-test-value model-name">{getModelName(testResult.modelInfo).name}</span>
              </div>
              <div className="model-test-result-row">
                <span className="model-test-label">Match:</span>
                <span className={`match-badge ${testMatchDisplay(testResult).className}`}>
                  {testMatchDisplay(testResult).label}
                </span>
              </div>
              {testResult.modelInfo.matchType === 'closest' && (
                <div className="model-test-result-row">
                  <span className="model-test-label">Scale:</span>
                  <span className="model-test-value scale-value scaled">
                    {formatScale(testResult.modelInfo.scale).text}
                  </span>
                </div>
              )}
              {testResult.vmrAlternatives.length > 0 && (
                <div className="model-test-result-row">
                  <span className="model-test-label">VMR models:</span>
                  <span className="model-test-value vmr-alternatives">{testResult.vmrAlternatives.join(', ')}</span>
                </div>
              )}
              <div className="model-test-result-row">
                <span className="model-test-label">File:</span>
                <span className="model-test-value model-url" title={testResult.modelInfo.modelUrl}>
                  {testResult.modelInfo.modelUrl}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="model-matching-table-container">
          {aircraftData.length === 0 ? (
            <div className="model-matching-empty">No aircraft in range</div>
          ) : (
            <table className="model-matching-table">
              <thead>
                <tr>
                  <th>Callsign</th>
                  <th>Type</th>
                  <th>Model</th>
                  <th>Match</th>
                  <th>Scale</th>
                </tr>
              </thead>
              <tbody>
                {aircraftData.map((aircraft) => {
                  const matchDisplay = getMatchTypeDisplay(aircraft.modelInfo.matchType)
                  const modelDisplay = getModelName(aircraft.modelInfo)
                  const showScale = shouldShowScale(aircraft.modelInfo)
                  const scale = showScale ? formatScale(aircraft.modelInfo.scale) : null
                  return (
                    <tr
                      key={aircraft.callsign}
                      onClick={() => setPreviewModel(aircraft.modelInfo)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="callsign">{aircraft.callsign}</td>
                      <td className="type-code">{aircraft.aircraftType}</td>
                      <td
                        className="model-name"
                        title={modelDisplay.variationName ? `VMR: ${modelDisplay.variationName}` : undefined}
                      >
                        {modelDisplay.name}
                        {modelDisplay.variationName && (
                          <span className="variation-indicator" title={modelDisplay.variationName}>
                            *
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={`match-badge ${matchDisplay.className}`}>{matchDisplay.label}</span>
                      </td>
                      <td className={`scale-value ${scale?.isScaled ? 'scaled' : ''}`}>{scale ? scale.text : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Model Preview Modal */}
        {previewModel && <ModelPreviewModal modelInfo={previewModel} onClose={() => setPreviewModel(null)} />}
      </div>
    </div>
  )
}

export default ModelMatchingModal
