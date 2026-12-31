import { useRef } from 'react'
import { useBinocularFrame } from '@/hooks/useBinocularFrame'
import { useBinocularStore } from '@/stores/binocularStore'
import { formatStrength, frameOpacity, frameScale } from '@/utils/binoculars'
import './BinocularOverlay.css'

/** What stands over this window's view while it is zoomed: the frame of two round fields, and the strength */
function BinocularOverlay() {
  const progress = useBinocularStore((state) => state.progress)
  const strength = useBinocularStore((state) => state.strength)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const isShown = progress > 0

  useBinocularFrame(canvasRef)

  return (
    <div className="binocular-overlay" hidden={!isShown}>
      <canvas
        ref={canvasRef}
        className="binocular-frame"
        style={{ transform: `scale(${frameScale(progress)})`, opacity: frameOpacity(progress) }}
      />
      <div className="binocular-strength" style={{ opacity: progress }}>
        {formatStrength(strength)}
      </div>
    </div>
  )
}

export default BinocularOverlay
