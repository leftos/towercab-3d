import { invoke } from '@tauri-apps/api/core'
import { isTauri } from '@/utils/tauriApi'
import { decodeWaterShapes, type WaterShape } from '@/utils/waterShapes'

/** The file's text as the host keeps it; null when there is none for the airport */
async function fetchWaterText(icao: string): Promise<string | null> {
  const response = await fetch(`/api/water/${icao}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.text()
}

async function readWaterFile(icao: string): Promise<unknown> {
  try {
    const text = isTauri() ? await invoke<string | null>('scenery_water', { code: icao }) : await fetchWaterText(icao)
    return text === null ? null : JSON.parse(text)
  } catch (error) {
    // The host's command rejects with a plain object
    const reason = (error as { message?: string }).message ?? String(error)
    throw new Error(`The lakes and rivers of ${icao} cannot be loaded: ${reason}`, { cause: error })
  }
}

/**
 * Loads the lakes and rivers round an airport, from the host on the desktop and over its API in a browser
 *
 * Nothing is kept here: the host keeps the file.
 *
 * @param icao - Airport ICAO code
 * @returns The shapes, or null when the airport has none
 * @throws Error that names the airport, when the file cannot be fetched or read
 */
export async function loadAirportWater(icao: string): Promise<readonly WaterShape[] | null> {
  const file = await readWaterFile(icao)
  if (file === null) return null
  const shapes = decodeWaterShapes(icao, file)
  return shapes.length > 0 ? shapes : null
}
