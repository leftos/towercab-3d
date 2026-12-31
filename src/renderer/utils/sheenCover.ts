import { easedFogCover, type FogEase, NO_FOG_EASE } from '@/utils/weatherStage'

/**
 * The cover the sheen on wet ground goes by. While fog is drawn it is the fog's own, the same number in every frame.
 * Without fog, where the fog's cover applies at once, it eases by itself over the same time.
 */

/** What the sheen's cover is worked out from */
export interface SheenCoverSource {
  /** Density of the fog drawn, per meter */
  fogDensity: number
  /** The fog's cover as drawn, 0 to 1 */
  fogCover: number
  /** The cover the weather asks for, 0 to 1 */
  targetCover: number
  airportIcao: string | null
  /** Whether the store holds any weather */
  hasWeather: boolean
}

/** The sheen's cover of one viewport: stepped once a frame, read by its light */
export class SheenCover {
  private ease: FogEase = NO_FOG_EASE
  private target = 0
  private airportIcao: string | null = null
  private hasWeather = false
  private readonly source: () => SheenCoverSource

  /** @param source - Asked at every step and read */
  constructor(source: () => SheenCoverSource) {
    this.source = source
  }

  /**
   * Takes this frame's cover. A new airport and the first weather of a place apply at once; every later change eases.
   *
   * @param nowMs - Current time
   */
  step(nowMs: number): void {
    const { fogDensity, fogCover, targetCover, airportIcao, hasWeather } = this.source()
    const isNewPlace = !this.hasWeather || airportIcao !== this.airportIcao
    if (fogDensity > 0) this.easeFrom(fogCover, targetCover, nowMs)
    else if (isNewPlace) this.ease = NO_FOG_EASE
    else if (targetCover !== this.target)
      this.easeFrom(easedFogCover(this.ease, this.target, nowMs), targetCover, nowMs)
    this.target = targetCover
    this.airportIcao = airportIcao
    this.hasWeather = hasWeather
  }

  /** The cover to draw at `nowMs`, 0 to 1 */
  at(nowMs: number): number {
    const { fogDensity, fogCover } = this.source()
    return fogDensity > 0 ? fogCover : easedFogCover(this.ease, this.target, nowMs)
  }

  private easeFrom(shown: number, target: number, nowMs: number): void {
    this.ease = { ...NO_FOG_EASE, coverGap: shown - target, startMs: nowMs }
  }
}
