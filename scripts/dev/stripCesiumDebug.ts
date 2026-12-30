import type { Plugin } from 'vite'

// The pattern is the one Cesium's release build uses for its `debug` pragma: `stripPragmaPlugin` in
// scripts/build-utilities.js, tag 1.146.
const DEBUG_BLOCK = new RegExp(
  '[\\t ]*\\/\\/>>\\s?includeStart\\s?\\(\\s?(["\'])debug\\1\\s?,\\s?pragmas\\.debug\\s?\\)\\s?;?' +
    '[\\s\\S]*?' +
    '[\\t ]*\\/\\/>>\\s?includeEnd\\s?\\(\\s?(["\'])debug\\2\\s?\\)\\s?;?\\s?[\\t ]*\\n?',
  'gm'
)

const MARKER = /\/\/>>\s?include(?:Start|End)/

/** A module id of the source of the Cesium packages that carry debug blocks, with either path separator. */
export const CESIUM_SOURCE_ID = /[\\/]node_modules[\\/]@cesium[\\/](?:core|engine|widgets)[\\/]Source[\\/][^?]*\.js(?:\?.*)?$/

const REMEDY = "compare the pattern in scripts/dev/stripCesiumDebug.ts with the installed Cesium's scripts/build-utilities.js"

/** Removes each `debug` pragma block from `source`, markers included, and counts the blocks removed. */
export function stripDebugBlocks(source: string): { code: string; blocks: number } {
  let blocks = 0
  const code = source.replace(DEBUG_BLOCK, () => {
    blocks += 1
    return ''
  })
  return { code, blocks }
}

/**
 * Removes CesiumJS's debug checks from a production build, as Cesium's own release build does: the app
 * imports Cesium's source modules, which still hold them. Fails the build when a marker survives in a
 * file, or when no block at all was removed.
 */
export function stripCesiumDebugPlugin(): Plugin {
  let total = 0
  return {
    name: 'tc3d-strip-cesium-debug',
    apply: 'build',
    enforce: 'pre',
    transform: {
      filter: { id: CESIUM_SOURCE_ID },
      handler(source, id) {
        const { code, blocks } = stripDebugBlocks(source)
        if (MARKER.test(code)) {
          this.error(`A Cesium debug marker survived stripping in ${id}: ${REMEDY}`)
        }
        total += blocks
        // An empty map, not null: null would claim that no code moved.
        return blocks === 0 ? null : { code, map: { mappings: '' } }
      }
    },
    buildEnd(error) {
      // A build that already failed may have stopped before loading Cesium; its own error stands.
      if (error) {
        return
      }
      if (total === 0) {
        this.error(`No Cesium debug block was stripped from this build: ${REMEDY}`)
      }
      this.info(`stripped ${total} Cesium debug blocks`)
    }
  }
}
