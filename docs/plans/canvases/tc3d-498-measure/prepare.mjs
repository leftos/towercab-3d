// Runs on the PC that has git: writes the two trees' commits and source stamps for measure.mjs.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
const ROOT = resolve(import.meta.dirname, '../../..')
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
