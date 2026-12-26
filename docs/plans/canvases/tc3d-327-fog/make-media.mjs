// Turns the stills of both trees into the page's WebP files: node make-media.mjs <stills folder>
import { mkdirSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const sharp = createRequire(join(process.cwd(), 'package.json'))('sharp')
const page = import.meta.dirname
const stills = process.argv[2]
mkdirSync(join(page, 'img'), { recursive: true })
for (const side of ['before', 'after']) {
  for (const name of readdirSync(join(stills, side))) {
    const to = join(page, 'img', name.replace('.png', '-' + side + '.webp'))
    await sharp(join(stills, side, name)).webp({ quality: 92, effort: 6 }).toFile(to)
  }
}
