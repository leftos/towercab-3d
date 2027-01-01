/**
 * useSceneryModels Hook
 *
 * Draws the models of the current airport's scenery mod as far as the viewport draws 3D buildings: all
 * of them, the control tower and its cab alone, or none. A change between all and the tower and cab
 * loads or removes the other models and leaves those two as they are.
 *
 * The OSM buildings the drawn models stand in for are hidden. A replaced building is hidden only while its model can
 * draw, so a model that is loading or failed leaves no hole.
 *
 * The models are lit like the OSM buildings, and their emissive light comes on with the buildings'
 * windows. A change of sun, light or shadow settings updates the loaded models in place.
 *
 * A tower cab among them is drawn while the camera is inside it, and from outside too with that setting
 * on while its tower is drawn or the scenery has none, when the tower's see-through glass takes the place of
 * its dark glass. It keeps its own emissive light, is lit as `applyCabLight` says and always receives shadows, on the
 * sun's light alone (`utils/cabShadow.ts`); it casts them while the camera is inside it, else as the setting says.
 *
 * Snow whitens the tower through its shader (`SceneryShaders.towerShaderFor`), since the weather stage's snow leaves it
 * clean with the aircraft; the other models take the stage's, but for those whose manifest says that they take none.
 *
 * The cab the positioning wizard moves follows it (`cabWizardPlacement.ts`) and is drawn from everywhere; with 3D
 * buildings off it is loaded alone for as long as the wizard is on it.
 */

import * as Cesium from 'cesium'
import { type RefObject, useCallback, useEffect, useRef } from 'react'
import { addWizardCab } from '@/hooks/cabWizardPlacement'
import { useLampFlash } from '@/hooks/useLampFlash'
import { modService } from '@/services/ModService'
import type { SceneryHandle } from '@/types/harness'
import type { LoadedScenery, LoadedSceneryModel, OsmBuildingPart } from '@/types/mod'
import type { Buildings3D } from '@/types/settings'
import { buildingPartName, setHiddenBuildingParts } from '@/utils/buildingPartHiding'
import { setHiddenBuildings } from '@/utils/buildingStyle'
import { setCabBounds } from '@/utils/cabBounds'
import { type CabParts, cabParts, isInsideCab } from '@/utils/cabView'
import { addGroundedModel, type GroundedModel, type GroundedModelOptions } from '@/utils/groundedModel'
import { markFlashingMaterial } from '@/utils/lampFlash'
import { towerModelMatrix } from '@/utils/modelOrientation'
import type { OutsideLight } from '@/utils/naturalLight'
import { hiddenBuildingKeys, hiddenBuildingParts } from '@/utils/sceneryHiding'
import { applyCabLight, applySceneryLight, SceneryShaders, sceneryNightGlow, watchSkyMap } from '@/utils/sceneryLight'
import { convertToAssetUrlSync } from '@/utils/tauriApi'
import { followTowerSnow, towerSnow } from '@/utils/towerSnow'
import { drawsSeeThroughApart } from '@/utils/waterMark'

export interface UseSceneryModelsOptions {
  /** The current airport's scenery, or null without any */
  scenery: LoadedScenery | null
  /** What this viewport draws of the scenery: every model, those of the tower and its cab, or none */
  buildings: Buildings3D
  /** Airport field elevation in feet, the ground until terrain is known */
  fieldElevationFt: number
  /** OSM buildings tileset, or null while it loads or where this viewport does not draw it */
  buildingsTileset: Cesium.Cesium3DTileset | null
  /** The light outside, which the models and their lamps follow */
  light: OutsideLight
  /** Whether the models cast shadows, as the OSM buildings do; only a tower cab receives them, whatever this says */
  castShadows: boolean
  /** Cesium's darkness for the shadows inside the tower cab, from `cabShadowDarkness` */
  cabShadowDarkness: number
  /** Whether the tower cab is drawn when seen from outside, through the tower's windows */
  cabFromOutside: boolean
  /** Key of the cab the positioning wizard moves, or null; it is drawn from everywhere, also with 3D buildings off */
  positionedCab: string | null
}

/**
 * One model of the scenery being drawn. `model` is null until it lands in the scene, where it loads its
 * buffers and textures over the next frames; `ready` is set once it can draw. `failed` never holds with it.
 */
interface SceneryEntry {
  id: string
  modId: string
  key: string
  isTower: boolean
  isCab: boolean
  /** Whether its shader tells the weather stage's snow which of its pixels glow */
  marksLamps: boolean
  flashesPerMinute: number | null
  /** Whether the camera was inside this cab in the last frame; false for other models and before the cab can draw */
  isInside: boolean
  /** Whether this tower has no dark panes to hide and the camera was inside the cab in the last frame */
  keepsSunOut: boolean
  model: Cesium.Model | null
  ready: boolean
  failed: boolean
}

/** The scenery being drawn, with an entry for each of its models that is loaded or loading. */
interface DrawnScenery {
  scenery: LoadedScenery
  entries: SceneryEntry[]
}

/** What one model's load and callbacks share with the hook. */
interface ModelLoadContext {
  viewer: Cesium.Viewer
  scenery: LoadedScenery
  fieldElevationFt: number
  shaders: SceneryShaders
  current: DrawnScenery
  drawnRef: RefObject<DrawnScenery | null>
  latestRef: RefObject<UseSceneryModelsOptions>
  sync: () => void
  removeListeners: Cesium.Event.RemoveCallback[]
}

/** The load options `loadSceneryModel` takes from `addGroundedModel`. */
type SceneryModelOptions = Pick<
  GroundedModelOptions,
  'fieldElevationFt' | 'shadows' | 'customShader' | 'onGltf' | 'onLoaded' | 'onFailed'
>

/**
 * The shadow mode of a model: it casts as the setting says and receives none, but a cab always receives shadows, and
 * casts them on itself while the camera is inside it. A tower whose panes cannot be hidden casts nothing then, or its
 * windows would keep the sun out of the cab as a solid wall. Every place that sets a mode takes it from here.
 */
function shadowMode(
  { isCab, isInside, keepsSunOut }: Pick<SceneryEntry, 'isCab' | 'isInside' | 'keepsSunOut'>,
  castShadows: boolean,
): Cesium.ShadowMode {
  if (keepsSunOut) return Cesium.ShadowMode.DISABLED
  if (isInside) return Cesium.ShadowMode.ENABLED
  if (isCab) return castShadows ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.RECEIVE_ONLY
  return castShadows ? Cesium.ShadowMode.CAST_ONLY : Cesium.ShadowMode.DISABLED
}

/** Lights a landed model by the rule of its kind. */
function lightModel({ model, isCab }: LandedModel, light: OutsideLight): void {
  const apply = isCab ? applyCabLight : applySceneryLight
  apply(model, light)
}

function sameKeys(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((key) => b.has(key))
}

/** The OSM buildings hidden for the scenery: whole, by key, and in part. */
interface HiddenBuildings {
  keys: ReadonlySet<string>
  parts: readonly OsmBuildingPart[]
}

function sameHidden(a: HiddenBuildings, b: HiddenBuildings): boolean {
  const names = ({ parts }: HiddenBuildings) => new Set(parts.map(buildingPartName))
  return sameKeys(a.keys, b.keys) && sameKeys(names(a), names(b))
}

/** A model in the scene, and whether it is a cab. */
interface LandedModel {
  model: Cesium.Model
  isCab: boolean
}

/** The models in the scene, those that cannot draw yet included. */
function landedModels(drawn: DrawnScenery | null): LandedModel[] {
  return (drawn?.entries ?? []).flatMap(({ model, isCab }) => (model ? [{ model, isCab }] : []))
}

/** Asks for a frame: an inset draws one only on request, and no change to a model or a style makes one. */
function requestFrame(viewer: Cesium.Viewer): void {
  if (!viewer.isDestroyed()) {
    viewer.scene.requestRender()
  }
}

/**
 * Hides the OSM buildings the scenery stands in for as it is now, and restyles the tileset when that
 * changed anything.
 */
function syncHiddenBuildings(
  viewer: Cesium.Viewer,
  drawn: DrawnScenery | null,
  hiddenRef: RefObject<HiddenBuildings>,
  tileset: Cesium.Cesium3DTileset | null,
): void {
  const loadedKeys = new Set((drawn?.entries ?? []).filter(({ ready }) => ready).map(({ key }) => key))
  const scenery = drawn?.scenery ?? null
  const hidden: HiddenBuildings = {
    keys: hiddenBuildingKeys(scenery, drawn !== null, loadedKeys),
    parts: hiddenBuildingParts(scenery, drawn !== null, loadedKeys),
  }
  if (sameHidden(hidden, hiddenRef.current)) {
    return
  }
  hiddenRef.current = hidden
  setHiddenBuildings(hidden.keys)
  setHiddenBuildingParts(hidden.parts)
  if (tileset && !tileset.isDestroyed()) {
    tileset.makeStyleDirty()
    requestFrame(viewer)
  }
}

/** Whether the model is still one of those drawn: it can fail after it, or its whole scenery, was removed. */
function isDrawn({ drawnRef, current }: ModelLoadContext, entry: SceneryEntry): boolean {
  return drawnRef.current === current && current.entries.includes(entry)
}

/** Logs a model's failure and lists it under Errors, unless it is no longer drawn. */
function reportModelError(context: ModelLoadContext, entry: SceneryEntry, error: unknown): void {
  // A texture error leaves the model able to draw, so a ready model stays loaded.
  entry.failed = !entry.ready
  console.error(`[useSceneryModels] Failed to load model ${entry.id} at ${context.scenery.icao}:`, error)
  if (isDrawn(context, entry)) modService.reportSceneryModelError(entry.modId, entry.id, error)
}

/** Reapplies a landed model's light whenever CesiumJS builds its environment map. */
function watchHarmonics(context: ModelLoadContext, landed: LandedModel): void {
  const { viewer } = context
  const remove = watchSkyMap(viewer.scene, landed.model, () => {
    const latest = context.latestRef.current
    lightModel(landed, latest.light)
    requestFrame(viewer)
  })
  context.removeListeners.push(remove)
}

/** The nodes of a tower's window panes: the dark opaque ones and the see-through ones. */
const DARK_GLASS_NODE = 'cab_glass'
const CLEAR_GLASS_NODE = 'cab_glass_clear'

/** Writes a model's or a node's visibility where it changes; a tower may hold no such node. */
function setShown(part: Cesium.Model | Cesium.ModelNode | undefined, show: boolean): void {
  if (part && part.show !== show) part.show = show
}

/** Writes the shadow mode of an entry's model where it changes. */
function setShadows(entry: SceneryEntry, model: Cesium.Model, castShadows: boolean): void {
  const shadows = shadowMode(entry, castShadows)
  if (model.shadows !== shadows) model.shadows = shadows
}

/** What decides, beside the camera, how the cabs are drawn. */
interface CabView {
  /** Whether every cab is drawn from outside */
  fromOutside: boolean
  /** Key of the cab drawn from outside whatever `fromOutside` says, or null */
  positionedCab: string | null
  castShadows: boolean
}

/**
 * Shows or hides each ready cab for the camera, and lets it cast shadows as `shadowMode` says.
 *
 * @returns `glass`, the parts that hold for the towers' glass: those of the ready cab, and without one those of a
 *   camera outside a cab that is not drawn from there; `bounds`, the ready cab's bounding sphere, or null without one
 */
function applyCabs(
  cabs: readonly SceneryEntry[],
  camera: Cesium.Cartesian3,
  { fromOutside, positionedCab, castShadows }: CabView,
): { glass: CabParts; bounds: Cesium.BoundingSphere | null } {
  let glass = cabParts({ isInside: false, fromOutside: false })
  let bounds: Cesium.BoundingSphere | null = null
  for (const entry of cabs) {
    const { model, ready } = entry
    // Cesium throws on the bounding sphere of a model that is not ready.
    if (!model || !ready) continue
    bounds = model.boundingSphere
    entry.isInside = isInsideCab(camera, bounds)
    glass = cabParts({ isInside: entry.isInside, fromOutside: fromOutside || entry.key === positionedCab })
    setShown(model, glass.cab)
    setShadows(entry, model, castShadows)
  }
  return { glass, bounds }
}

/** What the towers of a group follow in a frame. */
interface TowerView {
  glass: CabParts
  /** Whether the camera is inside the group's cab */
  isInside: boolean
  castShadows: boolean
}

/** Shows the panes of each ready tower's glass that `glass` names, and lets it cast shadows as `shadowMode` says. */
function applyTowers(towers: readonly SceneryEntry[], { glass, isInside, castShadows }: TowerView): void {
  for (const entry of towers) {
    const { model, ready } = entry
    // Cesium throws on the nodes of a model that is not ready.
    if (!model || !ready) continue
    const darkPanes = model.getNode(DARK_GLASS_NODE)
    setShown(darkPanes, glass.darkGlass)
    setShown(model.getNode(CLEAR_GLASS_NODE), glass.clearGlass)
    entry.keepsSunOut = isInside && !darkPanes
    setShadows(entry, model, castShadows)
  }
}

/** Whether the cab can be drawn from outside: its tower is drawn, or the scenery has none. */
function canSeeInto(towers: readonly SceneryEntry[]): boolean {
  return towers.length === 0 || towers.some(({ ready }) => ready)
}

/**
 * Applies `cabParts` and `shadowMode` to the group's ready cab and towers in every frame, with the settings that hold
 * by then, and gives the viewer that cab's bounds (`setCabBounds`) until the group is removed. It runs
 * before a frame renders, after the camera listeners added before it, so the frame in which the camera
 * enters a cab already draws it. A camera listener added again later runs after this one, and then the
 * cab follows one frame late.
 */
function watchCabView(context: ModelLoadContext, entries: readonly SceneryEntry[]): void {
  const cabs = entries.filter(({ isCab }) => isCab)
  const towers = entries.filter(({ isTower }) => isTower)
  if (cabs.length === 0 && towers.length === 0) return
  const { scene, camera } = context.viewer
  const remove = scene.preRender.addEventListener(() => {
    const { cabFromOutside, positionedCab, castShadows } = context.latestRef.current
    const view = { fromOutside: cabFromOutside && canSeeInto(towers), positionedCab, castShadows }
    const { glass, bounds } = applyCabs(cabs, camera.positionWC, view)
    applyTowers(towers, { glass, isInside: cabs.some((cab) => cab.isInside), castShadows })
    setCabBounds(context.viewer, bounds)
  })
  context.removeListeners.push(remove, () => setCabBounds(context.viewer, null))
}

/** The shader an entry's model draws with now. */
function shaderOf(shaders: SceneryShaders, entry: SceneryEntry): Cesium.CustomShader {
  const { isTower, isCab, marksLamps, flashesPerMinute } = entry
  if (isCab) return shaders.cabShaderFor(flashesPerMinute)
  if (marksLamps) return shaders.coveredShaderFor(flashesPerMinute)
  return isTower ? shaders.towerShaderFor(flashesPerMinute) : shaders.shaderFor(flashesPerMinute)
}

/** Writes the shader of an entry's model where it changes, as most do when snow comes or goes. */
function setShader(shaders: SceneryShaders, entry: SceneryEntry, model: Cesium.Model): void {
  const shader = shaderOf(shaders, entry)
  if (model.customShader !== shader) model.customShader = shader
}

/** Keeps the snow on the viewer's towers, and off its lamps, in step with what its weather stage draws. */
function useLyingSnow(
  viewer: Cesium.Viewer | null,
  shaderRef: RefObject<SceneryShaders | null>,
  drawnRef: RefObject<DrawnScenery | null>,
): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    return followTowerSnow(viewer.scene, (share) => {
      const shaders = shaderRef.current
      if (!shaders) return
      shaders.setTowerSnow(share)
      for (const entry of drawnRef.current?.entries ?? []) {
        if (!entry.model) continue
        setShader(shaders, entry, entry.model)
        requestFrame(viewer)
      }
    })
  }, [viewer, shaderRef, drawnRef])
}

/** Lights a landed model with what holds now and follows its ready and error events. */
function onModelLoaded(context: ModelLoadContext, entry: SceneryEntry, model: Cesium.Model): void {
  const latest = context.latestRef.current
  entry.model = model
  const landed: LandedModel = { model, isCab: entry.isCab }
  if (entry.isCab) model.show = false
  setShadows(entry, model, latest.castShadows)
  setShader(context.shaders, entry, model)
  lightModel(landed, latest.light)
  const onReady = () => {
    if (!isDrawn(context, entry)) return
    entry.ready = true
    entry.failed = false
    context.sync()
    requestFrame(context.viewer)
  }
  const onError = (error: unknown) => {
    if (isDrawn(context, entry)) reportModelError(context, entry, error)
  }
  context.removeListeners.push(model.readyEvent.addEventListener(onReady), model.errorEvent.addEventListener(onError))
  watchHarmonics(context, landed)
}

/** Marks a model's flashing material in its glTF, listing it under Errors when the model has no such light. */
function onModelGltf(context: ModelLoadContext, model: LoadedSceneryModel, entry: SceneryEntry, gltf: object): void {
  const flashingLight = model.flashingLight
  if (!flashingLight || markFlashingMaterial(gltf, flashingLight.material) || !isDrawn(context, entry)) return
  modService.reportSceneryFlashingLightMissing(model.modId, model.id, flashingLight.material)
}

/** Whether the weather stage lays its snow on a model. */
function liesUnderSnow({ isTower, isCab, takesSnow }: LoadedSceneryModel): boolean {
  return !isTower && !isCab && takesSnow !== false
}

/**
 * The load options of one scenery model: its shader, glTF marking and load callbacks.
 * A cab without a flashing light takes a shader that leaves its emissive light alone, so it shows by day and by night.
 */
function modelLoadOptions(context: ModelLoadContext, model: LoadedSceneryModel): SceneryModelOptions {
  const { id, modId, key, isTower, isCab } = model
  const entry: SceneryEntry = {
    id,
    modId,
    key,
    isTower,
    isCab,
    marksLamps: liesUnderSnow(model) && drawsSeeThroughApart(context.viewer.scene),
    flashesPerMinute: model.flashingLight?.flashesPerMinute ?? null,
    isInside: false,
    keepsSunOut: false,
    model: null,
    ready: false,
    failed: false,
  }
  context.current.entries.push(entry)
  return {
    fieldElevationFt: context.fieldElevationFt,
    shadows: shadowMode(entry, context.latestRef.current.castShadows),
    customShader: shaderOf(context.shaders, entry),
    onGltf: model.flashingLight ? (gltf) => onModelGltf(context, model, entry, gltf) : undefined,
    onLoaded: (sceneModel) => onModelLoaded(context, entry, sceneModel),
    onFailed: (error) => reportModelError(context, entry, error),
  }
}

/** Starts loading one model of an airport's scenery; the callbacks are those of `addGroundedModel`. */
function loadSceneryModel(
  viewer: Cesium.Viewer,
  icao: string,
  model: LoadedSceneryModel,
  options: SceneryModelOptions,
): GroundedModel {
  const { modelUrl, id, lat, lon, height, rotation, scale } = model
  const load = {
    ...options,
    viewer,
    url: convertToAssetUrlSync(modelUrl),
    label: { source: 'useSceneryModels', subject: `${id} at ${icao}` },
  }
  if (model.isCab) return addWizardCab(model, load)
  return addGroundedModel({
    ...load,
    // The tower stands round the viewpoint, so it must not count as something that hides an aircraft. The snow lies on
    // what is in that depth, so a model that takes none stays out of it.
    inSceneDepth: liesUnderSnow(model),
    position: () => ({ lat, lon }),
    matrixAt: (ground) => towerModelMatrix(lon, lat, ground + height, rotation, scale),
    onGround: undefined,
  })
}

/** Whether a model is the control tower, from outside or from inside. */
function isTowerOrCab({ isTower, isCab }: LoadedSceneryModel): boolean {
  return isTower || isCab
}

/** Whether a model is drawn with 3D Buildings set to the mode. */
function isDrawnIn(mode: Buildings3D, model: LoadedSceneryModel): boolean {
  return mode === 'all' || (mode === 'cab' && isTowerOrCab(model))
}

/** The models loaded apart from the scenery's other ones: none, the cab the wizard moves, or the tower and its cab. */
type TowerGroup = 'none' | 'positionedCab' | 'towerAndCab'

function towerGroup({ scenery, buildings, positionedCab }: UseSceneryModelsOptions): TowerGroup {
  if (buildings !== 'off') return 'towerAndCab'
  return scenery?.models.some(({ isCab, key }) => isCab && key === positionedCab) ? 'positionedCab' : 'none'
}

/** The hook's refs that a load of models works with. */
interface SceneryRefs {
  drawnRef: RefObject<DrawnScenery | null>
  hiddenRef: RefObject<HiddenBuildings>
  shaderRef: RefObject<SceneryShaders | null>
  latestRef: RefObject<UseSceneryModelsOptions>
}

/** What a group of models loaded together shares. The shader is made with the first group and stays. */
function modelLoadContext(
  viewer: Cesium.Viewer,
  current: DrawnScenery,
  fieldElevationFt: number,
  { drawnRef, hiddenRef, shaderRef, latestRef }: SceneryRefs,
): ModelLoadContext {
  if (!shaderRef.current) {
    const { light, cabShadowDarkness } = latestRef.current
    shaderRef.current = new SceneryShaders(sceneryNightGlow(light.sunHeight), cabShadowDarkness)
    shaderRef.current.setTowerSnow(towerSnow(viewer.scene))
  }
  return {
    viewer,
    scenery: current.scenery,
    fieldElevationFt,
    shaders: shaderRef.current,
    current,
    drawnRef,
    latestRef,
    sync: () => syncHiddenBuildings(viewer, drawnRef.current, hiddenRef, latestRef.current.buildingsTileset),
    removeListeners: [],
  }
}

/**
 * Loads a group of the scenery's models beside those already drawn.
 *
 * @returns Removes the group again and shows the buildings it replaced
 */
function loadModels(context: ModelLoadContext, models: readonly LoadedSceneryModel[]): () => void {
  const { viewer, scenery, current, removeListeners } = context
  const others = new Set(current.entries)
  const handles = models.map((model) => loadSceneryModel(viewer, scenery.icao, model, modelLoadOptions(context, model)))
  const entries = new Set(current.entries.filter((entry) => !others.has(entry)))
  watchCabView(context, [...entries])
  context.sync()

  return () => {
    for (const remove of removeListeners) remove()
    current.entries = current.entries.filter((entry) => !entries.has(entry))
    for (const handle of handles) handle.dispose()
    context.sync()
    if (handles.length > 0) requestFrame(viewer)
  }
}

/**
 * Loads the current scenery's models into the Cesium scene and hides the buildings they replace.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param options - The scenery, how much of it to draw, and the light on it
 * @returns Getter for the scenery's state, for the dev harness
 */
export function useSceneryModels(viewer: Cesium.Viewer | null, options: UseSceneryModelsOptions): () => SceneryHandle {
  const { scenery, buildings, fieldElevationFt, light, castShadows, cabShadowDarkness } = options

  // Loads land long after the render that started them, so they read the inputs that hold by then.
  const latestRef = useRef(options)
  latestRef.current = options
  const drawnRef = useRef<DrawnScenery | null>(null)
  const hiddenRef = useRef<HiddenBuildings>({ keys: new Set(), parts: [] })
  const shaderRef = useRef<SceneryShaders | null>(null)

  // Two effects, so that a change between all and the tower and cab leaves those two loaded. This one stands first:
  // it makes the drawn scenery that the second adds its models to.
  const loadedGroup = towerGroup(options)
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !scenery || loadedGroup === 'none') {
      return
    }
    const current: DrawnScenery = { scenery, entries: [] }
    drawnRef.current = current
    const refs = { drawnRef, hiddenRef, shaderRef, latestRef }
    const context = modelLoadContext(viewer, current, fieldElevationFt, refs)
    const isInGroup = loadedGroup === 'towerAndCab' ? isTowerOrCab : ({ isCab }: LoadedSceneryModel) => isCab
    const unload = loadModels(context, scenery.models.filter(isInGroup))
    return () => {
      drawnRef.current = null
      unload()
    }
  }, [viewer, scenery, loadedGroup, fieldElevationFt])

  const areAllDrawn = buildings === 'all'
  useEffect(() => {
    const current = drawnRef.current
    if (!viewer || viewer.isDestroyed() || !scenery || !areAllDrawn || !current) {
      return
    }
    const refs = { drawnRef, hiddenRef, shaderRef, latestRef }
    const context = modelLoadContext(viewer, current, fieldElevationFt, refs)
    const others = scenery.models.filter((model) => !isTowerOrCab(model))
    return loadModels(context, others)
  }, [viewer, scenery, areAllDrawn, fieldElevationFt])

  useEffect(() => {
    shaderRef.current?.setNightGlow(sceneryNightGlow(light.sunHeight))
    if (!viewer || viewer.isDestroyed()) {
      return
    }
    for (const landed of landedModels(drawnRef.current)) {
      lightModel(landed, light)
      requestFrame(viewer)
    }
  }, [viewer, light])

  useEffect(() => {
    shaderRef.current?.setCabShadow(cabShadowDarkness)
    if (!viewer || viewer.isDestroyed()) {
      return
    }
    for (const entry of drawnRef.current?.entries ?? []) {
      if (!entry.model) continue
      setShadows(entry, entry.model, castShadows)
      requestFrame(viewer)
    }
  }, [viewer, castShadows, cabShadowDarkness])

  const flashing =
    scenery?.models.some((model) => model.flashingLight !== undefined && isDrawnIn(buildings, model)) ?? false
  useLampFlash(viewer, shaderRef, flashing)
  useLyingSnow(viewer, shaderRef, drawnRef)

  // Declared after the models' effects, so on unmount the shader goes after the models that draw with it.
  useEffect(() => {
    return () => {
      shaderRef.current?.destroy()
      shaderRef.current = null
    }
  }, [])

  return useCallback(
    () => sceneryState(drawnRef.current, hiddenRef.current.keys, latestRef.current.light.sunHeight),
    [],
  )
}

/** The scenery's state as the dev harness shows it, its models in the package's order. */
function sceneryState(
  drawn: DrawnScenery | null,
  hidden: ReadonlySet<string>,
  sunHeight: number | null,
): SceneryHandle {
  const entries = new Map(drawn?.entries.map((entry) => [entry.key, entry]))
  const ordered = (drawn?.scenery.models ?? []).flatMap(({ key }) => entries.get(key) ?? [])
  return {
    icao: drawn?.scenery.icao ?? null,
    models: ordered.map(({ id, model, ready, failed }) => ({
      id,
      loaded: ready,
      failed,
      shown: model?.show ?? false,
      modelMatrix: ready && model ? Cesium.Matrix4.toArray(model.modelMatrix) : null,
    })),
    hiddenKeys: [...hidden].sort(),
    nightGlow: sceneryNightGlow(sunHeight),
  }
}
