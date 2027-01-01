/**
 * Cesium's own ready-made build as one ES module, so a test file loads one file in place of the package's many
 * sources. It is copied because Build/package.json declares CommonJS, and it lies beside the original so that the
 * paths it works out from import.meta.url lead to the build's own Assets and Workers.
 */
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const BUNDLE_URL = /^file:.*\/index\.tests-[^/?]+\.mjs(\?.*)?$/

function hasSize(path: string, size: number): boolean {
  return existsSync(path) && statSync(path).size === size
}

/**
 * Copies source to target unless a file of the same size is there. The copy is written under a name of its own and
 * renamed by `rename`, so runs at once never read half a file.
 *
 * @returns target
 * @throws Error when the rename fails and no other run has left a complete copy
 */
export function copyAsModule(source: string, target: string, rename: (from: string, to: string) => void): string {
  const { size } = statSync(source)
  if (hasSize(target, size)) return target
  const written = `${target}.${process.pid}.${randomUUID()}.tmp`
  copyFileSync(source, written)
  try {
    rename(written, target)
  } catch (error) {
    rmSync(written, { force: true })
    if (!hasSize(target, size)) throw new Error(`Cannot rename ${written} to ${target}`, { cause: error })
  }
  return target
}

/** The path of the installed build's ES-module copy, made on the first call. */
export function cesiumBundlePath(): string {
  const cesium = resolve(import.meta.dirname, '../../node_modules/cesium')
  const { version } = JSON.parse(readFileSync(join(cesium, 'package.json'), 'utf8')) as { version: string }
  const build = join(cesium, 'Build/CesiumUnminified')
  return copyAsModule(join(build, 'index.js'), join(build, `index.tests-${version}.mjs`), renameSync)
}

/** Whether a file URL names such a copy. */
export function isCesiumBundle(url: string): boolean {
  return BUNDLE_URL.test(url)
}
