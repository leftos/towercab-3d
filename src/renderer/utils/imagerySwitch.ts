import type { ImageryAdjustments, ImageryProviderType } from '@/types'
import { DEFAULT_IMAGERY_ADJUSTMENTS } from '@/types'

export interface AdjustableImageryLayer {
  hue: number
  saturation: number
  brightness: number
  contrast: number
  destroy?(): void
}

export interface ImageryLayerCollection<L extends AdjustableImageryLayer> {
  readonly length: number
  get(index: number): L | undefined
  add(layer: L, index: number): void
  remove(layer: L, destroy: boolean): void
}

export interface GoogleLayer<L extends AdjustableImageryLayer, P> {
  layer: L
  provider: P
}

export interface ImagerySwitchDeps<L extends AdjustableImageryLayer, P> {
  layers: ImageryLayerCollection<L>
  createGoogleLayer(apiKey: string): Promise<GoogleLayer<L, P>>
  createBingLayer(): Promise<L>
  beginCopyrightSwitch(): (googleProvider: P) => void
  notify?(text: string, googleKey: string): void
  onGoogleLoaded?(apiKey: string): void
  isDestroyed?(): boolean
}

export interface ImagerySelection {
  provider: ImageryProviderType
  googleMapsApiKey: string
  cesiumIonToken: string
  cesiumAdjustments: ImageryAdjustments
  googleAdjustments: ImageryAdjustments
}

export interface ImagerySwitch {
  select(selection: ImagerySelection): void
  dispose(): void
}

const PROVIDER_NAMES: Record<ImageryProviderType, string> = {
  cesium: 'Cesium Ion (Bing Maps)',
  google: 'Google',
}

const REFUSAL_STATUSES = new Set([400, 401, 403])

function applyAdjustments(layer: AdjustableImageryLayer, adjustments: ImageryAdjustments): void {
  layer.hue = (adjustments.hueShift * Math.PI) / 180
  layer.saturation = adjustments.saturation
  layer.brightness = adjustments.brightness
  layer.contrast = adjustments.contrast
}

function sameAdjustments(a: ImageryAdjustments, b: ImageryAdjustments): boolean {
  return (
    a.hueShift === b.hueShift &&
    a.saturation === b.saturation &&
    a.brightness === b.brightness &&
    a.contrast === b.contrast
  )
}

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const status = (error as { statusCode?: unknown }).statusCode
  return typeof status === 'number' ? status : undefined
}

function logFailure(provider: ImageryProviderType, error: unknown): void {
  console.error(
    `[useImageryProvider] Failed to load ${PROVIDER_NAMES[provider]} imagery: status ${statusOf(error) ?? 'no status'}`,
  )
}

function failureMessage(status: number | undefined, fallbackShown: boolean): string {
  const refused = status !== undefined && REFUSAL_STATUSES.has(status)
  const firstHalf = refused ? 'Google refused the Maps key' : 'Google imagery could not be loaded'
  if (!fallbackShown) return `${firstHalf}, and no other imagery is available.`
  if (refused) return `${firstHalf}, so Bing imagery is shown. Check the key in Settings.`
  return `${firstHalf}, so Bing imagery is shown.`
}

function warnMissingCredential(provider: ImageryProviderType): void {
  console.warn(
    provider === 'google'
      ? '[useImageryProvider] Google Maps selected but no API key provided'
      : '[useImageryProvider] Cesium Ion selected but no token provided',
  )
}

function choiceKey(selection: ImagerySelection): string {
  const credential = selection.provider === 'google' ? selection.googleMapsApiKey : selection.cesiumIonToken
  return `${selection.provider}\u0000${credential}`
}

function missingCredential(selection: ImagerySelection): ImageryProviderType | null {
  if (selection.provider === 'google' && !selection.googleMapsApiKey) return 'google'
  if (selection.provider === 'cesium' && !selection.cesiumIonToken) return 'cesium'
  return null
}

class ImagerySwitcher<L extends AdjustableImageryLayer, P> implements ImagerySwitch {
  private readonly deps: ImagerySwitchDeps<L, P>
  private readonly layers: ImageryLayerCollection<L>
  private readonly isDestroyed: () => boolean
  private disposed = false
  private generation = 0
  private currentChoice: string | null = null
  private lastMissingKey: string | null = null
  private cesiumAdjustments: ImageryAdjustments = DEFAULT_IMAGERY_ADJUSTMENTS
  private googleAdjustments: ImageryAdjustments = DEFAULT_IMAGERY_ADJUSTMENTS
  private shownProvider: ImageryProviderType | null = null
  private shownLayer: L | null = null
  private shownAdjustments: ImageryAdjustments | null = null
  private fallbackToken: string | null = null

  constructor(deps: ImagerySwitchDeps<L, P>) {
    this.deps = deps
    this.layers = deps.layers
    this.isDestroyed = deps.isDestroyed ?? (() => false)
  }

  select(selection: ImagerySelection): void {
    if (this.isGone()) return

    const key = choiceKey(selection)
    if (key === this.currentChoice) {
      this.lastMissingKey = null
      this.storeAdjustments(selection)
      this.applyShownAdjustments()
      return
    }

    const missing = missingCredential(selection)
    if (missing !== null) {
      this.storeAdjustments(selection)
      this.applyShownAdjustments()
      if (this.lastMissingKey !== key) {
        this.lastMissingKey = key
        warnMissingCredential(missing)
      }
      return
    }

    this.lastMissingKey = null
    this.storeAdjustments(selection)
    this.currentChoice = key
    this.generation += 1
    const myGeneration = this.generation
    const showCopyright = this.deps.beginCopyrightSwitch()
    if (this.adoptFallback(selection)) return
    if (selection.provider === 'google') {
      this.attemptGoogle(selection, myGeneration, showCopyright)
    } else {
      this.attemptBing(myGeneration)
    }
  }

  dispose(): void {
    this.disposed = true
    this.generation += 1
  }

  private isGone(): boolean {
    return this.disposed || this.isDestroyed()
  }

  private isCurrent(myGeneration: number): boolean {
    return !this.isGone() && myGeneration === this.generation
  }

  private notify(text: string, googleKey: string): void {
    this.deps.notify?.(text, googleKey)
  }

  private adjustmentsFor(provider: ImageryProviderType): ImageryAdjustments {
    return provider === 'google' ? this.googleAdjustments : this.cesiumAdjustments
  }

  private storeAdjustments(selection: ImagerySelection): void {
    this.cesiumAdjustments = selection.cesiumAdjustments ?? DEFAULT_IMAGERY_ADJUSTMENTS
    this.googleAdjustments = selection.googleAdjustments ?? DEFAULT_IMAGERY_ADJUSTMENTS
  }

  private applyShownAdjustments(): void {
    if (this.shownProvider === null) return
    const base = this.layers.length > 0 ? this.layers.get(0) : undefined
    if (!base) return
    const adjustments = this.adjustmentsFor(this.shownProvider)
    if (this.shownAdjustments && sameAdjustments(adjustments, this.shownAdjustments)) return
    applyAdjustments(base, adjustments)
    this.shownAdjustments = { ...adjustments }
  }

  private replaceBaseLayer(layer: L, provider: ImageryProviderType, fallback: string | null): void {
    const adjustments = this.adjustmentsFor(provider)
    applyAdjustments(layer, adjustments)
    const old = this.layers.length > 0 ? this.layers.get(0) : undefined
    if (old) this.layers.remove(old, true)
    this.layers.add(layer, 0)
    this.shownProvider = provider
    this.shownLayer = layer
    this.shownAdjustments = { ...adjustments }
    this.fallbackToken = fallback
  }

  private destroyUnused(layer: L): void {
    layer.destroy?.()
  }

  private isFallbackShowing(): boolean {
    return this.shownProvider === 'cesium' && this.shownLayer !== null && this.layers.get(0) === this.shownLayer
  }

  private adoptFallback(selection: ImagerySelection): boolean {
    if (selection.provider !== 'cesium' || this.fallbackToken === null) return false
    if (this.fallbackToken !== selection.cesiumIonToken || !this.isFallbackShowing()) return false
    this.fallbackToken = null
    this.applyShownAdjustments()
    return true
  }

  private onGoogleReady(
    result: GoogleLayer<L, P>,
    apiKey: string,
    myGeneration: number,
    showCopyright: (provider: P) => void,
  ): void {
    if (!this.isCurrent(myGeneration)) {
      this.destroyUnused(result.layer)
      return
    }
    this.replaceBaseLayer(result.layer, 'google', null)
    this.deps.onGoogleLoaded?.(apiKey)
    showCopyright(result.provider)
    console.log('[useImageryProvider] Switched to Google Maps satellite imagery')
  }

  private attemptGoogle(selection: ImagerySelection, myGeneration: number, showCopyright: (provider: P) => void) {
    const apiKey = selection.googleMapsApiKey
    let pending: Promise<GoogleLayer<L, P>>
    try {
      pending = this.deps.createGoogleLayer(apiKey)
    } catch (error) {
      this.onGoogleFailure(error, selection.cesiumIonToken, apiKey, myGeneration)
      return
    }
    pending.then(
      (result) => this.onGoogleReady(result, apiKey, myGeneration, showCopyright),
      (error) => this.onGoogleFailure(error, selection.cesiumIonToken, apiKey, myGeneration),
    )
  }

  private onGoogleFailure(error: unknown, fallbackIonToken: string, apiKey: string, myGeneration: number): void {
    if (!this.isCurrent(myGeneration)) return
    logFailure('google', error)
    const googleStatus = statusOf(error)
    if (!fallbackIonToken) {
      this.notify(failureMessage(googleStatus, false), apiKey)
      return
    }
    console.log('[useImageryProvider] Falling back to Cesium Ion')
    this.attemptFallback(apiKey, fallbackIonToken, googleStatus, myGeneration)
  }

  private attemptFallback(apiKey: string, token: string, googleStatus: number | undefined, myGeneration: number): void {
    const onReady = (layer: L) => {
      if (!this.isCurrent(myGeneration)) {
        this.destroyUnused(layer)
        return
      }
      this.replaceBaseLayer(layer, 'cesium', token)
      this.notify(failureMessage(googleStatus, true), apiKey)
      console.log('[useImageryProvider] Switched to Cesium Ion (Bing Maps)')
    }
    const onFailed = (error: unknown) => {
      if (!this.isCurrent(myGeneration)) return
      logFailure('cesium', error)
      this.notify(failureMessage(googleStatus, false), apiKey)
    }
    let pending: Promise<L>
    try {
      pending = this.deps.createBingLayer()
    } catch (error) {
      onFailed(error)
      return
    }
    pending.then(onReady, onFailed)
  }

  private onBingReady(layer: L, myGeneration: number): void {
    if (!this.isCurrent(myGeneration)) {
      this.destroyUnused(layer)
      return
    }
    this.replaceBaseLayer(layer, 'cesium', null)
    console.log('[useImageryProvider] Switched to Cesium Ion (Bing Maps)')
  }

  private onBingFailure(error: unknown, myGeneration: number): void {
    if (!this.isCurrent(myGeneration)) return
    logFailure('cesium', error)
  }

  private attemptBing(myGeneration: number): void {
    let pending: Promise<L>
    try {
      pending = this.deps.createBingLayer()
    } catch (error) {
      this.onBingFailure(error, myGeneration)
      return
    }
    pending.then(
      (layer) => this.onBingReady(layer, myGeneration),
      (error) => this.onBingFailure(error, myGeneration),
    )
  }
}

export function createImagerySwitch<L extends AdjustableImageryLayer, P>(deps: ImagerySwitchDeps<L, P>): ImagerySwitch {
  return new ImagerySwitcher(deps)
}
