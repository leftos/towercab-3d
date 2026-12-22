import type { Plugin } from 'vite'

/**
 * The names in `pages` that `fileNames` does not contain, in the order of `pages`. A name matches
 * only the identical file name, so a page emitted inside a folder does not stand in for the page at
 * the output root.
 */
export function missingPages(pages: readonly string[], fileNames: readonly string[]): string[] {
  const present = new Set(fileNames)
  return pages.filter((page) => !present.has(page))
}

/**
 * Fails a production build whose emitted bundle is missing any of `pages`. The check reads the
 * bundle's own file names rather than the output directory on disk, since the directory is not
 * always emptied and a stale page from an earlier build would otherwise pass. It runs post-order in
 * `generateBundle`, after Vite has emitted its HTML pages and before anything is written, so a
 * rejected build leaves the previous output untouched.
 */
export function builtPagesPlugin(pages: readonly string[]): Plugin {
  return {
    name: 'tc3d-built-pages',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const fileNames = Object.values(bundle).map((entry) => entry.fileName)
        const missing = missingPages(pages, fileNames)
        if (missing.length > 0) {
          this.error(
            `Production build is missing ${missing.join(', ')}: inputs belong in build.rolldownOptions.input (vite.config.ts)`
          )
        }
      }
    }
  }
}
