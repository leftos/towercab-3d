import { createHash } from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writePatchConfig } from '../scripts/shipping/build/vnas.js'

const GIT_LINE = 'towercab-3d-vnas = { git = "https://github.com/Leftos/towercab-3d-vnas", branch = "main" }'
const CARGO_COMMAND = 'cargo check --manifest-path src-tauri/Cargo.toml --features vnas'
const TAURI_BUILD_COMMAND = 'tauri build --features vnas'

let tempRoot: string
let patchDir: string

function makeCrate(name: string, withManifest: boolean): string {
  const dir = path.join(tempRoot, name)
  fs.mkdirSync(dir, { recursive: true })
  if (withManifest) {
    fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname = "towercab-3d-vnas"\n')
  }
  return dir
}

function pathLine(dir: string): string {
  return `towercab-3d-vnas = { path = "${path.resolve(dir).replaceAll('\\', '/')}" }`
}

function writePatch(source: string, command: string | null, siblingDir: string): string {
  return writePatchConfig(source, { command, patchDir, siblingDir })
}

function patchFor(source: string, command: string | null, siblingDir: string): string {
  return fs.readFileSync(writePatch(source, command, siblingDir), 'utf8')
}

describe('vnas.js patch source', () => {
  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vnas-patch-'))
    patchDir = path.join(tempRoot, 'out')
    vi.stubEnv('TC3D_VNAS_CRATE_PATH', '')
    vi.stubEnv('TC3D_VNAS_SOURCE', '')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    fs.rmSync(tempRoot, { recursive: true, force: true })
  })

  it('(a) auto, env unset, sibling with Cargo.toml, cargo command: patches the sibling', () => {
    const sibling = makeCrate('sibling', true)
    const patch = patchFor('auto', CARGO_COMMAND, sibling)
    expect(patch).toContain(pathLine(sibling))
    expect(patch).not.toContain(GIT_LINE)
  })

  it('(b) auto, env unset, sibling without Cargo.toml, cargo command: patches GitHub main', () => {
    const sibling = makeCrate('sibling', false)
    expect(patchFor('auto', CARGO_COMMAND, sibling)).toContain(GIT_LINE)
  })

  it('(c) auto, env unset, sibling with Cargo.toml, tauri build: patches GitHub main', () => {
    const sibling = makeCrate('sibling', true)
    const patch = patchFor('auto', TAURI_BUILD_COMMAND, sibling)
    expect(patch).toContain(GIT_LINE)
    expect(patch).not.toContain(pathLine(sibling))
  })

  it('(d) env path set, TC3D_VNAS_SOURCE unset: patches that path for cargo and tauri build', () => {
    const sibling = makeCrate('sibling', true)
    const explicit = makeCrate('explicit', true)
    vi.stubEnv('TC3D_VNAS_CRATE_PATH', explicit)
    expect(patchFor('auto', CARGO_COMMAND, sibling)).toContain(pathLine(explicit))
    expect(patchFor('auto', TAURI_BUILD_COMMAND, sibling)).toContain(pathLine(explicit))
  })

  it('(e) env set to a folder without Cargo.toml: throws', () => {
    const sibling = makeCrate('sibling', true)
    const explicit = makeCrate('explicit', false)
    vi.stubEnv('TC3D_VNAS_CRATE_PATH', explicit)
    expect(() => patchFor('auto', CARGO_COMMAND, sibling)).toThrow(/has no Cargo\.toml/)
  })

  it('(f) auto, tauri dev with flags: patches the sibling', () => {
    const sibling = makeCrate('sibling', true)
    expect(patchFor('auto', 'tauri dev --config x --features vnas', sibling)).toContain(pathLine(sibling))
  })

  it.each([
    'tauri -v build',
    'tauri --verbose build',
    'tauri android build',
    'cargo tauri build',
  ])('(g) auto, %s: patches GitHub main', (command) => {
    const sibling = makeCrate('sibling', true)
    expect(patchFor('auto', command, sibling)).toContain(GIT_LINE)
  })

  it('(h) auto, no command: patches GitHub main', () => {
    const sibling = makeCrate('sibling', true)
    expect(patchFor('auto', null, sibling)).toContain(GIT_LINE)
  })

  it('(i) main, sibling present, cargo command: patches GitHub main', () => {
    const sibling = makeCrate('sibling', true)
    expect(patchFor('main', CARGO_COMMAND, sibling)).toContain(GIT_LINE)
  })

  it('(j) auto with TC3D_VNAS_SOURCE=main: patches GitHub main', () => {
    const sibling = makeCrate('sibling', true)
    vi.stubEnv('TC3D_VNAS_SOURCE', 'main')
    expect(patchFor('auto', CARGO_COMMAND, sibling)).toContain(GIT_LINE)
  })

  it('(k) source argument main with the env path set, TC3D_VNAS_SOURCE unset: patches the env path', () => {
    const sibling = makeCrate('sibling', true)
    const explicit = makeCrate('explicit', true)
    vi.stubEnv('TC3D_VNAS_CRATE_PATH', explicit)
    expect(patchFor('main', CARGO_COMMAND, sibling)).toContain(pathLine(explicit))
  })

  it('(m) TC3D_VNAS_SOURCE=main with the env path set: throws for auto and main', () => {
    const sibling = makeCrate('sibling', true)
    const explicit = makeCrate('explicit', true)
    vi.stubEnv('TC3D_VNAS_CRATE_PATH', explicit)
    vi.stubEnv('TC3D_VNAS_SOURCE', 'main')
    const message = /TC3D_VNAS_SOURCE=main and TC3D_VNAS_CRATE_PATH are both set; unset one/
    expect(() => patchFor('auto', CARGO_COMMAND, sibling)).toThrow(message)
    expect(() => patchFor('main', TAURI_BUILD_COMMAND, sibling)).toThrow(message)
  })

  it('(n) TC3D_VNAS_SOURCE=main with --ci-config options (no local path): patches GitHub main', () => {
    const sibling = makeCrate('sibling', true)
    vi.stubEnv('TC3D_VNAS_CRATE_PATH', makeCrate('explicit', true))
    vi.stubEnv('TC3D_VNAS_SOURCE', 'main')
    const file = writePatchConfig('main', { patchDir, siblingDir: sibling, localCratePath: null })
    expect(fs.readFileSync(file, 'utf8')).toContain(GIT_LINE)
  })

  it.each([
    'cargo -v tauri build',
    'cargo +stable tauri build',
    'cargo --color always tauri build',
  ])('(o) auto, %s: patches GitHub main', (command) => {
    const sibling = makeCrate('sibling', true)
    expect(patchFor('auto', command, sibling)).toContain(GIT_LINE)
  })

  it('(p) auto, cargo command with tauri only after a lone --: patches the sibling', () => {
    const sibling = makeCrate('sibling', true)
    expect(patchFor('auto', 'cargo test --features vnas -- tauri', sibling)).toContain(pathLine(sibling))
  })

  it.each(['MAIN', ' main'])('(q) TC3D_VNAS_SOURCE=%j: throws', (value) => {
    const sibling = makeCrate('sibling', true)
    vi.stubEnv('TC3D_VNAS_SOURCE', value)
    expect(() => patchFor('auto', CARGO_COMMAND, sibling)).toThrow(/TC3D_VNAS_SOURCE must be/)
  })

  it.each(['Main', '', 'sibling'])('(r) source argument %j: throws', (source) => {
    const sibling = makeCrate('sibling', true)
    expect(() => patchFor(source, CARGO_COMMAND, sibling)).toThrow(/source mode must be/)
  })

  it('(s) rewriting the same content leaves one complete file and no temp files', () => {
    const sibling = makeCrate('sibling', true)
    const first = writePatch('auto', CARGO_COMMAND, sibling)
    const contents = fs.readFileSync(first, 'utf8')
    expect(writePatch('auto', CARGO_COMMAND, sibling)).toBe(first)
    expect(fs.readFileSync(first, 'utf8')).toBe(contents)
    expect(fs.readdirSync(patchDir)).toEqual([path.basename(first)])
  })

  it('(l) each patch content gets its own file name, the same content the same name', () => {
    const sibling = makeCrate('sibling', true)
    const siblingFile = writePatch('auto', CARGO_COMMAND, sibling)
    const mainFile = writePatch('main', CARGO_COMMAND, sibling)
    expect(siblingFile).not.toBe(mainFile)
    expect(writePatch('auto', CARGO_COMMAND, sibling)).toBe(siblingFile)
    for (const file of [siblingFile, mainFile]) {
      const hash = createHash('sha256').update(fs.readFileSync(file, 'utf8')).digest('hex').slice(0, 12)
      expect(path.basename(file)).toBe(`vnas-patch-${hash}.toml`)
    }
  })
})
