import { rmSync } from 'node:fs'
import { messageOf } from './types.ts'

/**
 * Removes a temporary folder. A failure is only a warning, so that it neither hides an error of the
 * work done in the folder nor turns finished work into a failure.
 */
export function removeTempFolder(dir: string, warn: (line: string) => void): void {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch (error) {
    warn(`warning: could not remove the temporary folder ${dir}: ${messageOf(error)}`)
  }
}
