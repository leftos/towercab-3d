// Runs on the PC that has git: writes the two trees' commits and source stamps for measure.mjs.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
/** The nearest folder up from this script that holds package.json: the script runs from its tracked place and from a copy. */
function findRoot(folder) {
  if (existsSync(join(folder, 'package.json'))) return folder
  const parent = dirname(folder)
  if (parent === folder) throw new Error('no package.json in any folder above ' + import.meta.dirname)
  return findRoot(parent)
}
const ROOT = findRoot(import.meta.dirname)
const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { maxBuffer: 1 << 28 }).toString()
const PARTS = ['src/renderer', 'src-tauri/resources', 'scripts', 'package.json', 'vite.config.ts']
const revision = (commit, uncommitted) => ({
  commit: git('rev-parse', commit).trim(),
  parts: Object.fromEntries(PARTS.map((part) => [part, git('rev-parse', commit + ':' + part).trim()])),
  uncommitted, uncommittedHash: createHash('sha256').update(uncommitted.length ? git('diff', 'HEAD') : '').digest('hex'),
})
const dirty = git('status', '--short').split('\n').filter(Boolean)
// The tree called main is this branch before its insets could take turns: every inset always draws.
writeFileSync(join(import.meta.dirname, 'revisions.json'), JSON.stringify({ main: revision('e4e67c27', []), branch: revision('HEAD', dirty) }, null, 1) + '\n')
