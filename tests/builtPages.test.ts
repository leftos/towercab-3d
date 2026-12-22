import { describe, expect, it } from 'vitest'
import { builtPagesPlugin, missingPages } from '../scripts/dev/builtPages'

describe('missingPages', () => {
  it('reports nothing when every page is in the bundle', () => {
    expect(missingPages(['index.html', 'inset.html'], ['index.html', 'inset.html', 'assets/index-abc.js'])).toEqual([])
  })

  it('reports one missing page', () => {
    expect(missingPages(['index.html', 'inset.html'], ['index.html'])).toEqual(['inset.html'])
  })

  it('reports both missing pages in the order of pages', () => {
    expect(missingPages(['index.html', 'inset.html'], ['assets/index-abc.js'])).toEqual(['index.html', 'inset.html'])
  })

  it('reports every page missing for an empty file list', () => {
    expect(missingPages(['index.html', 'inset.html'], [])).toEqual(['index.html', 'inset.html'])
  })

  it('does not count a page name inside a folder', () => {
    expect(missingPages(['index.html', 'inset.html'], ['index.html', 'sub/inset.html'])).toEqual(['inset.html'])
  })
})

type GenerateBundleHook = (
  this: { error: (message: string) => never },
  options: unknown,
  bundle: Record<string, { fileName: string }>
) => void

function pageCheck(): GenerateBundleHook {
  const hook = builtPagesPlugin(['index.html', 'inset.html']).generateBundle
  if (typeof hook === 'function') {
    return hook as unknown as GenerateBundleHook
  }
  if (hook && typeof hook.handler === 'function') {
    return hook.handler as unknown as GenerateBundleHook
  }
  throw new Error('builtPagesPlugin has no generateBundle handler')
}

const bundleOf = (...fileNames: string[]): Record<string, { fileName: string }> =>
  Object.fromEntries(fileNames.map((fileName) => [fileName, { fileName }]))

const fakeContext = () => {
  const errors: string[] = []
  return {
    errors,
    context: {
      error: (message: string): never => {
        errors.push(message)
        throw new Error(message)
      }
    }
  }
}

describe('builtPagesPlugin', () => {
  it('declares a post-order generateBundle handler and no writeBundle hook', () => {
    const plugin = builtPagesPlugin(['index.html', 'inset.html'])
    const hook = plugin.generateBundle as { order?: string; handler?: unknown } | undefined
    expect(hook?.order).toBe('post')
    expect(typeof hook?.handler).toBe('function')
    expect(plugin.writeBundle).toBeUndefined()
  })

  it('fails the build naming the missing page', () => {
    const { context } = fakeContext()
    const run = () => pageCheck().call(context, {}, bundleOf('index.html', 'assets/index-abc.js'))
    expect(run).toThrow(/inset\.html/)
    expect(run).toThrow(
      new Error('Production build is missing inset.html: inputs belong in build.rolldownOptions.input (vite.config.ts)')
    )
  })

  it('stays silent when every page is in the bundle', () => {
    const { errors, context } = fakeContext()
    pageCheck().call(context, {}, bundleOf('index.html', 'inset.html', 'assets/index-abc.js'))
    expect(errors).toEqual([])
  })
})
