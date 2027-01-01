/**
 * Draws the tug of each aircraft being pushed back at the nose of the model the aircraft hook shows.
 */

import * as Cesium from 'cesium'
import { type RefObject, useEffect, useRef } from 'react'
import { TUG_BEACON_FLASHES_PER_MINUTE } from '@/constants/pushbackTug'
import { getModelColorBlendAmount, getModelColorRgb } from '@/constants/rendering'
import { getAircraftDataSource } from '@/hooks/useAircraftDataSource'
import { aircraftModelLoads } from '@/hooks/useAircraftModels'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import { runwayService } from '@/services/RunwayService'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { droppedOf } from '@/stores/droppedSamples'
import { lastObservedBy } from '@/stores/observationSearch'
import { useReplayStore } from '@/stores/replayStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { drawnTimelines } from '@/stores/timeline/recordedTimelines'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'
import type { Runway } from '@/types/airport'
import type { TugsHandle } from '@/types/harness'
import type { DrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import { hasBackwardStep, tugKindFor } from '@/utils/aircraft/pushbackTug'
import { isOnRunway } from '@/utils/aircraft/runwayGeometry'
import { calculateHorizontalDistance } from '@/utils/cameraGeometry'
import type { NoseWheelData } from '@/utils/gltf/types'
import { getModelGroundData } from '@/utils/gltfAnimationParser'
import { lampLit } from '@/utils/lampFlash'
import type { OutsideLight } from '@/utils/naturalLight'
import { NoseWheels } from '@/utils/noseWheelSteering'
import { performanceMonitor } from '@/utils/performanceMonitor'
import {
  aircraftLight,
  applyAircraftLight,
  createTugShader,
  LAMP_ON_UNIFORM,
  NIGHT_GLOW_UNIFORM,
  sceneryNightGlow,
} from '@/utils/sceneryLight'
import { aircraftColorShare } from '@/utils/surfaceLight'
import { createNodePoses, nodePoses, noseOf, tugModelMatrix } from '@/utils/tugModel'
import type { TugNose } from '@/utils/tugPlacement'
import { poseTugNodes, TUG_POOL_SIZE, TugPool } from '@/utils/tugPool'
import { pinPlace, type TugReport, tugReport, type WhyNoTug, whyNoTug } from '@/utils/tugReport'
import { createTugTracker, type TrackedTug, type TugTrackerInput } from '@/utils/tugTracker'

/** How far a tug or its aircraft moves before the ground under them is asked for again */
const GROUND_STEP_M = 0.25

/** While the globe loads tiles, the ground is asked for again in every so many frames */
const GROUND_LOADING_FRAMES = 10

/** The most the ground under a tug is taken to differ from that under its aircraft */
const MAX_GROUND_DIFFERENCE_M = 1

/** What the tugs are drawn by in a frame */
interface TugLook {
  /** The aircraft the frame shows, by callsign */
  drawnRef: RefObject<Map<string, DrawnAircraft>>
  outsideLight: OutsideLight
  /** The brightness of the built-in aircraft models */
  brightness: number
}

interface Place {
  latitude: number
  longitude: number
}

/** What is kept of an aircraft from frame to frame beside the tracker's memory */
interface TugRecord {
  callsign: string
  samples: AircraftObservation[] | null
  /** Whether the tracker has been asked about it: it is then asked for good, so that a dropped feed's tug still fades */
  isTracked: boolean
  /** The type isTugType was last worked out for */
  typeCode: string | null
  isTugType: boolean
  nose: TugNose
  /** What the nose was read from */
  noseWheel: NoseWheelData | null
  rotationOffset: number
  scaleX: number
  scaleY: number
  /** Where the ground was last asked for */
  tugAskedAt: Place
  aircraftAskedAt: Place
  /** The ground under the tug less that under the aircraft, 0 while either is unknown */
  groundDifferenceM: number
  /** The groundRevision it was asked in, or null before the first time */
  groundRevision: number | null
  hasLoggedError: boolean
  /** The aircraft and its tug in this frame, and how far from the camera */
  aircraft: DrawnAircraft | null
  tug: TrackedTug | null
  cameraDistance: number
  /** Whether the tug's model showed in this frame */
  isDrawn: boolean
}

const newRecord = (callsign: string): TugRecord => ({
  callsign,
  samples: null,
  isTracked: false,
  typeCode: null,
  isTugType: false,
  nose: { aheadM: 0, rightM: 0, tipAheadM: 0, rule: 'table' },
  noseWheel: null,
  rotationOffset: 0,
  scaleX: 1,
  scaleY: 1,
  tugAskedAt: { latitude: 0, longitude: 0 },
  aircraftAskedAt: { latitude: 0, longitude: 0 },
  groundDifferenceM: 0,
  groundRevision: null,
  hasLoggedError: false,
  aircraft: null,
  tug: null,
  cameraDistance: 0,
  isDrawn: false,
})

const scratchCartographic = new Cesium.Cartographic()
const scratchPlace: Place = { latitude: 0, longitude: 0 }
const scratchPosition = new Cesium.Cartesian3()
const scratchColor = new Cesium.Color()

/** Whether the aircraft can have a tug at all, as far as is known yet */
function canHaveTug(record: TugRecord, { observations, metadata }: AircraftTimeline): boolean {
  record.samples = observations
  // A search over a long recording costs much: one that never moves backward has no push to find
  if (!record.isTracked && !hasBackwardStep(observations)) return false
  if (!aircraftDimensionsService.isLoaded()) return true
  if (record.typeCode !== metadata.aircraftType) {
    record.typeCode = metadata.aircraftType
    record.isTugType = tugKindFor(metadata.aircraftType) !== null
  }
  return record.isTugType
}

/** The nose of the model on screen, or null while its file has not been read */
function noseFor(record: TugRecord, { url, placement }: DrawnAircraft): TugNose | null {
  const noseWheel = getModelGroundData(url)?.noseWheel
  if (!noseWheel) return null
  const { rotationOffset, scale } = placement
  const isSameModel = record.noseWheel === noseWheel && record.rotationOffset === rotationOffset
  if (isSameModel && record.scaleX === scale.x && record.scaleY === scale.y) return record.nose
  Object.assign(record, { noseWheel, rotationOffset, scaleX: scale.x, scaleY: scale.y })
  return noseOf(noseWheel, placement, record.nose)
}

function hasMoved(from: Place, { latitude, longitude }: Place): boolean {
  return calculateHorizontalDistance(from.latitude, from.longitude, latitude, longitude) > GROUND_STEP_M
}

/** The sample of an aircraft observed at a time: a stored one, or one that a drop of its feed took */
function sampleAt(callsign: string, samples: AircraftObservation[], time: number): AircraftObservation | undefined {
  const stored = lastObservedBy(samples, time)
  if (stored?.observedAt === time) return stored
  return droppedOf(callsign, null)?.observations.find(({ observedAt }) => observedAt === time)
}

function copyPlace({ latitude, longitude }: Place, result: Place): void {
  result.latitude = latitude
  result.longitude = longitude
}

/** The tugs of one viewer at one airport: what is remembered of them and the models they are drawn with */
class TugDrawing {
  private readonly viewer: Cesium.Viewer
  private readonly airportIcao: string | null
  /** What every tug model draws with */
  private readonly shader = createTugShader(0)
  private readonly pool: TugPool
  private readonly tracker = createTugTracker()
  private readonly records = new Map<string, TugRecord>()
  private readonly poses = createNodePoses()
  private readonly noseWheels = new NoseWheels()
  private timelines: Map<string, AircraftTimeline> | null = null
  /** The airport's runways, or null while they are not loaded */
  private runways: Runway[] | null = null
  private hasAskedForData = false
  /** Goes up when the globe's tiles may have changed the ground, and how many frames they have been loading for */
  private groundRevision = 0
  private loadingFrames = 0
  /** This frame's tugs, and their callsigns */
  private readonly shown: TugRecord[] = []
  /** This frame's tracked tugs, with those too far from the camera to be shown */
  private readonly tracked: TugRecord[] = []
  /** The aircraft this frame shows, or null before the first frame */
  private drawn: ReadonlyMap<string, DrawnAircraft> | null = null
  private readonly shownCallsigns = new Set<string>()
  /** The aircraft being asked about, and the tracker's input, filled anew for each */
  private asked: TugRecord | null = null
  private input: TugTrackerInput | null = null

  constructor(viewer: Cesium.Viewer, airportIcao: string | null) {
    this.viewer = viewer
    this.airportIcao = airportIcao
    this.pool = new TugPool(viewer, aircraftModelLoads.track, this.shader)
  }

  /** Draws one frame's tugs, for the aircraft that frame shows */
  draw(look: TugLook): void {
    const timelines = drawnTimelines(useAircraftTimelineStore.getState().timelines)
    if (timelines !== this.timelines) this.forgetAllBut(timelines)
    this.timelines = timelines
    if (!this.runways && runwayService.isLoaded()) this.runways = this.readRunways()
    this.watchGround()

    this.drawn = look.drawnRef.current
    this.shown.length = 0
    this.tracked.length = 0
    for (const [callsign, aircraft] of look.drawnRef.current) {
      const timeline = timelines.get(callsign)
      if (timeline) this.findTug(this.recordOf(callsign), aircraft, timeline)
    }
    this.noseWheels.endFrame()
    if (this.shown.length > TUG_POOL_SIZE) this.keepNearest()

    this.shownCallsigns.clear()
    for (const { callsign } of this.shown) this.shownCallsigns.add(callsign)
    this.pool.keepOnly(this.shownCallsigns)
    if (this.shown.length > 0) this.drawShown(look)
  }

  /** Forgets every aircraft, hides its tug and puts its nose wheel straight; the tug models stay for the next ones */
  forgetAll(): void {
    this.noseWheels.straightenAll()
    this.tracked.length = 0
    this.timelines = null
    this.forgetAllBut(new Map())
    this.pool.keepOnly(this.records)
  }

  destroy(): void {
    this.forgetAll()
    this.pool.destroy()
    this.shader.destroy()
  }

  /** The tugs tracked in the last frame */
  report(): TugReport[] {
    return this.tracked.map((record) => {
      const { callsign, aircraft, tug, isDrawn } = record
      if (!aircraft || !tug) throw new Error(`[Tugs] Too little is known of the tug of ${callsign}`)
      return tugReport({ callsign, tug, aircraftHeading: aircraft.heading, isDrawn })
    })
  }

  /** Whether an aircraft has a tug, and why not; loads nothing and leaves the tracker's memory as it is */
  why(callsign: string): WhyNoTug {
    const timeline = this.timelines?.get(callsign) ?? null
    const observations = timeline?.observations ?? []
    return whyNoTug({
      isSettingOn: true,
      timeline,
      isTracked: this.tracked.some((record) => record.callsign === callsign),
      aircraft: this.drawn?.get(callsign) ?? null,
      areDimensionsLoaded: aircraftDimensionsService.isLoaded(),
      areRunwaysLoaded: this.runways !== null,
      isOnRunwayAt: (time) => this.wasOnRunway(callsign, observations, time),
      heldSamples: this.tracker.heldSamples(callsign),
    })
  }

  private forgetAllBut(timelines: Map<string, AircraftTimeline>): void {
    this.tracker.keepOnly(timelines)
    for (const callsign of this.records.keys()) {
      if (timelines.has(callsign)) continue
      this.records.delete(callsign)
      this.pool.endPush(callsign)
    }
  }

  private recordOf(callsign: string): TugRecord {
    const known = this.records.get(callsign)
    if (known) return known
    const record = newRecord(callsign)
    this.records.set(callsign, record)
    return record
  }

  /** Adds the aircraft to this frame's list if it has a tug to draw */
  private findTug(record: TugRecord, aircraft: DrawnAircraft, timeline: AircraftTimeline): void {
    try {
      if (!canHaveTug(record, timeline)) return
      record.aircraft = aircraft
      record.isTracked = true
      record.tug = this.tracker.update(this.inputFor(record, aircraft, timeline))
      if (!record.tug) {
        this.pool.endPush(record.callsign)
        return
      }
      record.isDrawn = false
      this.shown.push(record)
      this.tracked.push(record)
      this.noseWheels.steer(aircraft.model, aircraft.url, record.tug.placement.noseWheelDeg)
    } catch (error) {
      this.logOnce(record, error)
    }
  }

  private inputFor(record: TugRecord, aircraft: DrawnAircraft, timeline: AircraftTimeline): TugTrackerInput {
    this.asked = record
    const input = this.input ?? this.newInput(aircraft)
    this.input = input
    input.callsign = record.callsign
    input.aircraft = aircraft
    input.typeCode = timeline.metadata.aircraftType
    // The store puts a new list in place of the old one with each change, so the list is its own key
    input.samples = timeline.observations
    input.samplesKey = timeline.observations
    input.droppedAt = droppedOf(record.callsign, null)?.sourceDroppedAt ?? null
    input.runwayKey = this.runways
    input.nose = noseFor(record, aircraft)
    return input
  }

  private newInput(aircraft: DrawnAircraft): TugTrackerInput {
    return {
      callsign: '',
      aircraft,
      typeCode: null,
      samples: [],
      samplesKey: null,
      droppedAt: null,
      isOnRunwayAt: (time) => this.isOnRunwayAt(time),
      runwayKey: null,
      nose: null,
    }
  }

  /**
   * Whether the asked aircraft was on a runway when a sample was observed. It is asked only of a sample that moves
   * backward, so the first question is when the data is loaded. Until the runways are there every sample counts as on
   * one: no tug is drawn that they would take away again.
   */
  private isOnRunwayAt(time: number): boolean {
    this.askForData()
    return this.wasOnRunway(this.asked?.callsign ?? '', this.asked?.samples ?? [], time)
  }

  /** Whether an aircraft's sample of a time is on a runway; every one counts as on one while they are not loaded */
  private wasOnRunway(callsign: string, samples: AircraftObservation[], time: number): boolean {
    if (!this.runways) return true
    const sample = sampleAt(callsign, samples, time)
    return sample !== undefined && this.runways.some((runway) => isOnRunway(sample.latitude, sample.longitude, runway))
  }

  /** Loads what an inset has not: the services do nothing where it is there */
  private askForData(): void {
    if (this.hasAskedForData) return
    this.hasAskedForData = true
    void aircraftDimensionsService.load()
    runwayService.loadRunways().catch(() => {
      // The service has logged why. Without runways no push is taken to be on one.
      this.runways = []
    })
  }

  private readRunways(): Runway[] {
    return this.airportIcao ? runwayService.getRunwaysWithCoordinates(this.airportIcao) : []
  }

  /** Leaves the tugs farthest from the camera out of the frame */
  private keepNearest(): void {
    const camera = this.viewer.camera.positionWC
    for (const record of this.shown) {
      if (!record.aircraft) continue
      const { longitude, latitude, altitudeM } = record.aircraft
      const position = Cesium.Cartesian3.fromDegrees(longitude, latitude, altitudeM, undefined, scratchPosition)
      record.cameraDistance = Cesium.Cartesian3.distanceSquared(camera, position)
    }
    this.shown.sort((a, b) => a.cameraDistance - b.cameraDistance)
    this.shown.length = TUG_POOL_SIZE
  }

  /** Has the ground asked for again now and then while the globe loads tiles, and once when they are all there */
  private watchGround(): void {
    if (this.viewer.scene.globe.tilesLoaded) {
      if (this.loadingFrames > 0) this.groundRevision++
      this.loadingFrames = 0
      return
    }
    this.loadingFrames++
    if (this.loadingFrames % GROUND_LOADING_FRAMES === 0) this.groundRevision++
  }

  private drawShown({ outsideLight, brightness }: TugLook): void {
    const light = aircraftLight(outsideLight)
    const glow = sceneryNightGlow(outsideLight.sunHeight)
    this.setLamps(glow)
    const [red, green, blue] = getModelColorRgb(brightness, 'white')
    const blendAmount = getModelColorBlendAmount(brightness, 'white')
    // CesiumJS mixes a model's colour in after lighting it, so the colour has to darken by itself
    const share = aircraftColorShare(outsideLight, this.viewer.scene.highDynamicRange)
    scratchColor.red = red * share
    scratchColor.green = green * share
    scratchColor.blue = blue * share
    for (const record of this.shown) {
      try {
        const model = this.poseTug(record)
        if (!model || !record.tug) continue
        scratchColor.alpha = record.tug.placement.opacity
        model.color = scratchColor
        model.colorBlendAmount = blendAmount
        applyAircraftLight(model, light, glow)
        model.show = true
        record.isDrawn = true
      } catch (error) {
        this.pool.release(record.callsign)
        this.logOnce(record, error)
      }
    }
  }

  /** Sets how far the tugs' lamps show, and whether their beacon is lit at the instant the aircraft are drawn for */
  private setLamps(glow: number): void {
    const lit = lampLit(getAircraftDataSource().timestamp, TUG_BEACON_FLASHES_PER_MINUTE)
    this.shader.setUniform(NIGHT_GLOW_UNIFORM, glow)
    this.shader.setUniform(LAMP_ON_UNIFORM, lit ? 1 : 0)
  }

  /** Places an aircraft's tug and poses its parts; null while it has no model to show */
  private poseTug(record: TugRecord): Cesium.Model | null {
    const { callsign, aircraft, tug } = record
    if (!aircraft || !tug) return null
    const model = this.pool.modelFor(callsign, tug.kind)
    if (!model) return null
    const { kind, placement, pose } = tug
    const heightM = aircraft.altitudeM + this.groundDifference(record, aircraft, tug)
    tugModelMatrix(placement, pose, heightM, model.modelMatrix)
    poseTugNodes(model, kind, nodePoses(kind, placement, this.poses))
    return model
  }

  /** How much higher the globe is under the tug's body than under the aircraft, 0 while that is unknown */
  private groundDifference(record: TugRecord, aircraft: DrawnAircraft, { placement, pose }: TrackedTug): number {
    const tugPlace = scratchPlace
    pinPlace({ placement, pose }, tugPlace)
    const isStill = !hasMoved(record.tugAskedAt, tugPlace) && !hasMoved(record.aircraftAskedAt, aircraft)
    if (record.groundRevision === this.groundRevision && isStill) return record.groundDifferenceM
    record.groundRevision = this.groundRevision
    copyPlace(tugPlace, record.tugAskedAt)
    copyPlace(aircraft, record.aircraftAskedAt)
    const underTug = this.globeHeight(tugPlace)
    const underAircraft = this.globeHeight(aircraft)
    const isKnown = underTug !== undefined && underAircraft !== undefined
    record.groundDifferenceM = isKnown
      ? Cesium.Math.clamp(underTug - underAircraft, -MAX_GROUND_DIFFERENCE_M, MAX_GROUND_DIFFERENCE_M)
      : 0
    return record.groundDifferenceM
  }

  private globeHeight({ latitude, longitude }: Place): number | undefined {
    return this.viewer.scene.globe.getHeight(
      Cesium.Cartographic.fromDegrees(longitude, latitude, 0, scratchCartographic),
    )
  }

  private logOnce(record: TugRecord, error: unknown): void {
    if (record.hasLoggedError) return
    record.hasLoggedError = true
    console.error(`[Tugs] Could not draw the tug of ${record.callsign}:`, error)
  }
}

interface PushbackTugsOptions extends Omit<TugLook, 'brightness'> {
  viewer: Cesium.Viewer | null
  airportIcao: string | null
}

/** The drawing of each viewer whose tugs are drawn */
const drawings = new WeakMap<Cesium.Viewer, TugDrawing>()

/**
 * The dev harness's handle on a viewer's tugs. It answers for the drawing there is at each call: with none, which is
 * while the setting is off, there are no tugs.
 *
 * Args:
 *   viewer: The viewer.
 */
export function tugHandle(viewer: Cesium.Viewer): TugsHandle {
  return {
    state: () => drawings.get(viewer)?.report() ?? [],
    why: (callsign) => drawings.get(viewer)?.why(callsign) ?? whyNoTug({ isSettingOn: false }),
  }
}

/**
 * Calls `forget` when the aircraft are all taken away, or others are put in their place by opening or closing a file.
 * An instant replay does neither.
 *
 * Returns:
 *   What stops the watching.
 */
function watchRecording(forget: () => void): () => void {
  const stopTimelines = useAircraftTimelineStore.subscribe((now, before) => {
    // An instant replay can stand over a live store that is empty already, which emptying leaves empty
    const isEmptied = now.timelines !== before.timelines && now.timelines.size === 0
    // `loads` goes up with each file opened, and with nothing else
    if (isEmptied || now.loads !== before.loads) forget()
  })
  const stopReplay = useReplayStore.subscribe((now, before) => {
    // A file stays in the store until the frame after it was closed, so the mode tells first
    if (before.playbackMode === 'imported' && now.playbackMode !== 'imported') forget()
  })
  return () => {
    stopTimelines()
    stopReplay()
  }
}

/**
 * Draws the pushback tugs of a viewer while the setting is on, and turns the nose wheels of their aircraft with them.
 *
 * Call it after useAircraftModels: its frame listener then runs after the one that says which aircraft are shown. All
 * that is remembered goes with the setting, the airport and the viewer, when the timelines are emptied and when a file is
 * opened or closed.
 *
 * Args:
 *   options: The viewer, the aircraft useAircraftModels shows, the light outside and the airport.
 */
export function usePushbackTugs({ viewer, airportIcao, ...view }: PushbackTugsOptions): void {
  const isOn = useSettingsStore((state) => state.graphics.pushbackTugs)
  const brightness = useSettingsStore((state) => state.graphics.builtinModelBrightness)
  const lookRef = useRef<TugLook>({ ...view, brightness })
  lookRef.current = { ...view, brightness }

  useEffect(() => {
    if (!isOn || !viewer || viewer.isDestroyed()) return
    const tugs = new TugDrawing(viewer, airportIcao)
    drawings.set(viewer, tugs)
    const stopDrawing = viewer.scene.preRender.addEventListener(() => {
      performanceMonitor.startTimer('tugUpdate')
      try {
        tugs.draw(lookRef.current)
      } finally {
        performanceMonitor.endTimer('tugUpdate')
      }
    })
    const stopWatching = watchRecording(() => tugs.forgetAll())
    return () => {
      stopWatching()
      stopDrawing()
      drawings.delete(viewer)
      tugs.destroy()
    }
  }, [viewer, isOn, airportIcao])
}
