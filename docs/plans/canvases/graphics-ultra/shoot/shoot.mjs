// Stills: node docs/plans/canvases/graphics-ultra/shoot/shoot.mjs <out dir> [lane ...]
import fs from 'node:fs'
import path from 'node:path'
import { LANES, close, launch, openLane, readback, setHour, settleAt, viewRect } from './lib.mjs'

const SHOTS = JSON.parse(fs.readFileSync(new URL('./shots.json', import.meta.url), 'utf8'))
const out = process.argv[2]
const lanes = process.argv.length > 3 ? process.argv.slice(3) : Object.keys(LANES)
fs.mkdirSync(out, { recursive: true })

const browser = await launch(1920, 1080)
let failed = 0
try {
  for (const lane of lanes) {
    await openLane(browser.page, LANES[lane], { hour: SHOTS[0].hour })
    const record = { lane, shots: {} }
    for (const shot of SHOTS) {
      await setHour(browser.page, shot.hour)
      try {
        const settledMs = await settleAt(browser.page, shot.pose, 900000)
        await browser.page.screenshot({ path: path.join(out, shot.id + '-' + lane + '.png'), clip: viewRect(browser.page) })
        record.shots[shot.id] = { settledMs, ...(await readback(browser.page)) }
        console.log(new Date().toISOString(), lane, shot.id, 'settled in', settledMs, 'ms')
      } catch (e) {
        failed++
        console.log(new Date().toISOString(), lane, shot.id, 'FAILED', e.message)
      }
    }
    fs.writeFileSync(path.join(out, 'readback-' + lane + '.json'), JSON.stringify(record, null, 2) + '\n')
  }
} finally {
  await close(browser)
}
console.log(failed ? failed + ' shots failed' : 'all shots taken')
process.exit(failed ? 1 : 0)
