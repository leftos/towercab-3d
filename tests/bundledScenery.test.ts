import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO = join(__dirname, '..')
const SRC_TAURI = join(REPO, 'src-tauri')
const SCENERY = join(REPO, 'scenery')
const CONFIGS = ['tauri.conf.json', 'tauri.macos.conf.json']

/** A glob as the Tauri resource list writes it: `**`, `*`, `?`, relative to `src-tauri/`. */
function globToRegExp(glob: string): RegExp {
  let pattern = ''
  for (let at = 0; at < glob.length; at++) {
    const char = glob[at]
    if (glob.startsWith('**/', at)) {
      pattern += '(?:.*/)?'
      at += 2
    } else if (glob.startsWith('**', at)) {
      pattern += '.*'
      at += 1
    } else if (char === '*') {
      pattern += '[^/]*'
    } else if (char === '?') {
      pattern += '[^/]'
    } else {
      pattern += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    }
  }
  return new RegExp(`^${pattern}$`)
}

function toPosix(path: string): string {
  return path.split(sep).join('/')
}

/** Every file below `folder`, as POSIX paths relative to `base`. */
function filesUnder(folder: string, base: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) files.push(...filesUnder(path, base))
    else files.push(toPosix(relative(base, path)))
  }
  return files
}

/** The files a resource entry names, resolved against `src-tauri/`. */
function filesOfEntry(entry: string): string[] {
  const wildcard = entry.search(/[*?]/)
  if (wildcard === -1) {
    const path = join(SRC_TAURI, entry)
    return existsSync(path) && statSync(path).isFile() ? [toPosix(entry)] : []
  }
  const fixed = entry.slice(0, wildcard)
  const base = join(SRC_TAURI, fixed.slice(0, Math.max(fixed.lastIndexOf('/'), 0)))
  return existsSync(base) && statSync(base).isDirectory() ? filesUnder(base, SRC_TAURI) : []
}

function resourcesOf(config: string): string[] {
  const parsed = JSON.parse(readFileSync(join(SRC_TAURI, config), 'utf8')) as {
    bundle: { resources: string[] }
  }
  return parsed.bundle.resources
}

/** The `manifest.json` files of type scenery under the resources of `config`. */
function bundledSceneryOf(config: string): string[] {
  const found: string[] = []
  for (const entry of resourcesOf(config)) {
    const matches = globToRegExp(entry)
    for (const file of filesOfEntry(entry)) {
      if (!file.endsWith('/manifest.json') || !matches.test(file)) continue
      try {
        const manifest = JSON.parse(readFileSync(join(SRC_TAURI, file), 'utf8')) as { type?: unknown }
        if (manifest.type === 'scenery') found.push(`${config}: ${entry} -> ${file}`)
      } catch {
        // A manifest that does not parse is not scenery.
      }
    }
  }
  return found
}

describe('bundledScenery', () => {
  it('installsNoOfficialScenery', () => {
    for (const config of CONFIGS) {
      expect({ config, bundled: bundledSceneryOf(config) }).toEqual({ config, bundled: [] })
    }
  })

  it('resourceEntriesMatchNoSceneryFolder', () => {
    const files = existsSync(SCENERY) ? filesUnder(SCENERY, SRC_TAURI) : []
    for (const config of CONFIGS) {
      const matched = resourcesOf(config).flatMap((entry) => {
        const matches = globToRegExp(entry)
        return files.filter((file) => matches.test(file)).map((file) => `${config}: ${entry} -> ${file}`)
      })
      expect({ config, matched }).toEqual({ config, matched: [] })
    }
  })
})
