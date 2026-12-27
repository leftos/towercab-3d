/**
 * JSX nesting guard
 *
 * React logs "In HTML, <button> cannot be a descendant of <button>" in development
 * when a <button> renders inside another <button>, and the browser's HTML parser
 * may split them apart. No build step catches it, so this static scan parses every
 * renderer component with Vite's parser and asserts that no intrinsic
 * <button> sits inside another intrinsic <button>.
 *
 * A `.map((item) => <button>…)` callback inside a JSX child counts: the render
 * tree still nests one button in another. Only a function that is not itself
 * inside a JSX expression starts a fresh tree.
 */

import * as fs from 'fs'
import * as path from 'path'
import { parseSync } from 'vite'
import { describe, expect, it } from 'vitest'

const RENDERER_ROOT = path.resolve(process.cwd(), 'src/renderer')

function tsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...tsxFiles(full))
    else if (full.endsWith('.tsx')) out.push(full)
  }
  return out
}

interface Node {
  type: string
  start: number
  openingElement?: { name: { type: string; name?: unknown } }
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'
}

function childNodes(node: Node): Node[] {
  return Object.values(node).flat().filter(isNode)
}

const FUNCTION_TYPES = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'])
const JSX_TYPES = new Set(['JSXElement', 'JSXFragment', 'JSXExpressionContainer', 'JSXSpreadChild', 'JSXAttribute'])

function isButton(node: Node): boolean {
  const name = node.openingElement?.name
  return name?.type === 'JSXIdentifier' && name.name === 'button'
}

interface Context {
  insideJsx: boolean
  openButtons: number[]
}

/** Every button nested in another button in one source text; throws when it does not parse. */
function checkSource(file: string, text: string): string[] {
  const { program, errors } = parseSync(file, text)
  if (errors.length > 0) throw new Error(`${file}: does not parse: ${errors[0].message}`)
  const hits: string[] = []

  function visit(node: Node, context: Context): void {
    const startsFresh = FUNCTION_TYPES.has(node.type) && !context.insideJsx
    let stack = startsFresh ? [] : context.openButtons

    if (isButton(node)) {
      const line = text.slice(0, node.start).split('\n').length
      if (stack.length > 0) {
        hits.push(`${file}:${line} <button> in <button> (parent at :${stack[stack.length - 1]})`)
      }
      stack = [...stack, line]
    }

    const insideJsx = context.insideJsx || JSX_TYPES.has(node.type)
    for (const child of childNodes(node)) visit(child, { insideJsx, openButtons: stack })
  }

  visit(program as unknown as Node, { insideJsx: false, openButtons: [] })
  return hits
}

describe('JSX nesting', () => {
  it('no <button> is nested inside another <button> in any component', () => {
    const hits = tsxFiles(RENDERER_ROOT).flatMap((file) => {
      const relative = path.relative(RENDERER_ROOT, file).split(path.sep).join('/')
      return checkSource(relative, fs.readFileSync(file, 'utf8'))
    })

    expect(hits).toEqual([])
  })
})

describe('the nesting check on one source text', () => {
  const check = (lines: string[]) => checkSource('case.tsx', lines.join('\n'))
  const hit = (line: number, parent: number) =>
    `case.tsx:${line} <button> in <button> (parent at :${parent})`

  it('reports a button in a button', () => {
    const source = ['const a = (', '  <button>', '    <button>x</button>', '  </button>', ')']
    expect(check(source)).toEqual([hit(3, 2)])
  })

  it('reports a button in a button through .map', () => {
    const source = [
      'const a = (',
      '  <button>',
      '    {items.map((item) => <button key={item}>{item}</button>)}',
      '  </button>',
      ')',
    ]
    expect(check(source)).toEqual([hit(3, 2)])
  })

  it('reports a self-closing button in a button', () => {
    const source = ['const a = (', '  <button>', '    <button />', '  </button>', ')']
    expect(check(source)).toEqual([hit(3, 2)])
  })

  it('ignores a button in a component declared beside a button', () => {
    const source = [
      'function Outer() {',
      '  const Inner = () => <button>in</button>',
      '  return (',
      '    <div>',
      '      <button>out</button>',
      '      <Inner />',
      '    </div>',
      '  )',
      '}',
    ]
    expect(check(source)).toEqual([])
  })

  it('ignores a render function outside JSX in a component that returns a button', () => {
    const source = [
      'function Row() {',
      '  function renderLabel() {',
      '    return <button>label</button>',
      '  }',
      '  return <button>{renderLabel()}</button>',
      '}',
    ]
    expect(check(source)).toEqual([])
  })

  it('reports a button in a prop of a component inside a button', () => {
    const source = [
      'const a = (',
      '  <button>',
      '    <Tip content={<button>x</button>} />',
      '  </button>',
      ')',
    ]
    expect(check(source)).toEqual([hit(3, 2)])
  })

  it('fails on a source that does not parse, naming the file', () => {
    expect(() => check(['const a = <button>'])).toThrow('case.tsx')
  })
})
