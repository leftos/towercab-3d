// Drives KSFO in a headless browser of its own: node drive.mjs <out folder> [views] [variants.json] [png]
//   Every view of plan.json, or those named with commas between, in lanes A to D: one browser, one held clock, and per
//   view one camera, hour and weather. variants.json, [{ "name", "mock" }], replaces the lanes to try constants.
//   Needs shader.patch applied. Writes <view>-<lane>.webp, or .png to compare pixels, and report.json.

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
  const profile = mkdtempSync(join(tmpdir(), 'tc3d-cloud-light-'))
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

/** Runs in the page: window.__c sets the weather, the sun, the camera and the clock. */
async function pageLibrary() {
  const style = document.createElement('style')
  style.textContent =
    'body *{visibility:hidden!important}canvas{visibility:visible!important}' +
    '.main-content{top:0!important;left:0!important;right:0!important;bottom:0!important}.viewport-container{border:0!important}'
  document.head.append(style)
  const { cloudCoverage } = await import('/utils/metarDerived.ts')
  const { scene } = __tc3d.viewer
  const { weather, settings } = __tc3d.stores
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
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
  const find = () => {
    const stages = scene.postProcessStages
    for (let i = 0; i < stages.length; i++) if (stages.get(i).name === 'tc3dWeatherStage') return stages.get(i)
    return null
  }
  // The sun as the shader takes it: degrees above the horizon and clockwise from north.
  const sun = () => {
    const at = scene.context.uniformState.sunDirectionWC
    const m = find().get(0)._uniformMap.u_ecefToEnu()
    const enu = [0, 1, 2].map((row) => m[row] * at.x + m[row + 3] * at.y + m[row + 6] * at.z)
    const degrees = 180 / Math.PI
    return { elevation: Math.asin(enu[2]) * degrees, azimuth: (Math.atan2(enu[0], enu[1]) * degrees + 360) % 360 }
  }
  const hour = async (value) => {
    settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: value })
    await wait(60)
    await frames(3)
    return sun()
  }
  // The hour after noon at which the sun stands that high.
  const sunAt = async (elevation) => {
    let [from, to] = [12, 23]
    for (let i = 0; i < 14; i++) {
      const middle = (from + to) / 2
      if ((await hour(middle)).elevation > elevation) from = middle
      else to = middle
    }
    return { hour: from, ...(await hour(from)) }
  }
  let held = null
  const clock = (ms) => {
    held = ms
    __tc3d.lightning.setClock(ms)
  }
  const look = (camera) => __tc3d.weatherStage.set({ camera })
  const loaded = () => {
    const { primitives, globe } = scene
    for (let i = 0; i < primitives.length; i++) if (primitives.get(i).tilesLoaded === false) return false
    return globe.tilesLoaded
  }
  const flash = async (bearing) => {
    const { lightning } = __tc3d
    for (let i = 0; i < 60 && !lightning.state().stormActive; i++) {
      weather.setState({ precipitation: { ...weather.getState().precipitation, hasThunderstorm: true } })
      clock(held + 1500)
      await wait(250)
    }
    lightning.trigger(bearing)
    await wait(1000)
    return lightning.state().strength
  }
  const lane = async (mock) => {
    window.__tc3dMock = mock
    await frames(5)
    const { u_mockLane, u_visibility, u_layerCount, u_flash } = find().get(0)._uniformMap
    return { lane: u_mockLane(), visibilityM: u_visibility(), layers: u_layerCount(), flash: u_flash() }
  }
  settings.getState().updateWeatherSettings({ enableWeatherInterpolation: false, stageQuality: 'high',
    showWeatherEffects: true, showClouds: true, showBabylonFog: true, fogIntensity: 1, visibilityScale: 1 })
  settings.getState().updateCesiumSettings({ show3DBuildings: true })
  __tc3d.camera.set({ fov: 60 })
  clock(performance.now())
  window.__c = { sky, hour, sunAt, look, loaded, flash, lane }
}

const LANES = ['a', 'b', 'c', 'd'].map((name, lane) => ({ name, mock: { lane } }))
const CALM = { direction: 0, speed: 0, gustSpeed: null }

async function shoot(page, out, view, variants, format) {
  const weather = { precipitation: null, clouds: view.clouds, wind: CALM, visibilitySM: view.visibilitySM }
  await page.call('(w, m) => __c.sky(w, m)', weather, buildStillsMetar(weather))
  const sun = view.hour === undefined
    ? await page.call('(e) => __c.sunAt(e)', view.sunElevation)
    : { hour: view.hour, ...(await page.call('(h) => __c.hour(h)', view.hour)) }
  const heading = view.fromSun === undefined ? view.heading : (sun.azimuth + view.fromSun + 360) % 360
  await page.call('(c) => __c.look(c)', { lat: 37.61578, lon: -122.38383, heightM: 46.5, heading, pitch: view.pitch })
  const flash = view.flash === undefined ? 0 : await page.call('(b) => __c.flash(b)', view.flash)
  // The fog takes 6 s to ease to its new density.
  await sleep(8000)
  await until('loading the tiles', 120000, () => page.call('() => __c.loaded()'))
  await sleep(1500)
  const read = {}
  for (const { name, mock } of variants) {
    read[name] = await page.call('(m) => __c.lane(m)', mock)
    const { data } = await page.send('Page.captureScreenshot', format === 'png' ? { format } : { format, quality: 88 })
    writeFileSync(join(out, view.name + '-' + name + '.' + format), Buffer.from(data, 'base64'))
  }
  const row = { sun, heading, flash, read }
  console.log(view.name, JSON.stringify(row))
  return row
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

const [out, names, tune, format = 'webp'] = process.argv.slice(2)
let code = 0
try {
  if (!out) throw new Error('usage: node drive.mjs <out folder> [views] [variants.json|lanes] [png]')
  mkdirSync(out, { recursive: true })
  const wanted = names && names !== 'all' ? names.split(',') : null
  const views = read('plan.json').views.filter((view) => !wanted || wanted.includes(view.name))
  const variants = tune && tune !== 'lanes' ? JSON.parse(readFileSync(tune, 'utf8')) : LANES
  const page = await openPage(await startServer())
  const report = {}
  for (const view of views) report[view.name] = await shoot(page, out, view, variants, format)
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1) + '\n')
} catch (error) {
  console.error('drive: ' + scrub(error.stack ?? String(error)))
  code = 1
} finally {
  stop()
}
process.exit(code)
