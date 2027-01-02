import { Resource } from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { convertToAssetUrlSync } from '../src/renderer/utils/tauriApi'

const WINDOWS = 'http://asset.localhost/'
const MACOS = 'asset://localhost/'

/** The path Tauri's asset handler opens for an address: everything after the first slash, decoded */
function openedPath(address: string): string {
  return decodeURIComponent(new URL(address).pathname.slice(1))
}

function stubDesktop(origin: string): void {
  const convertFileSrc = (path: string) => origin + encodeURIComponent(path)
  vi.stubGlobal('window', { __TAURI_INTERNALS__: { convertFileSrc } })
}

beforeEach(() => stubDesktop(WINDOWS))
afterEach(() => vi.unstubAllGlobals())

describe('the address of a model in the desktop app', () => {
  it.each([
    ['a Windows path', WINDOWS, 'C:\\TowerCab\\mods\\scenery\\KSFO\\', 'C:/TowerCab/mods/scenery/KSFO/'],
    ['a Windows path with slashes', WINDOWS, 'C:/TowerCab/mods/scenery/KSFO/', 'C:/TowerCab/mods/scenery/KSFO/'],
    ['a macOS path', MACOS, '/Users/a/mods/KSFO/', '/Users/a/mods/KSFO/'],
    ['a network share', WINDOWS, '\\\\server\\share\\mods\\KSFO\\', '//server/share/mods/KSFO/'],
    ['a folder name with reserved characters', WINDOWS, 'C:\\mods\\50% #1 ?x\\', 'C:/mods/50% #1 ?x/'],
  ])('leads to the files beside the model: %s', (_name, origin, folder, opened) => {
    stubDesktop(origin)
    const address = convertToAssetUrlSync(`${folder}tower.gltf`)
    expect(openedPath(address)).toBe(`${opened}tower.gltf`)
    expect(openedPath(new URL('scene.bin', address).href)).toBe(`${opened}scene.bin`)
    // CesiumJS resolves a model's files with a resolver of its own, which makes one slash of several.
    const beside = new Resource({ url: address }).getDerivedResource({ url: 'scene.bin' })
    expect(openedPath(beside.url)).toBe(`${opened}scene.bin`)
  })
})
