/** Fails a test file in which the interpolation loop logged a failed frame: the loop goes on, so no test would see it. */
import { afterAll } from 'vitest'

const failures: unknown[] = []
const logError = console.error
console.error = (...args: unknown[]) => {
  if (String(args[0]).startsWith('[Interpolation] Frame failed')) failures.push(args[1])
  logError(...args)
}

afterAll(() => {
  console.error = logError
  if (failures.length > 0) throw new Error(`${failures.length} interpolation frames failed`, { cause: failures[0] })
})
