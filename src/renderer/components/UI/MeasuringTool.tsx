import * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { type Measurement, type MeasurePoint, useMeasureStore } from '@/stores/measureStore'
import { isCoarsePointer } from '@/utils/deviceDetection'
import { addGroundLine } from '@/utils/groundLine'
import './MeasuringTool.css'

interface MeasuringToolProps {
  cesiumViewer: Cesium.Viewer | null
}

/** Takes away what was drawn */
type Remove = () => void

function formatDistance(meters: number): string {
  const nm = meters / 1852
  const feet = meters * 3.28084
  const km = meters / 1000

  if (meters < 1000) {
    return `${Math.round(meters)} m (${Math.round(feet)} ft)`
  } else if (nm < 1) {
    return `${km.toFixed(2)} km (${Math.round(feet).toLocaleString()} ft)`
  } else {
    return `${nm.toFixed(2)} nm (${km.toFixed(2)} km)`
  }
}

function addEntity(viewer: Cesium.Viewer, options: Cesium.Entity.ConstructorOptions): Remove {
  const entity = viewer.entities.add(options)
  return () => {
    viewer.entities.remove(entity)
  }
}

function pointOptions(pixelSize: number, color: Cesium.Color): Cesium.PointGraphics.ConstructorOptions {
  return {
    pixelSize,
    color,
    outlineColor: Cesium.Color.WHITE,
    outlineWidth: 2,
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  }
}

function labelOptions(
  meters: number,
  look: Pick<Cesium.LabelGraphics.ConstructorOptions, 'font' | 'fillColor' | 'pixelOffset'>,
): Cesium.LabelGraphics.ConstructorOptions {
  return {
    ...look,
    text: formatDistance(meters),
    outlineColor: Cesium.Color.BLACK,
    outlineWidth: 2,
    style: Cesium.LabelStyle.FILL_AND_OUTLINE,
    showBackground: true,
    backgroundColor: new Cesium.Color(0, 0, 0, 0.6),
    backgroundPadding: new Cesium.Cartesian2(6, 4),
    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  }
}

function midpointOf(a: MeasurePoint, b: MeasurePoint): Cesium.Cartesian3 {
  return Cesium.Cartesian3.midpoint(a.cartesian, b.cartesian, new Cesium.Cartesian3())
}

/** Draws a completed measurement on the globe */
function drawMeasurement(viewer: Cesium.Viewer, { id, point1, point2, distanceMeters }: Measurement): Remove {
  const point = pointOptions(10, Cesium.Color.CYAN)
  const look = { font: '14px sans-serif', fillColor: Cesium.Color.WHITE, pixelOffset: new Cesium.Cartesian2(0, -10) }
  const label = labelOptions(distanceMeters, look)
  const removes = [
    addEntity(viewer, { id: `measure_${id}_p1`, position: point1.cartesian, point }),
    addEntity(viewer, { id: `measure_${id}_p2`, position: point2.cartesian, point }),
    addGroundLine(viewer.scene, {
      positions: [point1.cartesian, point2.cartesian],
      width: 3,
      color: Cesium.Color.CYAN,
      dashLength: 16,
    }),
    addEntity(viewer, { id: `measure_${id}_label`, position: midpointOf(point1, point2), label }),
  ]
  return () => {
    for (const remove of removes) remove()
  }
}

/** Draws the line and the distance from the first point to where the pointer is */
function drawPreview(viewer: Cesium.Viewer, from: MeasurePoint, to: MeasurePoint, meters: number | null): Remove[] {
  const line = addGroundLine(viewer.scene, {
    positions: [from.cartesian, to.cartesian],
    width: 2,
    color: Cesium.Color.YELLOW.withAlpha(0.7),
    dashLength: 12,
  })
  if (meters === null) return [line]
  const look = { font: '13px sans-serif', fillColor: Cesium.Color.YELLOW, pixelOffset: new Cesium.Cartesian2(0, -8) }
  const label = labelOptions(meters, look)
  return [line, addEntity(viewer, { id: 'measure_preview_label', position: midpointOf(from, to), label })]
}

/** Keeps the completed measurements drawn on the globe */
function useMeasurementDrawings(viewer: Cesium.Viewer | null, measurements: readonly Measurement[]): void {
  const drawnRef = useRef(new Map<string, Remove>())

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const drawn = drawnRef.current
    const ids = new Set(measurements.map(({ id }) => id))
    for (const [id, remove] of drawn) {
      if (ids.has(id)) continue
      remove()
      drawn.delete(id)
    }
    for (const measurement of measurements) {
      if (!drawn.has(measurement.id)) drawn.set(measurement.id, drawMeasurement(viewer, measurement))
    }
  }, [viewer, measurements])

  useEffect(() => {
    const drawn = drawnRef.current
    return () => {
      if (viewer && !viewer.isDestroyed()) {
        for (const remove of drawn.values()) remove()
      }
      drawn.clear()
    }
  }, [viewer])
}

/** Draws the measurement in progress on the globe: its first point, and the way from there to the pointer */
function usePreviewDrawing(viewer: Cesium.Viewer | null): void {
  const pendingPoint = useMeasureStore((state) => state.pendingPoint)
  const previewPoint = useMeasureStore((state) => state.previewPoint)
  const previewDistance = useMeasureStore((state) => state.previewDistance)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !pendingPoint) return
    const point = pointOptions(12, Cesium.Color.YELLOW)
    const removes = [addEntity(viewer, { id: 'measure_pending_point', position: pendingPoint.cartesian, point })]
    if (previewPoint) removes.push(...drawPreview(viewer, pendingPoint, previewPoint, previewDistance))
    return () => {
      if (viewer.isDestroyed()) return
      for (const remove of removes) remove()
    }
  }, [viewer, pendingPoint, previewPoint, previewDistance])
}

/** What to do next, or the distance to the pointer */
function MeasuringStep() {
  const pendingPoint = useMeasureStore((state) => state.pendingPoint)
  const previewPoint = useMeasureStore((state) => state.previewPoint)
  const previewDistance = useMeasureStore((state) => state.previewDistance)

  if (!pendingPoint) return <p className="measuring-hint">Click on the terrain to start measuring</p>
  if (!previewPoint) return <p className="measuring-hint">Click the second point (Esc to cancel)</p>
  if (previewDistance === null) return null
  return (
    <div className="measuring-preview">
      <span className="measuring-label">Preview:</span>
      <span className="measuring-value preview">{formatDistance(previewDistance)}</span>
    </div>
  )
}

function MeasuringTool({ cesiumViewer }: MeasuringToolProps) {
  const isActive = useMeasureStore((state) => state.isActive)
  const measurements = useMeasureStore((state) => state.measurements)
  const stopMeasuring = useMeasureStore((state) => state.stopMeasuring)
  const clearAllMeasurements = useMeasureStore((state) => state.clearAllMeasurements)
  useMeasurementDrawings(cesiumViewer, measurements)
  usePreviewDrawing(cesiumViewer)

  // Don't render UI if not active and no measurements
  if (!isActive && measurements.length === 0) return null

  const showRemoveHint = !isCoarsePointer()

  return (
    <div className="measuring-tool">
      <div className="measuring-header">
        <span className="measuring-title">Measuring tool</span>
        <button type="button" className="measuring-close" onClick={stopMeasuring} title="Close measuring tool">
          &times;
        </button>
      </div>

      <div className="measuring-content">
        {isActive && <MeasuringStep />}

        {measurements.length > 0 && (
          <div className="measuring-list">
            <div className="measuring-list-header">
              <span>Measurements ({measurements.length})</span>
              <button type="button" className="measuring-clear-all" onClick={clearAllMeasurements}>
                Clear all
              </button>
            </div>
            {measurements.map((m, index) => (
              <div key={m.id} className="measuring-item">
                <span className="measuring-item-number">{index + 1}.</span>
                <span className="measuring-item-value">{formatDistance(m.distanceMeters)}</span>
                {showRemoveHint && <span className="measuring-item-hint">(right-click an end point to remove)</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default MeasuringTool
