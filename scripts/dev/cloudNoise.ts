/**
 * Writes the cloud noise the app loads (`src/renderer/public/cloud-noise/`) from `utils/cloudNoise.ts`:
 * `node scripts/dev/cloudNoise.ts`. Run it after a change to that module; `tests/cloudNoise.test.ts` fails
 * while the files and the module disagree.
 */

import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
// @ts-expect-error Node runs this script directly and needs the explicit .ts extension
import { CLOUD_NOISE_FILES, cloudCellMap, cloudDetailNoise, cloudShapeNoise, cloudStormMap } from '../../src/renderer/utils/cloudNoise.ts'

const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'renderer', 'public')

/** Each noise file's path and the bytes the generator gives it. */
export function cloudNoiseFiles(): { path: string; bytes: Uint8Array }[] {
  return [
    { path: join(PUBLIC_DIR, CLOUD_NOISE_FILES.shape), bytes: cloudShapeNoise() },
    { path: join(PUBLIC_DIR, CLOUD_NOISE_FILES.detail), bytes: cloudDetailNoise() },
    { path: join(PUBLIC_DIR, CLOUD_NOISE_FILES.cells), bytes: cloudCellMap() },
    { path: join(PUBLIC_DIR, CLOUD_NOISE_FILES.storms), bytes: cloudStormMap() },
  ]
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  for (const { path, bytes } of cloudNoiseFiles()) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, bytes)
    console.log(`${path}: ${bytes.length} bytes`)
  }
}
