// Drives KSFO in a headless browser of its own: node drive.mjs <mode> <out> [names]
//   fraction OUT.json [cases] [times]
//                               drawn share of the sky per cover code, cloud form and preset, over `times` as many pictures
//   cost OUT.json [presets]     GPU time of the clouds, on and off in turn, per view of cost.json
//   clip FOLDER [view]          8 s of a view of plan.json in 15 kt of wind, as 240 JPEG frames
//   probe OUT.json FILE         runs a page script and writes what it returns
// TC3D_TREE names another tree to serve; the default is this one.

import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
// The script also runs from a copy under .tmp/routed/, the only place from which a gate builder takes it.
const OWN_TREE = resolve(HERE.split(/[\\/](?:docs|\.tmp)[\\/]/)[0])
const TREE = resolve(process.env.TC3D_TREE ?? OWN_TREE)
const load = (path) => import(pathToFileURL(join(OWN_TREE, 'scripts', 'dev', path)).href)
const { withoutIonToken } = await load('childEnv.ts')
const { buildStillsMetar } = await load('stills/plan.ts')
const { chooseBrowser, parseDevToolsActivePort, parseReadyPort, scrub } = await load('stills/shoot.ts')
const read = (name) => JSON.parse(readFileSync(join(HERE, name), 'utf8'))
const FIELD_M = -29.5
const FLAGS = ['--headless=new', '--disable-extensions', '--enable-gpu-rasterization', '--enable-zero-copy',
  '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', '--use-angle=d3d11', '--remote-debugging-port=0', '--no-first-run',
  '--no-default-browser-check', '--disable-sync', '--disable-background-networking', '--window-size=1920,1080']
const children = []
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function until(what, ms, check) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
    const value = await Promise.resolve().then(check).catch(() => null)
    if (value) return value
  }
  throw new Error(what + ' took over ' + ms / 1000 + ' s')
}

async function startServer() {
  const vite = join(TREE, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [vite, '--mode', 'headless', '--port', '0'], { cwd: TREE, windowsHide: true })
  children.push(child)
  let port = null
  let pending = ''
  child.stdout.setEncoding('utf8').on('data', (text) => {
    const lines = (pending + text).split('\n')
    pending = lines.pop()
    for (const line of lines) port ??= parseReadyPort(line)
  })
  child.stderr.setEncoding('utf8').on('data', (text) => console.error(scrub(text)))
  const origin = 'http://localhost:' + (await until('the dev server', 180000, () => port))
  const health = await until('dev-health', 30000, async () => (await fetch(origin + '/api/dev-health')).json())
  if (health.ionToken !== true) throw new Error('the dev server has no Cesium ion token')
  return origin
}

function connect(url) {
  const socket = new WebSocket(url)
  const waiting = new Map()
  let last = 0
  socket.onmessage = ({ data }) => {
    const reply = JSON.parse(data)
    const call = waiting.get(reply.id)
    waiting.delete(reply.id)
    if (reply.error) call?.reject(new Error(reply.error.message))
    else call?.resolve(reply.result)
  }
  const send = (method, params = {}) =>
    new Promise((resolveCall, reject) => {
      waiting.set(++last, { resolve: resolveCall, reject })
      socket.send(JSON.stringify({ id: last, method, params }))
    })
  return new Promise((opened, failed) => {
    socket.onopen = () => opened(send)
    socket.onerror = () => failed(new Error('no CDP connection'))
  })
}

async function openPage(origin) {
  const [exe] = chooseBrowser(process.env)
  const profile = mkdtempSync(join(tmpdir(), 'tc3d-clouds-'))
  const child = spawn(exe, [...FLAGS, '--user-data-dir=' + profile, 'about:blank'], {
    stdio: 'ignore', windowsHide: true, env: withoutIonToken(process.env) })
  child.profile = profile
  children.push(child)
  console.log('browser', exe)
  const active = await until('the browser', 60000, () =>
    parseDevToolsActivePort(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8')))
  const browser = await connect('ws://127.0.0.1:' + active.port + active.path)
  const { targetId } = await browser('Target.createTarget', { url: 'about:blank' })
  const send = await connect('ws://127.0.0.1:' + active.port + '/devtools/page/' + targetId)
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await send('Page.bringToFront')
  const run = async (expression) => {
    const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (reply.exceptionDetails) {
      throw new Error('page: ' + scrub(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text))
    }
    return reply.result.value
  }
  await send('Page.navigate', { url: origin + '/?airport=KSFO' })
  await until('the app', 120000, () => run('Boolean(window.__tc3d?.viewer && __tc3d.weatherStage.info())'))
  await send('Page.bringToFront')
  await sleep(9000)
  const call = (fn, ...args) => run('(' + fn + ')(' + args.map((arg) => JSON.stringify(arg)).join(',') + ')')
  await call(pageLibrary)
  return { send, call }
}

/** Runs in the page: window.__c sets the weather, the camera and the clock, and reads the cloud pass. */
async function pageLibrary() {
  const style = document.createElement('style')
  style.textContent =
    'body *{visibility:hidden!important}canvas{visibility:visible!important}' +
    '.main-content{top:0!important;left:0!important;right:0!important;bottom:0!important}.viewport-container{border:0!important}'
  document.head.append(style)
  const { cloudCoverage } = await import('/utils/metarDerived.ts')
  const { scene } = __tc3d.viewer
  const { weather, settings } = __tc3d.stores
  const set = (values) => settings.getState().updateWeatherSettings(values)
  const frames = (count) =>
    new Promise((done) => {
      const off = scene.postRender.addEventListener(() => {
        if (--count <= 0) {
          off()
          done()
        }
      })
    })
  const sky = (plan, metar) => {
    weather.getState().setDebugOverriding(true)
    weather.setState({
      useInterpolation: false, interpolatedWeather: null, nearbyMetars: [], currentMetar: metar, fogDensity: 0,
      precipitation: { active: false, types: [], hasThunderstorm: false },
      wind: { ...plan.wind, isVariable: false },
      cloudLayers: plan.clouds.map((layer) => ({
        type: layer.type, coverage: cloudCoverage(layer.type), altitude: layer.altitudeFt * 0.3048,
        convective: layer.convective })),
    })
  }
  const hour = (value) => settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: value })
  const find = () => {
    const stages = scene.postProcessStages
    for (let i = 0; i < stages.length; i++) if (stages.get(i).name === 'tc3dWeatherStage') return stages.get(i)
    return null
  }
  // The cloud pass writes its opacity to alpha: the mean, and the share of pixels more than half covered.
  const read = () => {
    const gl = scene.context._gl
    const texture = find().get(0).outputTexture
    const before = gl.getParameter(gl.FRAMEBUFFER_BINDING)
    const target = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture._texture, 0)
    const data = new Uint8Array(texture.width * texture.height * 4)
    gl.readPixels(0, 0, texture.width, texture.height, gl.RGBA, gl.UNSIGNED_BYTE, data)
    gl.bindFramebuffer(gl.FRAMEBUFFER, before)
    gl.deleteFramebuffer(target)
    let sum = 0
    let covered = 0
    for (let i = 3; i < data.length; i += 4) {
      sum += data[i]
      if (data[i] > 127) covered++
    }
    return { mean: (sum / data.length) * (4 / 255), covered: (covered / data.length) * 4 }
  }
  const cover = async () => {
    await frames(4)
    return new Promise((done, failed) => {
      const off = scene.postRender.addEventListener(() => {
        off()
        try {
          done(read())
        } catch (error) {
          failed(error)
        }
      })
    })
  }
  const block = async (on) => {
    set({ showClouds: on })
    await frames(15)
    const out = []
    const off = scene.postRender.addEventListener(() => out.push(__tc3d.perf().current.gpuCesiumMs))
    await frames(30)
    off()
    return out.sort((a, b) => a - b)[out.length >> 1]
  }
  let held = null
  const clock = (ms) => {
    held = ms
    __tc3d.lightning.setClock(ms)
  }
  // Lets a wind of 20 m/s blow on the held clock until the noise has moved by about `meters`, then stops it.
  const blow = async (meters) => {
    const calm = weather.getState().wind
    weather.setState({ wind: { direction: 250, speed: 38.9, gustSpeed: null, isVariable: false } })
    clock(held + meters / 0.02)
    await frames(3)
    weather.setState({ wind: calm })
    clock(held + 600000)
    await frames(3)
  }
  const look = (camera) => __tc3d.weatherStage.set({ camera })
  set({ enableWeatherInterpolation: false, stageQuality: 'high', showWeatherEffects: true, showClouds: true,
    showBabylonFog: true, fogIntensity: 1, visibilityScale: 1 })
  __tc3d.camera.set({ fov: 60 })
  hour(13)
  clock(performance.now())
  window.__c = { frames, sky, hour, set, cover, block, clock, look, find, blow }
}

async function tiles(page) {
  await sleep(3000)
  await until('loading the tiles', 90000, () => page.call('() => __tc3d.viewer.scene.globe.tilesLoaded'))
  await sleep(1000)
}

const show = async (page, view, wind = view.weather.wind) => {
  const weather = { ...view.weather, wind }
  await page.call('(w, m) => __c.sky(w, m)', weather, buildStillsMetar(weather))
  await page.call('(h, c) => { __c.hour(h); __c.look(c) }', view.hour, view.camera)
}

/** Cover, base in feet, suffix and slab thickness of the layers whose share is measured, by the form they are drawn as */
const CASES = {
  'cumulus FEW': ['FEW', 3000, null, 500],
  'cumulus SCT': ['SCT', 3000, null, 700],
  'stratus BKN': ['BKN', 1500, null, 300],
  'stratus OVC': ['OVC', 1500, null, 400],
  'stratocumulus BKN': ['BKN', 3000, null, 450],
  'stratocumulus OVC': ['OVC', 3000, null, 600],
  'flat FEW': ['FEW', 8000, null, 250],
  'flat SCT': ['SCT', 8000, null, 350],
  'tcu FEW': ['FEW', 3000, 'TCU', 3000],
  'tcu SCT': ['SCT', 3000, 'TCU', 3000],
  'tcu BKN': ['BKN', 3000, 'TCU', 3000],
  'tcu OVC': ['OVC', 3000, 'TCU', 3000],
  'cb FEW': ['FEW', 3000, 'CB', 8000],
  'cb SCT': ['SCT', 3000, 'CB', 8000],
  'cb BKN': ['BKN', 3000, 'CB', 8000],
  'cb OVC': ['OVC', 3000, 'CB', 8000],
  // Under a layer that cuts them off and adds its own share, that of 'flat FEW'
  'cut tcu SCT': ['SCT', 3000, 'TCU', 1740, 9000],
  'cut tcu BKN': ['BKN', 3000, 'TCU', 1740, 9000],
  'cut cb FEW': ['FEW', 3000, 'CB', 2170, 10500],
  'cut cb SCT': ['SCT', 3000, 'CB', 2170, 10500],
  'cut cb BKN': ['BKN', 3000, 'CB', 2170, 10500],
}

const FAR_PICTURES = 24
const NEAR_ROUNDS = 3
// A cumulonimbus is wider than a near picture, and a far one holds few of them.
const CB_FAR_PICTURES = 120

/**
 * Looks straight down on the deck from 40 km (the mean of 24 pictures, between which the wind moves the noise by some
 * 70 km) and from 6 km (the mean of 12 places, 3 times over), each a mean opacity and a share of pixels over half covered.
 */
async function fraction(page, out, names = Object.keys(CASES), times = 1) {
  const mean = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length
  const rows = {}
  for (const name of names) {
    const [type, altitudeFt, convective, thicknessM, coverFt] = CASES[name]
    const cover = coverFt ? [{ type: 'FEW', altitudeFt: coverFt, convective: null }] : []
    const weather = { precipitation: null, clouds: [{ type, altitudeFt, convective }, ...cover],
      wind: { direction: 0, speed: 0, gustSpeed: null }, visibilitySM: 10 }
    await page.call('(w, m) => __c.sky(w, m)', weather, buildStillsMetar(weather))
    const topM = FIELD_M + altitudeFt * 0.3048 + thicknessM
    const at = async (east, north, up) => {
      await page.call('(c) => __c.look(c)', { lat: 37.6158 + north / 111, lon: -122.3838 + east / 88, heightM: topM + up,
        heading: 0, pitch: -90 })
      return page.call('() => __c.cover()')
    }
    for (const preset of ['high', 'medium', 'low']) {
      await page.call('(q) => __c.set({ stageQuality: q })', preset)
      const near = []
      for (let round = 0; round < (convective === 'CB' ? 0 : NEAR_ROUNDS * times); round++) {
        for (let i = 0; i < 12; i++) near.push(await at(((i % 4) - 1.5) * 9, (Math.floor(i / 4) - 1) * 7, 6000))
        await page.call('() => __c.blow(70000)')
      }
      const row = near.length ? { near: { mean: mean(near, 'mean'), covered: mean(near, 'covered') } } : {}
      const far = []
      for (let i = 0; i < (convective === 'CB' ? CB_FAR_PICTURES : FAR_PICTURES * times); i++) {
        far.push(await at(0, 0, 40000))
        await page.call('() => __c.blow(70000)')
      }
      row.far = { mean: mean(far, 'mean'), covered: mean(far, 'covered') }
      rows[name + ' ' + preset] = row
      console.log(name, preset, JSON.stringify(row))
    }
  }
  writeFileSync(out, JSON.stringify(rows, null, 1) + '\n')
}

const PAIRS = 8

/** The median over pairs of blocks of clouds on less the mean of the clouds-off blocks on either side. */
async function cost(page, out, presets = ['high', 'medium', 'low']) {
  const rows = {}
  await page.call('() => __c.clock(null)')
  for (const view of read('cost.json').views) {
    await show(page, view)
    await tiles(page)
    for (const preset of presets) {
      await page.call('(q) => __c.set({ stageQuality: q })', preset)
      const extra = []
      let before = await page.call('() => __c.block(false)')
      for (let i = 0; i < PAIRS; i++) {
        const on = await page.call('() => __c.block(true)')
        const after = await page.call('() => __c.block(false)')
        extra.push(on - (before + after) / 2)
        before = after
      }
      extra.sort((a, b) => a - b)
      const row = { extraMs: (extra[PAIRS / 2 - 1] + extra[PAIRS / 2]) / 2, low: extra[1], high: extra[PAIRS - 2], offMs: before }
      rows[view.name + ' ' + preset] = row
      console.log(view.name, preset, JSON.stringify(row))
    }
  }
  writeFileSync(out, JSON.stringify(rows, null, 1) + '\n')
}

/** Steps the held clock by a thirtieth of a second a frame, after a minute in which the wind settles. */
async function clip(page, out, name = 'sct-day') {
  mkdirSync(out, { recursive: true })
  await show(page, read('plan.json').views.find((view) => view.name === name), { direction: 280, speed: 15, gustSpeed: null })
  await page.call('() => { window.__start = performance.now(); __c.clock(__start) }')
  await tiles(page)
  await page.call('async () => { __start += 60000; __c.clock(__start); await __c.frames(3) }')
  for (let i = 0; i < 240; i++) {
    await page.call('async (ms) => { __c.clock(__start + ms); await __c.frames(2) }', (i * 1000) / 30)
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 })
    writeFileSync(join(out, String(i).padStart(3, '0') + '.jpg'), Buffer.from(data, 'base64'))
  }
}

async function probe(page, out, script) {
  const value = await page.call(readFileSync(script, 'utf8'))
  writeFileSync(out, JSON.stringify(value, null, 1) + '\n')
  console.log(JSON.stringify(value))
}

function removeProfile(folder) {
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  } catch (error) {
    console.error('drive: could not remove the browser profile: ' + error.code)
  }
}

function stop() {
  for (const child of children.splice(0).reverse()) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    if (child.profile) removeProfile(child.profile)
  }
}

const [mode, out, names, times] = process.argv.slice(2)
let code = 0
try {
  const work = { fraction, cost, clip, probe }[mode]
  if (!work || !out) throw new Error('usage: node drive.mjs fraction|cost|clip|probe <out> [names]')
  mkdirSync(dirname(resolve(out)), { recursive: true })
  const page = await openPage(await startServer())
  await work(page, out, mode === 'cost' || mode === 'fraction' ? names?.split(',') : names, times ? Number(times) : undefined)
} catch (error) {
  console.error('drive: ' + scrub(error.stack ?? String(error)))
  code = 1
} finally {
  stop()
}
process.exit(code)