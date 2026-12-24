// Inset stills: node docs/plans/canvases/inset-terrain/shoot/shoot-inset.mjs <out dir>
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { LANES as LEVELS, cameraAt, close, launch, openLane, settleAt } from '../../graphics-ultra/shoot/lib.mjs'

// globe: null keeps what the app itself sets today; otherwise the two values are set by hand on the inset's globe.
const LANES = {
  today: { inset: { terrain: 'low', cache: 'minimal' }, globe: null },
  low: { inset: { terrain: 'low', cache: 'minimal' }, globe: { error: 16, cache: 50 } },
  medium: { inset: { terrain: 'medium', cache: 'standard' }, globe: { error: 12, cache: 200 } },
}
const VIEWS = {
  wide: { heading: 330, pitch: -3, fov: 60 },
  zoomed: { heading: 330, pitch: -0.5, fov: 25 },
}
const out = process.argv[2]
fs.mkdirSync(out, { recursive: true })
const browser = await launch(1920, 1080)
const { page } = browser
const record = {}

const globeState = (frame) =>
  frame.evaluate(() => {
    const sc = window.__tc3d.viewer.scene
    const g = sc.globe
    return {
      loaded: g.tilesLoaded, error: g.maximumScreenSpaceError, cache: g.tileCacheSize, held: g._surface._tileReplacementQueue.count,
      drawn: g._surface._tilesToRender.length,
    }
  })

async function settleInset(frame, element) {
  const t0 = Date.now()
  let last = ''
  let same = 0
  while (Date.now() - t0 < 180000) {
    const state = await globeState(frame)
    const hash = createHash('sha1').update(await element.screenshot({ type: 'png' })).digest('hex')
    same = state.loaded && hash === last ? same + 1 : 0
    last = hash
    if (same >= 5) return Date.now() - t0
    // A still inset draws only on request (requestRenderMode), so ask for the frames that finish loading and evict tiles.
    await frame.evaluate(() => new Promise((r) => {
      const scene = window.__tc3d.viewer.scene
      let c = 0
      const off = scene.postRender.addEventListener(() => { if (++c >= 20) { off(); r() } else scene.requestRender() })
      scene.requestRender()
    }))
  }
  throw new Error('inset did not settle: ' + JSON.stringify(await globeState(frame)))
}

try {
  for (const [lane, spec] of Object.entries(LANES)) {
    const level = { ...LEVELS.high, inset: { ...LEVELS.high.inset, ...spec.inset } }
    record[lane] = {}
    for (const [view, p] of Object.entries(VIEWS)) {
      await openLane(page, level, { hour: 13 })
      await settleAt(page, p)
      await page.evaluate(() => { window.__tc3d.stores.viewport.getState().addViewport() })
      const element = await page.waitForSelector('iframe', { timeout: 60000 })
      const frame = await element.contentFrame()
      await frame.waitForFunction(() => window.__tc3d !== undefined, null, { timeout: 90000 })
      await frame.addStyleTag({ content: '.datablock-canvas,.command-idle-hint,.magnification-indicator{display:none !important}' })
      const asApp = await globeState(frame)
      if (spec.globe) {
        await frame.evaluate((g) => {
          const globe = window.__tc3d.viewer.scene.globe
          globe.maximumScreenSpaceError = g.error
          globe.tileCacheSize = g.cache
        }, spec.globe)
      }
      const settledMs = await settleInset(frame, element)
      // Set the pose again once tiles are in: loading can lift the camera (lib.mjs, settleAt).
      for (const heading of [p.heading + 0.5, p.heading]) {
        await page.evaluate((h) => window.__tc3d.camera.set({ heading: h }), heading)
        await settleInset(frame, element)
      }
      await element.screenshot({ path: path.join(out, view + '-' + lane + '.png') })
      if (view === 'zoomed') await page.screenshot({ path: path.join(out, 'page-' + lane + '.png') })
      const atShot = await globeState(frame)
      record[lane][view] = { settledMs, valuesTheAppSet: { error: asApp.error, cache: asApp.cache }, atShot, insetCamera: await cameraAt(frame), mainCamera: await cameraAt(page) }
      console.log(lane, view, JSON.stringify(record[lane][view]))
      if (spec.globe && (atShot.error !== spec.globe.error || atShot.cache !== spec.globe.cache)) throw new Error('the app overwrote the values set by hand')
      await page.evaluate(() => {
        const s = window.__tc3d.stores.viewport.getState()
        for (const v of s.viewports.slice(1)) s.removeViewport(v.id)
      })
    }
  }
  fs.writeFileSync(path.join(out, 'inset-readback.json'), JSON.stringify(record, null, 2) + '\n')
} finally {
  await close(browser)
}
process.exit(0)
