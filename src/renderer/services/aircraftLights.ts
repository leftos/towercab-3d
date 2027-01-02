/** Which lights a converted aircraft model has, asked of the host until it gives them */

import { type AircraftLight, fitLights, parseAircraftLights } from '@/utils/aircraft/lightLines'
import { isTauri } from '@/utils/tauriApi'

/** What the host reads in an aircraft's package (ModelLights in src-tauri/src/msfs/lights.rs) */
interface ModelLights {
  lights: string[]
  datum: string | null
}

interface Answer {
  /** Undefined while the host is first asked, null when it gave none */
  lights: readonly AircraftLight[] | null | undefined
  /** From when on a frame asks the host, by `performance.now()`; Infinity during an ask and where none is due */
  askAtMs: number
  /** Whether the model index was replaced during the ask, so that coming to nothing is not remembered */
  isOutdated: boolean
}

const MAX_ASKS = 4
/** How long a missing or failed answer stands: an inset and a browser may never replace their model index */
const ASK_AGAIN_MS = 60_000

const answers = new Map<string, Answer>()
const waiting: (() => Promise<void>)[] = []
/** The files whose failure is in the log */
const loggedFiles = new Set<string>()
let asks = 0

/** The cache file name in a converted model's address (`convertedAddress`), or null for any other model's */
function convertedFile(modelUrl: string): string | null {
  const name = /([^/]+?\.glb)(?:\?.*)?$/i.exec(modelUrl)?.[1]
  // The host makes each name of these letters alone (conversion::output_file_name), so the address has it as it is
  return name && /^(?:fsltl|aig)_[\w.-]+$/i.test(name) ? name : null
}

async function askHost(fileName: string): Promise<ModelLights | null> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core')
    return invoke<ModelLights | null>('msfs_model_lights', { fileName })
  }
  const response = await fetch(`/api/msfs/lights/${encodeURIComponent(fileName)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`the host answered ${response.status}`)
  return (await response.json()) as ModelLights
}

async function readLights(modelUrl: string, fileName: string): Promise<readonly AircraftLight[] | null> {
  const answer = await askHost(fileName)
  if (!answer) return null
  const lights = parseAircraftLights(answer.lights, answer.datum)
  // Loaded here, as it brings Cesium and the conversion service, which imports this file, does without it
  const { parseGroundDataFromUrl } = await import('@/utils/gltfAnimationParser')
  const model = await parseGroundDataFromUrl(modelUrl)
  if (!model) throw new Error('the model file could not be read')
  return fitLights(lights, model.nodes)
}

async function fill(answer: Answer, modelUrl: string, fileName: string): Promise<void> {
  try {
    answer.lights = await readLights(modelUrl, fileName)
  } catch (error) {
    answer.lights = null
    if (!loggedFiles.has(fileName)) console.error(`[AircraftLights] No lights for ${fileName}:`, error)
    loggedFiles.add(fileName)
  }
  if (answer.lights !== null) return
  answer.askAtMs = performance.now() + ASK_AGAIN_MS
  if (answer.isOutdated) answers.delete(modelUrl)
}

function startWaiting(): void {
  while (asks < MAX_ASKS) {
    const ask = waiting.shift()
    if (!ask) return
    asks++
    void ask().finally(() => {
      asks--
      startWaiting()
    })
  }
}

/**
 * The lights of the model at an address, for use in a frame: the first call asks for them, and so does a later one
 * when the host gave none a minute ago.
 *
 * @returns The lights, with their places at the scale the model is drawn in; undefined while they are on their way;
 *   null for a model that is no converted one, and for one whose lights the host could not give
 */
export function aircraftLightsOf(modelUrl: string): readonly AircraftLight[] | null | undefined {
  const answer = answers.get(modelUrl) ?? { lights: undefined, askAtMs: 0, isOutdated: false }
  if (performance.now() < answer.askAtMs) return answer.lights
  answers.set(modelUrl, answer)
  answer.askAtMs = Number.POSITIVE_INFINITY
  const fileName = convertedFile(modelUrl)
  if (fileName) {
    waiting.push(() => fill(answer, modelUrl, fileName))
    startWaiting()
  } else {
    answer.lights = null
  }
  return answer.lights
}

/** Have each model whose lights were missing or failed asked for again, as its package can be in reach now */
export function forgetMissingLights(): void {
  for (const [modelUrl, answer] of answers) {
    if (answer.lights === null) answers.delete(modelUrl)
    else answer.isOutdated = true
  }
}
