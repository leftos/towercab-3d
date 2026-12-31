import { readlinkSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { isInServedFolder } from '../devApi.ts'
import { errorCode } from './store.ts'

function ifThere<T>(read: () => T): T | null {
  try {
    return read()
  } catch (error) {
    if (['ENOENT', 'EINVAL'].includes(errorCode(error))) return null
    throw error
  }
}

/**
 * Where a folder that need not exist yet is or will be, with every link on the way followed.
 *
 * Raises:
 *     Error: Nothing on the way to it exists, a file is in the way, or it may not be looked at.
 */
function realPlace(path: string): string {
  const real = ifThere(() => realpathSync.native(path))
  if (real !== null) {
    if (!statSync(real).isDirectory()) throw new Error('a file is in the way')
    return real
  }
  // A link to a folder that is not there yet
  const target = ifThere(() => readlinkSync(path))
  if (target !== null) return realPlace(resolve(dirname(path), target))
  if (dirname(path) === path) throw new Error('nothing on the way to the folder exists')
  return join(realPlace(dirname(path)), basename(path))
}

/**
 * What may be done with the cache's folder: 'served' when Vite would hand its files to a page, 'unreachable' when it cannot
 * be made or looked at.
 */
export function judgeCacheFolder(dir: string, servedFolders: readonly string[]): 'usable' | 'served' | 'unreachable' {
  const path = resolve(dir)
  let place: string
  try {
    place = realPlace(path)
  } catch {
    // The path as it is written is still held against the served folders: that needs no look at the disk.
    return servedFolders.some((folder) => isWrittenInside(path, resolve(folder))) ? 'served' : 'unreachable'
  }
  return isInServedFolder(place, servedFolders) ? 'served' : 'usable'
}

function isWrittenInside(path: string, folder: string): boolean {
  if (path.toLowerCase() === folder.toLowerCase()) return true
  return dirname(path) !== path && isWrittenInside(dirname(path), folder)
}
