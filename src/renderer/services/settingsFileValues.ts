/** Reads and writes the values of a settings file and of the stores by dotted path, and names what a file can hold. */

/** A store's settings, or one half of a settings file */
export type Values = Readonly<Record<string, unknown>>

/** One value a settings file can hold, under one key or several */
export interface FilePart {
  fileKeys: readonly string[]
  /**
   * Checks the part's value among a store's values.
   *
   * @param values - The store's present values with the file's value in its place
   * @returns The write of that value into the store, or null when the value is not valid
   */
  writeOf(values: Values): (() => void | Promise<void>) | null
}

/** One setting a settings file can hold; a Main/Insets pair has two parts */
export interface FileSetting {
  scope: 'device' | 'shared'
  fileKeys: readonly string[]
  parts: readonly FilePart[]
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The value at a dotted path, or undefined when nothing stands there */
export function valueAt(values: unknown, path: string): unknown {
  let held = values
  for (const name of path.split('.')) {
    if (!isRecord(held) || !Object.hasOwn(held, name)) return undefined
    held = held[name]
  }
  return held
}

/** A copy of the values with another value at a dotted path */
export function withValueAt(values: Values, path: string, value: unknown): Values {
  const [name, ...rest] = path.split('.')
  if (rest.length === 0) return { ...values, [name]: value }
  const inner = values[name]
  return { ...values, [name]: withValueAt(isRecord(inner) ? inner : {}, rest.join('.'), value) }
}

/** The values that stand at the paths, and nothing else */
export function onlyPaths(values: Values, paths: readonly string[]): Values {
  return paths.reduce<Values>((picked, path) => {
    const value = valueAt(values, path)
    return value === undefined ? picked : withValueAt(picked, path, value)
  }, {})
}
