import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { parseSync } from 'vite'
import { describe, expect, it } from 'vitest'
import { CESIUM_SOURCE_ID, stripCesiumDebugPlugin, stripDebugBlocks } from '../scripts/dev/stripCesiumDebug'

const START = "//>>includeStart('debug', pragmas.debug);"
const END = "//>>includeEnd('debug');"
const block = (body: string): string => `  ${START}\n  ${body}\n  ${END}\n`

describe('stripDebugBlocks', () => {
  it('removes a block whole and keeps the code round it byte for byte', () => {
    const source = `function f(x) {\n  a(x);\n${block('check(x);')}}\n`
    expect(stripDebugBlocks(source)).toEqual({ code: 'function f(x) {\n  a(x);\n}\n', blocks: 1 })
  })

  it("takes the indentation of the line right after a block, as Cesium's pattern does", () => {
    const source = `  a();\n${block('check();')}  return x;\n`
    expect(stripDebugBlocks(source)).toEqual({ code: '  a();\nreturn x;\n', blocks: 1 })
  })

  it('keeps the code between two blocks', () => {
    const source = `a();\n${block('one();')}b();\n${block('two();')}c();\n`
    expect(stripDebugBlocks(source)).toEqual({ code: 'a();\nb();\nc();\n', blocks: 2 })
  })

  it('takes double quotes and a start without a semicolon', () => {
    const source = 'a();\n//>>includeStart("debug", pragmas.debug)\ncheck();\n//>>includeEnd("debug");\nb();\n'
    expect(stripDebugBlocks(source)).toEqual({ code: 'a();\nb();\n', blocks: 1 })
  })

  it('takes a file with CRLF line endings', () => {
    const source = `a();\r\n  ${START}\r\n  check();\r\n  ${END}\r\nb();\r\n`
    expect(stripDebugBlocks(source)).toEqual({ code: 'a();\r\nb();\r\n', blocks: 1 })
  })

  it('returns a file without blocks unchanged', () => {
    const source = 'export default function f() {}\n'
    expect(stripDebugBlocks(source)).toEqual({ code: source, blocks: 0 })
  })
})

type TransformHook = (
  this: { error: (message: string) => never },
  code: string,
  id: string
) => { code: string } | null

function transform(code: string, id: string): { code: string } | null {
  const hook = stripCesiumDebugPlugin().transform
  if (!hook || typeof hook === 'function') {
    throw new Error('stripCesiumDebugPlugin has no filtered transform hook')
  }
  const context = {
    error: (message: string): never => {
      throw new Error(message)
    }
  }
  return (hook.handler as unknown as TransformHook).call(context, code, id)
}

describe('stripCesiumDebugPlugin', () => {
  const id = '/repo/node_modules/@cesium/engine/Source/Core/Thing.js'

  it('reports a start without its end as a surviving marker, naming the file', () => {
    expect(() => transform(`a();\n${START}\ncheck();\n`, id)).toThrow(id)
  })

  it('returns the stripped code', () => {
    expect(transform(`a();\n${block('check();')}`, id)?.code).toBe('a();\n')
  })

  it('runs only in a build, before the other transforms', () => {
    expect(stripCesiumDebugPlugin()).toMatchObject({ apply: 'build', enforce: 'pre' })
  })
})

describe('CESIUM_SOURCE_ID', () => {
  it.each([
    '/repo/node_modules/.pnpm/@cesium+engine@26.4.0/node_modules/@cesium/engine/Source/Core/Cartesian3.js',
    '/repo/node_modules/@cesium/core/Source/Check.js',
    'X:\\repo\\node_modules\\@cesium\\widgets\\Source\\Viewer\\Viewer.js',
    '/repo/node_modules/@cesium/engine/Source/Scene/Scene.js?v=abc123'
  ])('takes %s', (id) => {
    expect(CESIUM_SOURCE_ID.test(id)).toBe(true)
  })

  it.each([
    '/repo/node_modules/@cesium/engine/Build/index.js',
    '/repo/node_modules/other/Source/index.js',
    '/repo/node_modules/@cesium/wasm-splats/Source/index.js',
    '/repo/node_modules/@cesium/engine/Source/Shaders/a.glsl',
    '/repo/src/renderer/Source/a.js'
  ])('leaves %s', (id) => {
    expect(CESIUM_SOURCE_ID.test(id)).toBe(false)
  })
})

/** The folder of each installed package, found as Cesium's own imports find it. */
function cesiumPackageRoots(): string[] {
  const from = createRequire(realpathSync(resolve('node_modules/cesium/package.json')))
  const engine = from.resolve('@cesium/engine/package.json')
  const widgets = from.resolve('@cesium/widgets/package.json')
  const core = createRequire(engine).resolve('@cesium/core/package.json')
  return [core, engine, widgets].map((manifest) => dirname(manifest))
}

function sourceFiles(packageRoot: string): string[] {
  const source = join(packageRoot, 'Source')
  return readdirSync(source, { recursive: true, encoding: 'utf-8' })
    .filter((name) => name.endsWith('.js'))
    .map((name) => join(source, name))
}

describe('the installed Cesium packages', () => {
  it('strip to code that holds no marker and still parses', () => {
    let blocks = 0
    const marked: string[] = []
    const broken: string[] = []
    for (const path of cesiumPackageRoots().flatMap(sourceFiles)) {
      const stripped = stripDebugBlocks(readFileSync(path, 'utf-8'))
      blocks += stripped.blocks
      if (/>>\s?include(Start|End)/.test(stripped.code)) {
        marked.push(path)
      }
      if (parseSync(path, stripped.code).errors.length > 0) {
        broken.push(path)
      }
    }
    expect(marked).toEqual([])
    expect(broken).toEqual([])
    expect(blocks).toBeGreaterThan(1000)
  }, 120_000)
})
